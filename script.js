import { FilesetResolver, HandLandmarker } from
  "https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@latest/vision_bundle.mjs";

const video = document.getElementById("webcam");
const canvas = document.getElementById("handCanvas");
const ctx = canvas.getContext("2d");
const cameraStage = document.getElementById("cameraStage");
const placeholder = document.getElementById("cameraPlaceholder");
const startButton = document.getElementById("startButton");
const stopButton = document.getElementById("stopButton");
const cameraStatus = document.getElementById("cameraStatus");
const message = document.getElementById("message");
const display = document.getElementById("display");
const keys = [...document.querySelectorAll(".key")];

let handLandmarker = null;
let cameraStream = null;
let animationFrameId = null;
let lastVideoTime = -1;
let wasPinching = false;
let lastGestureTime = 0;
let expression = "";

const PINCH_THRESHOLD = 0.055;
const GESTURE_COOLDOWN_MS = 450;

function setMessage(text) {
  message.textContent = text;
}

function updateDisplay() {
  display.textContent = expression || "0";
}

function isOperator(value) {
  return ["+", "-", "*", "/"].includes(value);
}

function appendKey(value) {
  if (value === "C") {
    expression = "";
    updateDisplay();
    return;
  }

  if (value === "=") {
    calculate();
    return;
  }

  if (/^\d$/.test(value)) {
    expression += value;
  } else if (isOperator(value)) {
    if (!expression && value !== "-") return;
    if (/[+\-*/]$/.test(expression)) {
      expression = expression.slice(0, -1) + value;
    } else {
      expression += value;
    }
  }

  updateDisplay();
}

function calculate() {
  if (!expression || /[+\-*/]$/.test(expression)) {
    setMessage("Enter a complete calculation first.");
    return;
  }

  try {
    const tokens = expression.match(/\d+(?:\.\d+)?|[+\-*/]/g);
    if (!tokens || tokens.join("") !== expression) throw new Error("Invalid expression");

    const values = [];
    const operators = [];
    const precedence = { "+": 1, "-": 1, "*": 2, "/": 2 };

    function applyOperator() {
      const operator = operators.pop();
      const right = values.pop();
      const left = values.pop();

      if (left === undefined || right === undefined) throw new Error("Invalid calculation");
      if (operator === "+") values.push(left + right);
      if (operator === "-") values.push(left - right);
      if (operator === "*") values.push(left * right);
      if (operator === "/") {
        if (right === 0) throw new Error("Cannot divide by zero");
        values.push(left / right);
      }
    }

    let expectNumber = true;
    for (const token of tokens) {
      if (/^\d/.test(token)) {
        if (!expectNumber) throw new Error("Invalid calculation");
        values.push(Number(token));
        expectNumber = false;
      } else {
        if (expectNumber) throw new Error("Invalid calculation");
        while (operators.length && precedence[operators.at(-1)] >= precedence[token]) {
          applyOperator();
        }
        operators.push(token);
        expectNumber = true;
      }
    }

    if (expectNumber) throw new Error("Invalid calculation");
    while (operators.length) applyOperator();

    const result = values[0];
    if (!Number.isFinite(result)) throw new Error("Invalid result");
    expression = String(Number(result.toFixed(8)));
    updateDisplay();
    setMessage("Calculation complete.");
  } catch (error) {
    expression = "";
    updateDisplay();
    setMessage(error.message === "Cannot divide by zero" ? error.message : "Invalid calculation. Please try again.");
  }
}

keys.forEach((key) => {
  key.addEventListener("click", () => {
    appendKey(key.dataset.key);
    key.classList.add("gesture-active");
    setTimeout(() => key.classList.remove("gesture-active"), 140);
  });
});

async function createHandLandmarker() {
  if (handLandmarker) return handLandmarker;

  setMessage("Loading hand-tracking model. This may take a moment...");
  const vision = await FilesetResolver.forVisionTasks(
    "https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@latest/wasm"
  );

  handLandmarker = await HandLandmarker.createFromOptions(vision, {
    baseOptions: {
      modelAssetPath: "https://storage.googleapis.com/mediapipe-models/hand_landmarker/hand_landmarker/float16/1/hand_landmarker.task"
    },
    runningMode: "VIDEO",
    numHands: 1,
    minHandDetectionConfidence: 0.65,
    minHandPresenceConfidence: 0.65,
    minTrackingConfidence: 0.6
  });

  return handLandmarker;
}

async function startCamera() {
  startButton.disabled = true;

  try {
    if (!navigator.mediaDevices?.getUserMedia) {
      throw new Error("Camera access is unavailable. Open this site using HTTPS in a supported browser.");
    }

    await createHandLandmarker();

    cameraStream = await navigator.mediaDevices.getUserMedia({
      audio: false,
      video: {
        facingMode: "user",
        width: { ideal: 1280 },
        height: { ideal: 720 }
      }
    });

    video.srcObject = cameraStream;
    await video.play();

    canvas.width = video.videoWidth;
    canvas.height = video.videoHeight;
    video.style.display = "block";
    placeholder.classList.add("hidden");
    cameraStatus.textContent = "Camera active";
    cameraStatus.classList.add("active");
    stopButton.disabled = false;
    startButton.textContent = "Camera running";
    wasPinching = false;
    lastVideoTime = -1;
    setMessage("Show one hand. Move your index fingertip over a key and pinch to select it.");
    detectFrame();
  } catch (error) {
    console.error(error);
    setMessage(error.message || "Could not start the camera. Check browser permissions.");
    startButton.disabled = false;
    startButton.textContent = "Try again";
    stopCamera(false);
  }
}

function drawHand(landmarks) {
  ctx.clearRect(0, 0, canvas.width, canvas.height);
  if (!landmarks) return;

  // The canvas and video are both mirrored by CSS, so draw landmarks
  // in their original video coordinates to keep them aligned.
  const connections = [
    [0,1],[1,2],[2,3],[3,4], [0,5],[5,6],[6,7],[7,8],
    [5,9],[9,10],[10,11],[11,12], [9,13],[13,14],[14,15],[15,16],
    [13,17],[17,18],[18,19],[19,20], [0,17]
  ];

  ctx.lineWidth = Math.max(3, canvas.width / 250);
  ctx.strokeStyle = "#48e5e7";
  for (const [a, b] of connections) {
    ctx.beginPath();
    ctx.moveTo(landmarks[a].x * canvas.width, landmarks[a].y * canvas.height);
    ctx.lineTo(landmarks[b].x * canvas.width, landmarks[b].y * canvas.height);
    ctx.stroke();
  }

  for (const point of landmarks) {
    ctx.beginPath();
    ctx.arc(point.x * canvas.width, point.y * canvas.height, Math.max(3, canvas.width / 150), 0, Math.PI * 2);
    ctx.fillStyle = "#bda4ff";
    ctx.fill();
  }
}

function findKeyAtFinger(indexTip) {
  const stageRect = cameraStage.getBoundingClientRect();
  // The preview is mirrored with CSS, so flip the normalized x coordinate.
  const x = stageRect.left + (1 - indexTip.x) * stageRect.width;
  const y = stageRect.top + indexTip.y * stageRect.height;
  const element = document.elementFromPoint(x, y);
  return element?.closest(".key") || null;
}

function detectFrame() {
  if (!cameraStream || video.readyState < 2) {
    animationFrameId = requestAnimationFrame(detectFrame);
    return;
  }

  if (video.currentTime !== lastVideoTime) {
    lastVideoTime = video.currentTime;
    const result = handLandmarker.detectForVideo(video, performance.now());
    const landmarks = result.landmarks?.[0];

    if (landmarks) {
      drawHand(landmarks);

      const thumbTip = landmarks[4];
      const indexTip = landmarks[8];
      const pinchDistance = Math.hypot(
        thumbTip.x - indexTip.x,
        thumbTip.y - indexTip.y
      );
      const isPinching = pinchDistance < PINCH_THRESHOLD;

      if (isPinching && !wasPinching && performance.now() - lastGestureTime > GESTURE_COOLDOWN_MS) {
        const targetKey = findKeyAtFinger(indexTip);
        if (targetKey) {
          const value = targetKey.dataset.key;
          appendKey(value);
          targetKey.classList.add("gesture-active");
          setTimeout(() => targetKey.classList.remove("gesture-active"), 180);
          lastGestureTime = performance.now();
          setMessage(`Selected: ${targetKey.textContent.trim()}`);
        } else {
          setMessage("Pinch detected. Move your index fingertip over a calculator key.");
        }
      }

      wasPinching = isPinching;
    } else {
      drawHand(null);
      wasPinching = false;
    }
  }

  animationFrameId = requestAnimationFrame(detectFrame);
}

function stopCamera(showMessage = true) {
  if (animationFrameId) cancelAnimationFrame(animationFrameId);
  animationFrameId = null;

  if (cameraStream) {
    cameraStream.getTracks().forEach((track) => track.stop());
    cameraStream = null;
  }

  video.pause();
  video.srcObject = null;
  video.style.display = "none";
  ctx.clearRect(0, 0, canvas.width, canvas.height);
  placeholder.classList.remove("hidden");
  cameraStatus.textContent = "Camera off";
  cameraStatus.classList.remove("active");
  stopButton.disabled = true;
  startButton.disabled = false;
  startButton.textContent = "Start camera";
  wasPinching = false;

  if (showMessage) setMessage("Camera stopped. Your calculation is still available.");
}

startButton.addEventListener("click", startCamera);
stopButton.addEventListener("click", () => stopCamera());

window.addEventListener("beforeunload", () => {
  if (cameraStream) cameraStream.getTracks().forEach((track) => track.stop());
});
