import {
    FilesetResolver,
    FaceDetector
} from "https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision/vision_bundle.mjs";

document.addEventListener("DOMContentLoaded", async () => {
    const video = document.getElementById("cameraVideo");
    const overlay = document.getElementById("faceOverlay");
    const sampleCanvas = document.getElementById("cameraCanvas");

    const cameraStatus = document.getElementById("cameraStatus");
    const sampleCountEl = document.getElementById("sampleCount");
    const collectionTimeEl = document.getElementById("collectionTime");
    const signalStatusEl = document.getElementById("signalStatus");

    const bpmValue = document.getElementById("bpmValue");
    const bpmMessage = document.getElementById("bpmMessage");
    const chartMessage = document.getElementById("chartMessage");
    const report = document.getElementById("report");

    if (!video || !overlay || !sampleCanvas) return;

    const ctx = overlay.getContext("2d");
    const sampleCtx = sampleCanvas.getContext("2d", {
        willReadFrequently: true
    });

    const COLLECTION_SECONDS = 20;

    let detector = null;
    let running = false;
    let lastVideoTime = -1;
    let samples = [];
    let collectionStart = null;
    let processing = false;
    let faceSignalChart = null;

    // Load the face detection model
    try {
        cameraStatus.textContent = "Loading face detection model...";

        const vision = await FilesetResolver.forVisionTasks(
            "https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision/wasm"
        );

        detector = await FaceDetector.createFromOptions(vision, {
            baseOptions: {
                modelAssetPath:
                    "https://storage.googleapis.com/mediapipe-models/face_detector/blaze_face_short_range/float16/1/blaze_face_short_range.tflite"
            },
            runningMode: "VIDEO",
            minDetectionConfidence: 0.5
        });

        cameraStatus.textContent = "Face detector ready. Start your camera.";
        signalStatusEl.textContent = "Waiting for face";
    } catch (error) {
        console.error("Face detector initialization failed:", error);
        cameraStatus.textContent = "Face detection model failed to load.";
        signalStatusEl.textContent = "Model unavailable";
        return;
    }

    function resizeCanvases() {
        if (video.videoWidth > 0 && video.videoHeight > 0) {
            overlay.width = video.videoWidth;
            overlay.height = video.videoHeight;

            sampleCanvas.width = video.videoWidth;
            sampleCanvas.height = video.videoHeight;
        }
    }

    function resetCollection() {
        samples = [];
        collectionStart = null;
        sampleCountEl.textContent = "0";
        collectionTimeEl.textContent = "0.0 s";
    }

    // Extract the average green-channel intensity from a face ROI
    function extractGreenSignal(faceBox) {
        const x = Math.max(0, Math.floor(
            faceBox.originX + faceBox.width * 0.25
        ));

        const y = Math.max(0, Math.floor(
            faceBox.originY + faceBox.height * 0.20
        ));

        const width = Math.max(1, Math.floor(faceBox.width * 0.50));
        const height = Math.max(1, Math.floor(faceBox.height * 0.15));

        const safeWidth = Math.min(width, sampleCanvas.width - x);
        const safeHeight = Math.min(height, sampleCanvas.height - y);

        if (safeWidth <= 0 || safeHeight <= 0) return null;

        const pixels = sampleCtx.getImageData(
            x, y, safeWidth, safeHeight
        ).data;

        let greenTotal = 0;
        let pixelCount = 0;

        for (let i = 0; i < pixels.length; i += 4) {
            greenTotal += pixels[i + 1];
            pixelCount++;
        }

        if (pixelCount === 0) return null;

        // Average green intensity for this region
        return greenTotal / pixelCount;
    }

    function drawFaceBox(faceBox) {
        ctx.strokeStyle = "#35d0a0";
        ctx.lineWidth = 3;

        ctx.strokeRect(
            faceBox.originX,
            faceBox.originY,
            faceBox.width,
            faceBox.height
        );

        // Visual marker for approximate sampling region
        ctx.strokeStyle = "#ffcf66";
        ctx.lineWidth = 2;

        ctx.strokeRect(
            faceBox.originX + faceBox.width * 0.25,
            faceBox.originY + faceBox.height * 0.20,
            faceBox.width * 0.50,
            faceBox.height * 0.15
        );
    }

    async function processCollectedSignal() {
        if (processing || samples.length < 20) return;

        processing = true;
        signalStatusEl.textContent = "Processing signal...";
        cameraStatus.textContent = "Signal collected. Processing with Python...";

        try {
            // Create CSV from collected face-pixel samples
            let csv = "time_seconds,green_signal\n";

            samples.forEach(sample => {
                csv += `${sample.time.toFixed(5)},${sample.green.toFixed(5)}\n`;
            });

            const csvBlob = new Blob([csv], {
                type: "text/csv"
            });

            const formData = new FormData();
            formData.append("file", csvBlob, "face_pixel_signal.csv");
            formData.append("signal_column", "green_signal");
            formData.append("time_column", "time_seconds");

            const response = await fetch("/api/process-csv", {
                method: "POST",
                body: formData
            });

            const result = await response.json();

            if (!response.ok || !result.success) {
                throw new Error(result.error || "Signal processing failed");
            }

            // Display estimated BPM
            if (result.bpm !== null && result.bpm !== undefined) {
                bpmValue.textContent = result.bpm;
                bpmMessage.textContent =
                    "Experimental estimate from the collected pixel signal.";
            } else {
                bpmValue.textContent = "--";
                bpmMessage.textContent =
                    "Unable to estimate from this signal. Try again with steadier lighting.";
            }

            signalStatusEl.textContent = "Processing complete";
            cameraStatus.textContent = "Signal processing complete.";

            report.textContent =
                "Samples: " + samples.length +
                " | Sampling rate: " + result.sampling_rate + " Hz" +
                " | Method: Green-channel signal + filtering + FFT";

            chartMessage.textContent =
                "Showing the extracted face-pixel signal and processed signal.";

            // Draw signal charts
            const chartCanvas = document.getElementById("signalChart");

            if (chartCanvas && window.Chart) {
                const existingChart = Chart.getChart(chartCanvas);
                if (existingChart) existingChart.destroy();

                const labels = result.time.map(t => Number(t.toFixed(2)));

                faceSignalChart = new Chart(chartCanvas, {
                    type: "line",
                    data: {
                        labels: labels,
                        datasets: [
                            {
                                label: "Original Green Signal",
                                data: result.original,
                                borderWidth: 1,
                                pointRadius: 0
                            },
                            {
                                label: "Filtered Signal",
                                data: result.filtered,
                                borderWidth: 1.5,
                                pointRadius: 0
                            },
                            {
                                label: "Smoothed Signal",
                                data: result.smoothed,
                                borderWidth: 1.5,
                                pointRadius: 0
                            }
                        ]
                    },
                    options: {
                        responsive: true,
                        animation: false,
                        interaction: {
                            intersect: false
                        },
                        scales: {
                            x: {
                                title: {
                                    display: true,
                                    text: "Time (seconds)"
                                }
                            },
                            y: {
                                title: {
                                    display: true,
                                    text: "Signal intensity"
                                }
                            }
                        }
                    }
                });
            }

            // Create a download link for the collected signal
            const downloadUrl = URL.createObjectURL(csvBlob);
            let downloadLink = document.getElementById("signalDownload");

            if (!downloadLink) {
                downloadLink = document.createElement("a");
                downloadLink.id = "signalDownload";
                downloadLink.textContent = "Download extracted signal CSV";
                downloadLink.style.display = "block";
                downloadLink.style.marginTop = "12px";
                chartMessage.parentNode.appendChild(downloadLink);
            }

            downloadLink.href = downloadUrl;
            downloadLink.download = "face_pixel_signal.csv";

        } catch (error) {
            console.error("Signal processing error:", error);
            signalStatusEl.textContent = "Processing failed";
            cameraStatus.textContent = error.message;
            bpmValue.textContent = "--";
            bpmMessage.textContent = "Could not process the extracted signal.";
        } finally {
            processing = false;
        }
    }

    function detectionLoop() {
        if (!running) return;

        if (
            video.readyState >= 2 &&
            video.videoWidth > 0 &&
            video.currentTime !== lastVideoTime
        ) {
            lastVideoTime = video.currentTime;
            resizeCanvases();

            // Draw webcam frame onto the hidden sampling canvas
            sampleCtx.drawImage(
                video, 0, 0, sampleCanvas.width, sampleCanvas.height
            );

            try {
                const results = detector.detectForVideo(
                    video,
                    performance.now()
                );

                ctx.clearRect(0, 0, overlay.width, overlay.height);

                const faces = results.detections || [];

                if (faces.length > 0 && !processing) {
                    const faceBox = faces[0].boundingBox;
                    drawFaceBox(faceBox);

                    const greenValue = extractGreenSignal(faceBox);

                    if (greenValue !== null) {
                        if (collectionStart === null) {
                            collectionStart = performance.now();
                            samples = [];
                            signalStatusEl.textContent = "Collecting signal...";
                        }

                        const elapsed =
                            (performance.now() - collectionStart) / 1000;

                        samples.push({
                            time: elapsed,
                            green: greenValue
                        });

                        sampleCountEl.textContent = samples.length;
                        collectionTimeEl.textContent =
                            elapsed.toFixed(1) + " s";

                        cameraStatus.textContent =
                            "Face detected. Keep steady while signal is collected.";

                        if (elapsed >= COLLECTION_SECONDS) {
                            running = false;
                            processCollectedSignal();
                            return;
                        }
                    }
                } else if (!processing) {
                    // Restart collection if the face is lost
                    if (samples.length > 0) {
                        resetCollection();
                    }

                    cameraStatus.textContent =
                        "No face detected. Adjust position and lighting.";
                    signalStatusEl.textContent = "Waiting for face";
                }
            } catch (error) {
                console.error("Face detection/sampling error:", error);
            }
        }

        if (running) {
            requestAnimationFrame(detectionLoop);
        }
    }
    // RESET / SCAN AGAIN
const resetBtn = document.getElementById("resetBtn");

if (resetBtn) {
    resetBtn.addEventListener("click", () => {
        // Clear previous signal
        resetCollection();

        // Reset BPM display
        if (bpmValue) bpmValue.textContent = "--";
        if (bpmMessage) {
            bpmMessage.textContent = "Waiting for a new scan...";
        }

        // Clear report
        if (report) report.textContent = "";

        // Clear chart
        const chartCanvas = document.getElementById("signalChart");
        const oldChart = Chart.getChart(chartCanvas);

        if (oldChart) {
            oldChart.destroy();
        }

        if (chartMessage) {
            chartMessage.textContent = "No signal collected yet.";
        }

        // Remove previous download link
        const oldDownload = document.getElementById("signalDownload");

        if (oldDownload) {
            oldDownload.remove();
        }

        lastVideoTime = -1;

        // Restart collection if camera is already active
        if (!video.paused && video.readyState >= 2) {
            running = true;
            signalStatusEl.textContent = "Collecting new signal...";
            cameraStatus.textContent = "Scan restarted. Keep your face steady.";
            detectionLoop();
        } else {
            running = false;
            signalStatusEl.textContent = "Start the camera to scan.";
            cameraStatus.textContent = "Scanner reset. Start your camera.";
        }
    });
}

    video.addEventListener("playing", () => {
        if (!detector || running || processing) return;

        running = true;
        lastVideoTime = -1;
        resetCollection();
        detectionLoop();
    });

    video.addEventListener("pause", () => {
        running = false;
        ctx.clearRect(0, 0, overlay.width, overlay.height);
    });

    video.addEventListener("emptied", () => {
        running = false;
        ctx.clearRect(0, 0, overlay.width, overlay.height);
    });

    window.addEventListener("pagehide", () => {
        running = false;
        if (detector) detector.close();
    });
});