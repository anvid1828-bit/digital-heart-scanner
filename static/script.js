
document.addEventListener("DOMContentLoaded", function () {
    console.log("Digital Heart Scanner JS loaded");

    // =========================
    // 1. BACKEND STATUS CHECK
    // =========================
    const status = document.getElementById("status");
    const badge = document.getElementById("backendBadge");

    fetch("/api/health")
        .then(response => {
            if (!response.ok) throw new Error("Backend unavailable");
            return response.json();
        })
        .then(data => {
            if (status) status.textContent = "Backend connected successfully!";
            if (badge) badge.textContent = "Online";
        })
        .catch(error => {
            if (status) status.textContent = "Connection failed";
            if (badge) badge.textContent = "Offline";
            console.error("Backend error:", error);
        });


    // =========================
    // 2. GET HTML ELEMENTS
    // =========================
    const uploadForm = document.getElementById("uploadForm");
    const csvFile = document.getElementById("csvFile");
    const signalColumn = document.getElementById("signalColumn");
    const timeColumn = document.getElementById("timeColumn");
    const samplingRate = document.getElementById("samplingRate");
    const uploadMessage = document.getElementById("uploadMessage");
    const processBtn = document.getElementById("processBtn");

    const bpmValue = document.getElementById("bpmValue");
    const bpmMessage = document.getElementById("bpmMessage");
    const chartMessage = document.getElementById("chartMessage");
    const report = document.getElementById("report");
    const canvas = document.getElementById("signalChart");

    let signalChart = null;


    // =========================
    // 3. CSV HEADER DETECTION
    // =========================
    function parseCSVHeader(line) {
        const headers = [];
        let current = "";
        let insideQuotes = false;

        for (let i = 0; i < line.length; i++) {
            const char = line[i];

            if (char === '"') {
                if (insideQuotes && line[i + 1] === '"') {
                    current += '"';
                    i++;
                } else {
                    insideQuotes = !insideQuotes;
                }
            } else if (char === "," && !insideQuotes) {
                headers.push(current.trim());
                current = "";
            } else {
                current += char;
            }
        }

        headers.push(current.trim());
        return headers;
    }

    function showMessage(element, message) {
        if (element) element.textContent = message;
    }

    function clearResults() {
        if (bpmValue) bpmValue.textContent = "--";
        if (bpmMessage) bpmMessage.textContent = "";
        if (report) report.textContent = "";

        if (signalChart) {
            signalChart.destroy();
            signalChart = null;
        }
    }

    function fillColumnDropdown(selectElement, headers) {
        if (!selectElement) return;

        selectElement.innerHTML = "";

        headers.forEach(header => {
            const option = document.createElement("option");
            option.value = header;
            option.textContent = header;
            selectElement.appendChild(option);
        });
    }


    // =========================
    // 4. FILE SELECTION
    // =========================
    if (csvFile) {
        csvFile.addEventListener("change", function () {
            clearResults();

            const file = csvFile.files[0];

            if (!file) return;

            if (!file.name.toLowerCase().endsWith(".csv")) {
                showMessage(uploadMessage, "Please choose a CSV file.");
                csvFile.value = "";
                return;
            }

            if (file.size > 5 * 1024 * 1024) {
                showMessage(uploadMessage, "File is too large. Maximum size is 5 MB.");
                csvFile.value = "";
                return;
            }

            const reader = new FileReader();

            reader.onload = function (event) {
                const text = event.target.result;
                const firstLine = text.split(/\r?\n/)[0];

                if (!firstLine || firstLine.trim() === "") {
                    showMessage(uploadMessage, "The CSV file appears to be empty.");
                    return;
                }

                const headers = parseCSVHeader(firstLine);

                fillColumnDropdown(signalColumn, headers);

                // Fill time dropdown with "None" option
                if (timeColumn) {
                    timeColumn.innerHTML = "";

                    const noneOption = document.createElement("option");
                    noneOption.value = "none";
                    noneOption.textContent = "No time column";
                    timeColumn.appendChild(noneOption);

                    headers.forEach(header => {
                        const option = document.createElement("option");
                        option.value = header;
                        option.textContent = header;
                        timeColumn.appendChild(option);
                    });
                }

                // Automatically choose a likely signal column
                const signalKeywords = [
                    "signal", "green", "ppg", "pulse",
                    "amplitude", "value", "intensity"
                ];

                const signalMatch = headers.find(header =>
                    signalKeywords.some(keyword =>
                        header.toLowerCase().includes(keyword)
                    )
                );

                if (signalMatch && signalColumn) {
                    signalColumn.value = signalMatch;
                }

                // Automatically choose a likely time column
                const timeKeywords = ["time", "timestamp", "seconds"];

                const timeMatch = headers.find(header =>
                    timeKeywords.some(keyword =>
                        header.toLowerCase().includes(keyword)
                    )
                );

                if (timeMatch && timeColumn) {
                    timeColumn.value = timeMatch;
                }

                showMessage(
                    uploadMessage,
                    "CSV loaded! Select your signal column and time column."
                );

                console.log("CSV headers:", headers);
            };

            reader.onerror = function () {
                showMessage(uploadMessage, "Unable to read the CSV file.");
            };

            reader.readAsText(file);
        });
    }


    // =========================
    // 5. PROCESS CSV FORM
    // =========================
    if (uploadForm) {
        uploadForm.addEventListener("submit", async function (event) {
            event.preventDefault();

            clearResults();

            const file = csvFile?.files[0];

            if (!file) {
                showMessage(uploadMessage, "Please select a CSV file first.");
                return;
            }

            if (!signalColumn || !signalColumn.value) {
                showMessage(uploadMessage, "Please select a signal column.");
                return;
            }

            const formData = new FormData();

            formData.append("file", file);
            formData.append("signal_column", signalColumn.value);
            formData.append("time_column", timeColumn ? timeColumn.value : "none");
            formData.append("sampling_rate", samplingRate ? samplingRate.value : "100");

            showMessage(uploadMessage, "Processing signal... Please wait.");

            if (processBtn) {
                processBtn.disabled = true;
                processBtn.textContent = "Processing...";
            }

            try {
                const response = await fetch("/api/process-csv", {
                    method: "POST",
                    body: formData
                });

                const data = await response.json();

                if (!response.ok || !data.success) {
                    throw new Error(data.error || "Signal processing failed.");
                }

                // Display BPM
                if (bpmValue) {
                    bpmValue.textContent =
                        data.bpm !== null ? data.bpm : "--";
                }

                if (bpmMessage) {
                    bpmMessage.textContent =
                        data.bpm !== null
                        ? "Estimated heart rate from uploaded signal"
                        : "Unable to estimate BPM from this signal.";
                }

                showMessage(uploadMessage, "Signal processing completed successfully!");

                // Display report
                if (report) {
                    report.textContent =
                        "Sampling rate: " + data.sampling_rate + " Hz\n" +
                        "Samples processed: " + data.original.length + "\n" +
                        "Processing: Bandpass Filter → Moving Average → FFT";
                }

                // Draw chart
                drawSignalChart(data);

            } catch (error) {
                showMessage(uploadMessage, error.message);
                if (bpmValue) bpmValue.textContent = "--";
                if (bpmMessage) bpmMessage.textContent = "";
                console.error("Processing error:", error);
            } finally {
                if (processBtn) {
                    processBtn.disabled = false;
                    processBtn.textContent = "Process Signal";
                }
            }
        });
    }


    // =========================
    // 6. DRAW SIGNAL CHART
    // =========================
    function drawSignalChart(data) {
        if (!canvas || typeof Chart === "undefined") {
            showMessage(chartMessage, "Chart library is not available.");
            return;
        }

        if (signalChart) {
            signalChart.destroy();
        }

        // Reduce the number of plotted points for browser performance.
        // Processing still uses the complete dataset.
        const maxPoints = 1200;
        const totalPoints = data.time.length;
        const step = Math.max(1, Math.ceil(totalPoints / maxPoints));

        const labels = [];
        const originalData = [];
        const filteredData = [];
        const smoothedData = [];

        for (let i = 0; i < totalPoints; i += step) {
            labels.push(Number(data.time[i].toFixed(3)));
            originalData.push(data.original[i]);
            filteredData.push(data.filtered[i]);
            smoothedData.push(data.smoothed[i]);
        }
const oldChart = Chart.getChart(canvas);

if (oldChart) {
    oldChart.destroy();
}
        signalChart = new Chart(canvas, {
            type: "line",
            data: {
                labels: labels,
                datasets: [
                    {
                        label: "Original Signal",
                        data: originalData,
                        borderColor: "#7b879b",
                        borderWidth: 1,
                        pointRadius: 0
                    },
                    {
                        label: "Bandpass Filtered",
                        data: filteredData,
                        borderColor: "#36a2eb",
                        borderWidth: 1.5,
                        pointRadius: 0
                    },
                    {
                        label: "Smoothed Signal",
                        data: smoothedData,
                        borderColor: "#35d0a0",
                        borderWidth: 2,
                        pointRadius: 0
                    }
                ]
            },
            options: {
                responsive: true,
                maintainAspectRatio: false,
                animation: false,
                interaction: {
                    intersect: false,
                    mode: "index"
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
                            text: "Signal Amplitude"
                        }
                    }
                },
                plugins: {
                    legend: {
                        display: true
                    }
                }
            }
        });

        showMessage(chartMessage, "Signal graph generated successfully.");
    }

    // =========================
    // 7. WEBCAM CONTROLS
    // =========================
    const video = document.getElementById("cameraVideo");
    const cameraCanvas = document.getElementById("cameraCanvas");
    const cameraStatus = document.getElementById("cameraStatus");
    const startBtn = document.getElementById("startBtn");
    const stopBtn = document.getElementById("stopBtn");

    let cameraStream = null;

    async function startCamera() {
        if (!video) return;

        if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
            showMessage(cameraStatus, "Camera access is not supported in this browser.");
            return;
        }

        try {
            showMessage(cameraStatus, "Requesting camera permission...");

            cameraStream = await navigator.mediaDevices.getUserMedia({
                video: {
                    facingMode: "user",
                    width: { ideal: 640 },
                    height: { ideal: 480 }
                },
                audio: false
            });

            video.srcObject = cameraStream;
            await video.play();

            showMessage(cameraStatus, "Camera is active. Position your face in the frame.");
            if (startBtn) startBtn.disabled = true;
            if (stopBtn) stopBtn.disabled = false;

        } catch (error) {
            console.error("Camera error:", error);

            if (error.name === "NotAllowedError") {
                showMessage(cameraStatus, "Camera permission denied. Allow camera access in your browser.");
            } else if (error.name === "NotFoundError") {
                showMessage(cameraStatus, "No webcam detected on this device.");
            } else {
                showMessage(cameraStatus, "Could not start camera: " + error.message);
            }
        }
    }

    function stopCamera() {
        if (cameraStream) {
            cameraStream.getTracks().forEach(track => track.stop());
            cameraStream = null;
        }

        if (video) {
            video.srcObject = null;
        }

        if (startBtn) startBtn.disabled = false;
        if (stopBtn) stopBtn.disabled = true;

        showMessage(cameraStatus, "Camera stopped.");
    }

    if (startBtn) {
        startBtn.addEventListener("click", startCamera);
    }

    if (stopBtn) {
        stopBtn.addEventListener("click", stopCamera);
    }

    // Stop webcam if the page is closed or refreshed
    window.addEventListener("pagehide", stopCamera);

});
