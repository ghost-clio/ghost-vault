"""
Analyze Drift funding rate data for predictive patterns.
Goal: Can we predict funding rate direction/magnitude to time entries?
"""
import json
import numpy as np
from datetime import datetime

FUNDING_RATE_PRECISION = 1e9
PRICE_PRECISION = 1e6

def load_rates(filepath):
    with open(filepath) as f:
        data = json.load(f)
    rates = data.get('fundingRates', [])
    parsed = []
    for r in rates:
        ts = int(r['ts'])
        funding_rate = int(r['fundingRate'])
        oracle_twap = int(r['oraclePriceTwap'])
        mark_twap = int(r['markPriceTwap'])
        
        # Convert to annualized % 
        # hourly rate = (funding_rate / FUNDING_RATE_PRECISION) / (oracle_twap / PRICE_PRECISION)
        if oracle_twap > 0:
            hourly_rate = (funding_rate / FUNDING_RATE_PRECISION) / (oracle_twap / PRICE_PRECISION)
            annual_rate = hourly_rate * 24 * 365 * 100  # annualized %
        else:
            hourly_rate = 0
            annual_rate = 0
        
        parsed.append({
            'ts': ts,
            'dt': datetime.utcfromtimestamp(ts),
            'funding_rate_raw': funding_rate,
            'hourly_rate': hourly_rate,
            'annual_rate': annual_rate,
            'oracle_twap': oracle_twap / PRICE_PRECISION,
            'mark_twap': mark_twap / PRICE_PRECISION,
            'basis': (mark_twap - oracle_twap) / PRICE_PRECISION,
        })
    return parsed

def analyze_market(name, filepath):
    rates = load_rates(filepath)
    if not rates:
        print(f"{name}: No data")
        return
    
    annual_rates = [r['annual_rate'] for r in rates]
    hourly_rates = [r['hourly_rate'] for r in rates]
    bases = [r['basis'] for r in rates]
    
    print(f"\n{'='*60}")
    print(f"  {name} — {len(rates)} records")
    print(f"  Period: {rates[0]['dt']} → {rates[-1]['dt']}")
    print(f"{'='*60}")
    
    print(f"\n  Funding Rate (Annualized %):")
    print(f"    Mean:   {np.mean(annual_rates):>10.2f}%")
    print(f"    Median: {np.median(annual_rates):>10.2f}%")
    print(f"    Std:    {np.std(annual_rates):>10.2f}%")
    print(f"    Min:    {np.min(annual_rates):>10.2f}%")
    print(f"    Max:    {np.max(annual_rates):>10.2f}%")
    
    positive = sum(1 for r in annual_rates if r > 0)
    negative = sum(1 for r in annual_rates if r < 0)
    print(f"\n  Direction:")
    print(f"    Positive (longs pay): {positive} ({positive/len(rates)*100:.1f}%)")
    print(f"    Negative (shorts pay): {negative} ({negative/len(rates)*100:.1f}%)")
    
    # Autocorrelation — does the current rate predict the next?
    if len(annual_rates) > 1:
        ar = np.array(annual_rates)
        autocorr_1 = np.corrcoef(ar[:-1], ar[1:])[0,1]
        autocorr_2 = np.corrcoef(ar[:-2], ar[2:])[0,1] if len(ar) > 2 else 0
        autocorr_4 = np.corrcoef(ar[:-4], ar[4:])[0,1] if len(ar) > 4 else 0
        autocorr_8 = np.corrcoef(ar[:-8], ar[8:])[0,1] if len(ar) > 8 else 0
        autocorr_24 = np.corrcoef(ar[:-24], ar[24:])[0,1] if len(ar) > 24 else 0
        
        print(f"\n  Autocorrelation (predictability):")
        print(f"    Lag 1h:  {autocorr_1:.4f}")
        print(f"    Lag 2h:  {autocorr_2:.4f}")
        print(f"    Lag 4h:  {autocorr_4:.4f}")
        print(f"    Lag 8h:  {autocorr_8:.4f}")
        print(f"    Lag 24h: {autocorr_24:.4f}")
    
    # Basis analysis
    print(f"\n  Basis (Mark - Oracle):")
    print(f"    Mean:   ${np.mean(bases):>8.4f}")
    print(f"    Std:    ${np.std(bases):>8.4f}")
    
    # Mean reversion signal
    # When funding rate is extreme, does it revert?
    q90 = np.percentile(annual_rates, 90)
    q10 = np.percentile(annual_rates, 10)
    
    extreme_high = [(i, r) for i, r in enumerate(annual_rates) if r > q90 and i < len(annual_rates) - 4]
    extreme_low = [(i, r) for i, r in enumerate(annual_rates) if r < q10 and i < len(annual_rates) - 4]
    
    if extreme_high:
        avg_next4_after_high = np.mean([np.mean(annual_rates[i+1:i+5]) for i, _ in extreme_high])
        print(f"\n  Mean Reversion Signal:")
        print(f"    After extreme HIGH (>{q90:.1f}%): avg next 4h = {avg_next4_after_high:.2f}%")
    
    if extreme_low:
        avg_next4_after_low = np.mean([np.mean(annual_rates[i+1:i+5]) for i, _ in extreme_low])
        print(f"    After extreme LOW (<{q10:.1f}%): avg next 4h = {avg_next4_after_low:.2f}%")
    
    # Time-of-day patterns
    hour_rates = {}
    for r in rates:
        h = r['dt'].hour
        if h not in hour_rates:
            hour_rates[h] = []
        hour_rates[h].append(r['annual_rate'])
    
    print(f"\n  Hourly Patterns (avg annual rate by UTC hour):")
    sorted_hours = sorted(hour_rates.items(), key=lambda x: np.mean(x[1]))
    for h, hrs in sorted_hours[:3]:
        print(f"    Hour {h:02d}: {np.mean(hrs):>8.2f}% (most negative)")
    print(f"    ...")
    for h, hrs in sorted_hours[-3:]:
        print(f"    Hour {h:02d}: {np.mean(hrs):>8.2f}% (most positive)")

    return rates

# Run analysis
print("DRIFT FUNDING RATE ANALYSIS")
print("="*60)

sol = analyze_market("SOL-PERP", "data/funding_rates_sol_perp.json")
btc = analyze_market("BTC-PERP", "data/funding_rates_btc_perp.json")
eth = analyze_market("ETH-PERP", "data/funding_rates_eth_perp.json")

# Cross-market correlation
if sol and btc and eth:
    # Align by timestamp
    min_len = min(len(sol), len(btc), len(eth))
    sol_r = [r['annual_rate'] for r in sol[-min_len:]]
    btc_r = [r['annual_rate'] for r in btc[-min_len:]]
    eth_r = [r['annual_rate'] for r in eth[-min_len:]]
    
    print(f"\n{'='*60}")
    print(f"  CROSS-MARKET CORRELATIONS")
    print(f"{'='*60}")
    print(f"  SOL-BTC: {np.corrcoef(sol_r, btc_r)[0,1]:.4f}")
    print(f"  SOL-ETH: {np.corrcoef(sol_r, eth_r)[0,1]:.4f}")
    print(f"  BTC-ETH: {np.corrcoef(btc_r, eth_r)[0,1]:.4f}")

print(f"\n{'='*60}")
print("CONCLUSION: High autocorrelation = predictable = alpha opportunity")
print("Mean reversion at extremes = entry/exit signals")
print("Time-of-day patterns = scheduling optimization")
