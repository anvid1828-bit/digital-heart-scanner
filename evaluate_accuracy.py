import pandas as pd
from pathlib import Path

csv_file = Path("heart_rate_test_data.csv")

if not csv_file.exists():
    print("CSV file not found in the project folder.")
    raise SystemExit(1)

df = pd.read_csv(csv_file)

print("CSV columns:", list(df.columns))

required = ["condition", "absolute_error", "processing_ms"]

missing = [col for col in required if col not in df.columns]

if missing:
    print("Missing columns:", missing)
    raise SystemExit(1)

valid = df.dropna(subset=required).copy()

if valid.empty:
    print("No valid test data found.")
    raise SystemExit(1)

print("\nOverall Results")
print("-------------------------")
print("Samples:", len(valid))
print(
    "Mean Absolute Error (BPM):",
    round(valid["absolute_error"].abs().mean(), 2)
)
print(
    "Mean Processing Time (ms):",
    round(valid["processing_ms"].mean(), 2)
)
print(
    "95th Percentile Latency (ms):",
    round(valid["processing_ms"].quantile(0.95), 2)
)

print("\nResults by condition")

print(
    valid.groupby("condition").agg(
        samples=("absolute_error", "count"),
        MAE=("absolute_error", lambda x: x.abs().mean()),
        mean_latency_ms=("processing_ms", "mean")
    ).round(2)
)