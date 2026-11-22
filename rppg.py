import cv2
import mediapipe as mp
import numpy as np
import matplotlib.pyplot as plt
from collections import deque

# ==========================================
# SETTINGS
# ==========================================

MAX_FRAMES = 300
PLOT_UPDATE = 10

# ==========================================
# MEDIAPIPE FACE MESH
# ==========================================

mp_face_mesh = mp.solutions.face_mesh

face_mesh = mp_face_mesh.FaceMesh(
    static_image_mode=False,
    max_num_faces=1,
    refine_landmarks=True,
    min_detection_confidence=0.5,
    min_tracking_confidence=0.5
)

# ==========================================
# OPEN WEBCAM
# ==========================================

cap = cv2.VideoCapture(0)

if not cap.isOpened():
    print("ERROR: Could not open webcam.")
    exit()

# Set webcam resolution
cap.set(cv2.CAP_PROP_FRAME_WIDTH, 640)
cap.set(cv2.CAP_PROP_FRAME_HEIGHT, 480)

# ==========================================
# SIGNAL STORAGE
# ==========================================

red_signal = deque(maxlen=MAX_FRAMES)
green_signal = deque(maxlen=MAX_FRAMES)
blue_signal = deque(maxlen=MAX_FRAMES)

frame_count = 0

# ==========================================
# MATPLOTLIB GRAPH
# ==========================================

plt.ion()

fig, ax = plt.subplots()

line_red, = ax.plot([], [], label="Red")
line_green, = ax.plot([], [], label="Green")
line_blue, = ax.plot([], [], label="Blue")

ax.set_title("Raw rPPG Signal")
ax.set_xlabel("Frame")
ax.set_ylabel("Average Pixel Intensity")
ax.legend()

# ==========================================
# MAIN LOOP
# ==========================================

while True:

    # Capture frame
    ret, frame = cap.read()

    if not ret:
        print("ERROR: Could not read webcam frame.")
        break

    # Flip image horizontally
    frame = cv2.flip(frame, 1)

    # Convert BGR to RGB
    rgb_frame = cv2.cvtColor(frame, cv2.COLOR_BGR2RGB)

    # Detect face landmarks
    results = face_mesh.process(rgb_frame)

    # ======================================
    # FACE DETECTED
    # ======================================

    if results.multi_face_landmarks:

        face_landmarks = results.multi_face_landmarks[0]

        height, width, _ = frame.shape

        # ----------------------------------
        # FOREHEAD ROI
        # ----------------------------------

        # Facial landmarks
        p1 = face_landmarks.landmark[10]
        p2 = face_landmarks.landmark[151]
        p3 = face_landmarks.landmark[234]
        p4 = face_landmarks.landmark[454]

        # Convert normalized coordinates
        x1 = int(p3.x * width)
        x2 = int(p4.x * width)

        y1 = int(p1.y * height)
        y2 = int((p2.y + 0.12) * height)

        # Keep coordinates inside image
        x1 = max(0, min(width - 1, x1))
        x2 = max(0, min(width - 1, x2))
        y1 = max(0, min(height - 1, y1))
        y2 = max(0, min(height - 1, y2))

        # Arrange coordinates
        left = min(x1, x2)
        right = max(x1, x2)

        top = min(y1, y2)
        bottom = max(y1, y2)

        # ----------------------------------
        # EXTRACT ROI
        # ----------------------------------

        if right > left and bottom > top:

            roi = frame[top:bottom, left:right]

            if roi.size > 0:

                # Calculate average BGR values
                mean_bgr = np.mean(roi, axis=(0, 1))

                blue = mean_bgr[0]
                green = mean_bgr[1]
                red = mean_bgr[2]

                # Store signals
                red_signal.append(red)
                green_signal.append(green)
                blue_signal.append(blue)

                frame_count += 1

                # ----------------------------------
                # DRAW ROI
                # ----------------------------------

                cv2.rectangle(
                    frame,
                    (left, top),
                    (right, bottom),
                    (0, 255, 0),
                    2
                )

                cv2.putText(
                    frame,
                    "rPPG ROI",
                    (left, top - 10),
                    cv2.FONT_HERSHEY_SIMPLEX,
                    0.6,
                    (0, 255, 0),
                    2
                )

    # ======================================
    # SHOW WEBCAM
    # ======================================

    cv2.imshow(
        "Contactless Heart Rate - Webcam",
        frame
    )

    # ======================================
    # UPDATE GRAPH
    # ======================================

    if frame_count % PLOT_UPDATE == 0:

        if len(red_signal) > 10:

            x = np.arange(len(red_signal))

            line_red.set_data(
                x,
                list(red_signal)
            )

            line_green.set_data(
                x,
                list(green_signal)
            )

            line_blue.set_data(
                x,
                list(blue_signal)
            )

            ax.relim()
            ax.autoscale_view()

            plt.pause(0.001)

    # ======================================
    # PRESS Q TO EXIT
    # ======================================

    if cv2.waitKey(1) & 0xFF == ord("q"):
        break


# ==========================================
# CLEANUP
# ==========================================

cap.release()

cv2.destroyAllWindows()

face_mesh.close()

plt.ioff()
plt.show