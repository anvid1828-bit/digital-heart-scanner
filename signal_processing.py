
import numpy as np
from scipy.signal import butter, sosfiltfilt


def moving_average(signal, window_size=5):
    """Smooth a signal using a moving average."""
    signal = np.asarray(signal, dtype=float)

    if window_size < 1:
        raise ValueError("window_size must be at least 1")

    if signal.size == 0:
        raise ValueError("Signal cannot be empty")

    return np.convolve(
        signal,
        np.ones(window_size) / window_size,
        mode="same"
    )


def bandpass_filter(signal, fs, lowcut=0.7, highcut=3.5):
    """Keep frequencies corresponding roughly to 42–210 BPM."""
    signal = np.asarray(signal, dtype=float)

    if signal.ndim != 1 or signal.size < 20:
        raise ValueError("Signal must contain at least 20 samples")

    if not np.all(np.isfinite(signal)):
        raise ValueError("Signal contains invalid values")

    if fs <= 0 or not (0 < lowcut < highcut < fs / 2):
        raise ValueError("Invalid sampling rate or cutoff frequencies")

    sos = butter(
        3, [lowcut, highcut],
        btype="bandpass", fs=fs, output="sos"
    )

    return sosfiltfilt(sos, signal)


def estimate_heart_rate(signal, fs):
    """Estimate BPM from the strongest FFT frequency."""
    signal = np.asarray(signal, dtype=float)

    if signal.ndim != 1 or signal.size < 20:
        raise ValueError("Signal must contain at least 20 samples")

    if not np.all(np.isfinite(signal)) or fs <= 0:
        raise ValueError("Invalid signal or sampling rate")

    # Remove DC offset and reduce FFT spectral leakage.
    centered = signal - np.mean(signal)
    windowed = centered * np.hanning(len(centered))

    spectrum = np.abs(np.fft.rfft(windowed))
    frequencies = np.fft.rfftfreq(len(windowed), d=1 / fs)

    # Search approximately 42–210 beats per minute.
    valid = (frequencies >= 0.7) & (frequencies <= 3.5)

    if not np.any(valid) or np.max(spectrum[valid]) < 1e-8:
        return None

    peak_index = np.flatnonzero(valid)[np.argmax(spectrum[valid])]
    peak_frequency = frequencies[peak_index]

    return round(float(peak_frequency * 60), 1)


def process_signal(signal, fs, smooth_window=5):
    """Run both filters and estimate the heart rate."""
    filtered = bandpass_filter(signal, fs)
    smoothed = moving_average(filtered, smooth_window)
    bpm = estimate_heart_rate(smoothed, fs)

    return filtered, smoothed, bpm
