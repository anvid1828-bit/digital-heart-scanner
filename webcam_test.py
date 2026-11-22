import cv2
import time

cap = cv2.VideoCapture(0, cv2.CAP_DSHOW)

if not cap.isOpened():
    print("Webcam could not be opened!")
    exit()

print("Webcam opened successfully!")

# Allow the camera time to initialize
time.sleep(2)

while True:
    ret, frame = cap.read()

    if not ret or frame is None:
        print("Failed to capture frame. Retrying...")
        time.sleep(0.5)
        continue

    cv2.imshow("Digital Heart Scanner - Camera Test", frame)

    key = cv2.waitKey(1) & 0xFF

    if key == ord('s'):
        saved = cv2.imwrite("captured_photo.jpg", frame)

        if saved:
            print("Photo saved successfully!")
        else:
            print("Could not save photo!")

    elif key == ord('q'):
        break

cap.release()
cv2.destroyAllWindows()