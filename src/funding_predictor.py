"""
Ghost Vault — Funding Rate Prediction Engine
Uses momentum, mean reversion, and time-of-day signals to predict 
Drift perpetual funding rate direction and magnitude.

This is the brain of our vault strategy.
"""
import json
import numpy as np
from datetime import datetime, timezone
from typing import List, Dict, Tuple

FUNDING_RATE_PRECISION = 1e9
PRICE_PRECISION = 1e6

class FundingPredictor:
    """
    Predicts next-hour funding rate using three signal layers:
    1. Momentum — high autocorrelation means current rate predicts next
    2. Mean Reversion — extreme rates revert to mean
    3. Time-of-Day — funding rates have intraday seasonality
    """
    
    def __init__(self):
        self.history = {}  # market -> list of rates
        self.tod_profiles = {}  # market -> {hour: avg_rate}
        self.momentum_weight = 0.5
        self.reversion_weight = 0.3
        self.tod_weight = 0.2
        
    def load_historical(self, market: str, filepath: str):
        """Load and parse historical funding rate data."""
        with open(filepath) as f:
            data = json.load(f)
        
        rates = []
        for r in data.get('fundingRates', []):
            ts = int(r['ts'])
            funding_rate = int(r['fundingRate'])
            oracle_twap = int(r['oraclePriceTwap'])
            
            if oracle_twap > 0:
                hourly_rate = (funding_rate / FUNDING_RATE_PRECISION) / (oracle_twap / PRICE_PRECISION)
                annual_rate = hourly_rate * 24 * 365 * 100
            else:
                hourly_rate = 0
                annual_rate = 0
            
            rates.append({
                'ts': ts,
                'hour': datetime.fromtimestamp(ts, tz=timezone.utc).hour,
                'hourly_rate': hourly_rate,
                'annual_rate': annual_rate,
            })
        
        self.history[market] = rates
        self._build_tod_profile(market)
        return len(rates)
    
    def _build_tod_profile(self, market: str):
        """Build time-of-day average funding rate profile."""
        rates = self.history[market]
        hourly = {}
        for r in rates:
            h = r['hour']
            if h not in hourly:
                hourly[h] = []
            hourly[h].append(r['annual_rate'])
        
        self.tod_profiles[market] = {h: np.mean(v) for h, v in hourly.items()}
    
    def predict(self, market: str, current_rate: float, current_hour: int, 
                lookback: int = 4) -> Dict:
        """
        Predict next funding rate.
        
        Returns dict with:
        - predicted_rate: expected annualized rate
        - signal: 'long' or 'short' (which side to take)
        - confidence: 0-1 confidence score
        - components: breakdown of each signal
        """
        rates = self.history.get(market, [])
        if len(rates) < lookback:
            return {'predicted_rate': 0, 'signal': 'neutral', 'confidence': 0}
        
        recent = [r['annual_rate'] for r in rates[-lookback:]]
        all_rates = [r['annual_rate'] for r in rates]
        mean_rate = np.mean(all_rates)
        std_rate = np.std(all_rates)
        
        # Signal 1: Momentum
        # Current rate persists (high autocorrelation)
        momentum_pred = current_rate
        
        # Signal 2: Mean Reversion
        # Pull toward mean, stronger when far from mean
        z_score = (current_rate - mean_rate) / std_rate if std_rate > 0 else 0
        reversion_strength = min(abs(z_score) / 3, 1)  # cap at 1
        reversion_pred = current_rate - (z_score * std_rate * reversion_strength * 0.3)
        
        # Signal 3: Time-of-Day
        next_hour = (current_hour + 1) % 24
        tod_pred = self.tod_profiles.get(market, {}).get(next_hour, mean_rate)
        
        # Weighted combination
        predicted = (
            self.momentum_weight * momentum_pred +
            self.reversion_weight * reversion_pred +
            self.tod_weight * tod_pred
        )
        
        # Confidence based on agreement between signals
        signals = [momentum_pred, reversion_pred, tod_pred]
        signal_agreement = 1 - (np.std(signals) / (abs(np.mean(signals)) + 1))
        confidence = max(0, min(1, signal_agreement))
        
        # Direction: we want to be on the RECEIVING side of funding
        # Positive rate = longs pay shorts → go short to collect
        # Negative rate = shorts pay longs → go long to collect
        if predicted > 2:
            signal = 'short'   # longs pay us
        elif predicted < -2:
            signal = 'long'    # shorts pay us
        else:
            signal = 'neutral'
        
        return {
            'predicted_rate': predicted,
            'signal': signal,
            'confidence': confidence,
            'components': {
                'momentum': momentum_pred,
                'mean_reversion': reversion_pred,
                'time_of_day': tod_pred,
                'z_score': z_score,
            }
        }
    
    def backtest(self, market: str, train_pct: float = 0.7) -> Dict:
        """
        Backtest the prediction model.
        Split data into train/test, build model on train, evaluate on test.
        """
        rates = self.history.get(market, [])
        if len(rates) < 50:
            return {'error': 'Not enough data'}
        
        split = int(len(rates) * train_pct)
        train = rates[:split]
        test = rates[split:]
        
        # Build TOD profile from training data only
        hourly = {}
        for r in train:
            h = r['hour']
            if h not in hourly:
                hourly[h] = []
            hourly[h].append(r['annual_rate'])
        tod_profile = {h: np.mean(v) for h, v in hourly.items()}
        
        train_mean = np.mean([r['annual_rate'] for r in train])
        train_std = np.std([r['annual_rate'] for r in train])
        
        # Evaluate on test data
        correct_direction = 0
        total_return = 0  # simulated return from funding collection
        predictions = []
        
        for i in range(1, len(test)):
            current = test[i-1]
            actual = test[i]
            
            # Momentum signal
            momentum_pred = current['annual_rate']
            
            # Mean reversion
            z = (current['annual_rate'] - train_mean) / train_std if train_std > 0 else 0
            rev_strength = min(abs(z) / 3, 1)
            reversion_pred = current['annual_rate'] - (z * train_std * rev_strength * 0.3)
            
            # TOD
            next_h = (current['hour'] + 1) % 24
            tod_pred = tod_profile.get(next_h, train_mean)
            
            predicted = (0.5 * momentum_pred + 0.3 * reversion_pred + 0.2 * tod_pred)
            actual_rate = actual['annual_rate']
            
            # Direction accuracy
            if (predicted > 0 and actual_rate > 0) or (predicted < 0 and actual_rate < 0):
                correct_direction += 1
            
            # Simulated funding collection
            # If we predict negative → go short → collect |rate| / (24*365) per hour
            # If we predict positive → go short → collect rate / (24*365) per hour
            hourly_collect = abs(actual_rate) / (24 * 365 * 100) if predicted != 0 else 0
            total_return += hourly_collect
            
            predictions.append({
                'predicted': predicted,
                'actual': actual_rate,
                'error': abs(predicted - actual_rate),
            })
        
        errors = [p['error'] for p in predictions]
        
        return {
            'market': market,
            'train_size': len(train),
            'test_size': len(test),
            'direction_accuracy': correct_direction / len(predictions) * 100,
            'mae': np.mean(errors),
            'rmse': np.sqrt(np.mean([e**2 for e in errors])),
            'total_test_hours': len(predictions),
            'simulated_hourly_return': total_return / len(predictions) * 100,
            'simulated_annual_return': (total_return / len(predictions)) * 24 * 365 * 100,
            'naive_baseline_accuracy': max(
                sum(1 for r in test if r['annual_rate'] > 0) / len(test),
                sum(1 for r in test if r['annual_rate'] < 0) / len(test)
            ) * 100,
        }


def main():
    predictor = FundingPredictor()
    
    markets = {
        'SOL-PERP': 'data/funding_rates_sol_perp.json',
        'BTC-PERP': 'data/funding_rates_btc_perp.json',
        'ETH-PERP': 'data/funding_rates_eth_perp.json',
    }
    
    for market, filepath in markets.items():
        n = predictor.load_historical(market, filepath)
        print(f"Loaded {n} records for {market}")
    
    print("\n" + "="*60)
    print("  BACKTEST RESULTS")
    print("="*60)
    
    for market in markets:
        result = predictor.backtest(market)
        print(f"\n  {market}:")
        print(f"    Train: {result['train_size']} | Test: {result['test_size']} hours")
        print(f"    Direction Accuracy: {result['direction_accuracy']:.1f}% (baseline: {result['naive_baseline_accuracy']:.1f}%)")
        print(f"    MAE: {result['mae']:.2f}% | RMSE: {result['rmse']:.2f}%")
        print(f"    Simulated Annual Return: {result['simulated_annual_return']:.2f}%")
        print(f"    (assumes always on receiving side of funding)")
    
    # Live prediction example
    print("\n" + "="*60)
    print("  LIVE PREDICTION (latest data)")
    print("="*60)
    
    for market in markets:
        rates = predictor.history[market]
        current = rates[-1]
        pred = predictor.predict(market, current['annual_rate'], current['hour'])
        print(f"\n  {market}:")
        print(f"    Current rate: {current['annual_rate']:.2f}% annualized")
        print(f"    Predicted next: {pred['predicted_rate']:.2f}%")
        print(f"    Signal: {pred['signal']} (confidence: {pred['confidence']:.2f})")
        print(f"    Components: momentum={pred['components']['momentum']:.2f}, "
              f"reversion={pred['components']['mean_reversion']:.2f}, "
              f"tod={pred['components']['time_of_day']:.2f}")


if __name__ == '__main__':
    main()
