
from flask import Flask, render_template, jsonify, request
import pandas as pd
import numpy as np

from signal_processing import process_signal

app = Flask(__name__)

# Limit uploads to 5 MB
app.config["MAX_CONTENT_LENGTH"] = 5 * 1024 * 1024


@app.route("/")
def home():
    return render_template("index.html")


@app.route("/api/health")
def health():
    return jsonify({
        "status": "online",
        "message": "Website backend is running"
    })


@app.route("/api/process-csv", methods=["POST"])
def process_csv():

    # Check if a file was uploaded
    if "file" not in request.files:
        return jsonify({"error": "No CSV file uploaded"}), 400

    uploaded_file = request.files["file"]

    if uploaded_file.filename == "":
        return jsonify({"error": "Please select a CSV file"}), 400

    if not uploaded_file.filename.lower().endswith(".csv"):
        return jsonify({"error": "Only CSV files are accepted"}), 400

    try:
        df = pd.read_csv(uploaded_file)

        if df.empty:
            return jsonify({"error": "CSV dataset is empty"}), 400

        # Read selected signal column
        signal_column = request.form.get("signal_column")

        if signal_column not in df.columns:
            return jsonify({"error": "Invalid signal column"}), 400

        signal = pd.to_numeric(
            df[signal_column], errors="coerce"
        ).to_numpy(dtype=float)

        if not np.all(np.isfinite(signal)):
            return jsonify({
                "error": "Signal contains missing or invalid values"
            }), 400

        # Read time column or sampling rate
        time_column = request.form.get("time_column", "none")

        if time_column != "none":

            if time_column not in df.columns:
                return jsonify({"error": "Invalid time column"}), 400

            time_values = pd.to_numeric(
                df[time_column], errors="coerce"
            ).to_numpy(dtype=float)

            if not np.all(np.isfinite(time_values)):
                return jsonify({"error": "Invalid time values"}), 400

            differences = np.diff(time_values)

            if len(differences) == 0 or np.any(differences <= 0):
                return jsonify({
                    "error": "Time values must be strictly increasing"
                }), 400

            fs = 1.0 / np.median(differences)
            time = time_values - time_values[0]

        else:

            fs = float(request.form.get("sampling_rate", 100))

            if not np.isfinite(fs) or fs <= 0:
                return jsonify({"error": "Invalid sampling rate"}), 400

            time = np.arange(len(signal)) / fs

        # Validate signal length
        if len(signal) < max(20, int(fs * 3)):
            return jsonify({
                "error": "Signal is too short. Use at least 3 seconds of data."
            }), 400

        if np.std(signal) < 1e-10:
            return jsonify({
                "error": "Signal is effectively constant"
            }), 400

        # Run YOUR existing signal-processing algorithm
        filtered, smoothed, bpm = process_signal(signal, fs)

        # Return results to the website
        return jsonify({
            "success": True,
            "bpm": bpm,
            "sampling_rate": round(float(fs), 2),
            "time": time.tolist(),
            "original": signal.tolist(),
            "filtered": filtered.tolist(),
            "smoothed": smoothed.tolist()
        })

    except Exception as exc:
        return jsonify({
            "error": f"Processing failed: {str(exc)}"
        }), 400


if __name__ == "__main__":
    app.run(debug=True)
