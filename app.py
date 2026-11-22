
import streamlit as st
import pandas as pd
import numpy as np
import matplotlib.pyplot as plt

from signal_processing import process_signal

st.set_page_config(
    page_title="Heart Rate Monitor",
    page_icon="💓",
    layout="wide"
)

st.title("Heart Rate Monitoring System")
st.caption("Dataset-based signal processing prototype")

uploaded = st.file_uploader("Upload your signal CSV", type=["csv"])

if uploaded is None:
    st.info("Upload a CSV containing your heart signal to begin.")
    st.stop()

try:
    df = pd.read_csv(uploaded)
except Exception as exc:
    st.error(f"Could not read the CSV: {exc}")
    st.stop()

if df.empty:
    st.error("The uploaded dataset is empty.")
    st.stop()

st.write("Dataset preview")
st.dataframe(df.head())

numeric_columns = df.select_dtypes(include="number").columns.tolist()

if not numeric_columns:
    st.error("The CSV needs at least one numeric signal column.")
    st.stop()

signal_column = st.selectbox(
    "Select signal column",
    numeric_columns
)

time_options = ["Use sampling rate"] + numeric_columns
time_column = st.selectbox(
    "Time column (if available)",
    time_options
)

if time_column != "Use sampling rate" and time_column == signal_column:
    st.error("Choose a different column for time.")
    st.stop()

if time_column == "Use sampling rate":
    fs = st.number_input(
        "Sampling rate (Hz)",
        min_value=5.0,
        max_value=5000.0,
        value=100.0,
        step=5.0
    )
    time = None
else:
    time_values = pd.to_numeric(
        df[time_column], errors="coerce"
    ).to_numpy(dtype=float)

    if not np.all(np.isfinite(time_values)):
        st.error("Time column contains missing or invalid values.")
        st.stop()

    differences = np.diff(time_values)

    if len(differences) == 0 or np.any(differences <= 0):
        st.error("Time values must be strictly increasing.")
        st.stop()

    fs = 1.0 / np.median(differences)
    time = time_values - time_values[0]

st.caption(f"Sampling rate used: {fs:.2f} Hz")

signal = pd.to_numeric(
    df[signal_column], errors="coerce"
).to_numpy(dtype=float)

if not np.all(np.isfinite(signal)):
    st.error("Signal contains missing or non-numeric values.")
    st.stop()

if len(signal) < max(20, int(fs * 3)):
    st.warning(
        "Use a longer signal. At least 3 seconds is required "
        "here, but a longer recording gives a more reliable estimate."
    )
    st.stop()

if np.std(signal) < 1e-10:
    st.error("The selected signal is effectively constant.")
    st.stop()

try:
    filtered, smoothed, bpm = process_signal(signal, fs)
except (ValueError, TypeError) as exc:
    st.error(f"Processing failed: {exc}")
    st.stop()

if time is None:
    time = np.arange(len(signal)) / fs

left, right = st.columns(2)

with left:
    st.subheader("Estimated heart rate")
    if bpm is None:
        st.metric("Heart rate", "Unavailable")
        st.warning("No clear heart-rate peak was detected.")
    else:
        st.metric("Estimated BPM", f"{bpm:.1f}")
        st.caption("FFT estimate; not a medical measurement.")

with right:
    st.subheader("Processing status")
    st.success("Bandpass filter applied")
    st.success("Moving average applied")
    st.success("FFT calculation completed")

st.subheader("Signal comparison")

fig, ax = plt.subplots(figsize=(11, 4))
ax.plot(time, signal, label="Original", alpha=0.5)
ax.plot(time, filtered, label="Bandpass filtered")
ax.plot(time, smoothed, label="Smoothed", linewidth=1.5)
ax.set_xlabel("Time (seconds)")
ax.set_ylabel("Signal amplitude")
ax.legend()
ax.grid(True, alpha=0.3)
fig.tight_layout()
st.pyplot(fig)
plt.close(fig)
