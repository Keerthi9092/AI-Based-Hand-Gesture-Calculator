# Gesture Calculator (Web Version)

A browser-based hand-gesture calculator built with HTML, CSS, JavaScript, and MediaPipe Hand Landmarker.

## Run locally

1. Open this folder in VS Code.
2. Start a local web server. For example, install the VS Code extension **Live Server**.
3. Right-click `index.html` and choose **Open with Live Server**.
4. Click **Start camera** and allow camera permission.
5. Point your index fingertip at a calculator key in the camera preview.
6. Pinch your thumb and index finger together, then release to select the key.

Camera access requires HTTPS or localhost. The app processes camera frames in the browser.

## Deploy to Vercel

1. Push this folder to GitHub.
2. In Vercel, import the repository.
3. Set **Root Directory** to `web-calculator` (or the folder name you upload this project into).
4. Set Framework Preset to **Other**.
5. Leave Build Command and Output Directory empty.
6. Deploy.

MediaPipe Tasks Vision and the hand landmark model are loaded from their published CDN/model URLs at runtime, so an internet connection is required.
