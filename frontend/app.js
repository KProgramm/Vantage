// Vantage — Peripheral Vision Assistant
// Frontend application logic

const BACKEND_URL = '/api/describe';
const CONTINUOUS_INTERVAL_MS = 12000; // 12 seconds
const RATE_LIMIT_COOLDOWN_MS = 65000; // back off 65s after a 429
const SIMILARITY_THRESHOLD = 0.72;    // to skip repeated descriptions

// ── DOM refs ──────────────────────────────────────────────────────────────────
const video        = document.getElementById('video');
const canvas       = document.getElementById('canvas');
const statusBar    = document.getElementById('status-bar');
const descBox      = document.getElementById('description-box');
const btnDescribe  = document.getElementById('btn-describe');
const btnContinuous = document.getElementById('btn-toggle-continuous');
const btnSingle    = document.getElementById('btn-single');
const btnCont      = document.getElementById('btn-continuous');
const camWrapper   = document.querySelector('.camera-wrapper');

// ── State ─────────────────────────────────────────────────────────────────────
let stream = null;
let mode = 'single';              // 'single' | 'continuous'
let continuousActive = false;     //  async continuous loop
let isBusy = false;               // no double-tap
let lastDescription = '';         // for deduplication in continuous mode
let rateLimitedUntil = 0;         // epoch ms; non-zero means we're in cooldown

// ── Camera setup ──────────────────────────────────────────────────────────────
async function startCamera() {
  try {
    stream = await navigator.mediaDevices.getUserMedia({
      video: { facingMode: 'user', width: { ideal: 1280 }, height: { ideal: 960 } },
      audio: false,
    });
    video.srcObject = stream;
    setStatus('Camera ready', '');
  } catch (err) {
    setStatus('Camera access denied', 'error');
    descBox.textContent = 'Please allow camera access and reload the page.';
    console.error('Camera error:', err);
  }
}

// ── Frame capture ─────────────────────────────────────────────────────────────
function captureFrame() {
  const w = video.videoWidth;
  const h = video.videoHeight;
  if (!w || !h) return null;

  canvas.width  = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');

  ctx.drawImage(video, 0, 0, w, h);

  return canvas.toDataURL('image/jpeg', 0.82);
}

// ── Helpers ───────────────────────────────────────────────────────────────────
const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));

// ── API call ──────────────────────────────────────────────────────────────────
async function fetchDescription(imageData) {
  const response = await fetch(BACKEND_URL, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ imageData }),
  });

  if (response.status === 429) {
    const err = new Error('Rate limited by Gemini API');
    err.rateLimited = true;
    throw err;
  }

  if (!response.ok) {
    const err = await response.json().catch(() => ({}));
    throw new Error(err.error || `HTTP ${response.status}`);
  }

  const data = await response.json();
  return data.description ?? '';
}
// ── Speech synthesis ──────────────────────────────────────────────────────────
function speak(text) {
  if (!text || text.trim() === '') return;
  window.speechSynthesis.cancel(); // stop any ongoing speech
  const utter = new SpeechSynthesisUtterance(text);
  utter.rate  = 0.95;
  utter.pitch = 1.0;
  utter.volume = 1.0;

  utter.onstart = () => setStatus('Speaking…', 'speaking');
  utter.onend   = () => {
    if (mode === 'single') setStatus('Ready', '');
  };
  window.speechSynthesis.speak(utter);
}

// ── Status helper ─────────────────────────────────────────────────────────────
function setStatus(text, cls) {
  statusBar.textContent = text;
  statusBar.className   = 'status-bar' + (cls ? ` ${cls}` : '');
}

// ── Similarity check (simple word-overlap Jaccard) ────────────────────────────
function isTooSimilar(a, b) {
  const words = str => new Set(str.toLowerCase().replace(/[^a-z0-9 ]/g, '').split(/\s+/).filter(Boolean));
  const setA = words(a);
  const setB = words(b);
  if (setA.size === 0 || setB.size === 0) return false;
  const intersection = [...setA].filter(w => setB.has(w)).length;
  const union = new Set([...setA, ...setB]).size;
  return intersection / union >= SIMILARITY_THRESHOLD;
}

// ── Core describe action ──────────────────────────────────────────────────────
async function runDescribe({ skipSimilarityCheck = false } = {}) {
  if (isBusy) return;
  isBusy = true;
  btnDescribe.disabled = true;

  try {
    setStatus('Capturing…', 'analyzing');
    const imageData = captureFrame();
    if (!imageData) {
      setStatus('No video signal yet', 'error');
      return;
    }

    setStatus('Analyzing periphery…', 'analyzing');
    const description = await fetchDescription(imageData);

    if (!description) {
      setStatus('No response from AI', 'error');
      return;
    }
    const isClear = /periphery clear/i.test(description);

    // In continuous mode, skip speaking if the scene hasn't changed
    if (!skipSimilarityCheck && mode === 'continuous' && isTooSimilar(description, lastDescription)) {
      setStatus('No change detected', '');
      return;
    }

    lastDescription = description;
    descBox.textContent = description;

    // Only speak non-trivial descriptions in continuous mode to reduce noise
    if (skipSimilarityCheck || !isClear || mode === 'single') {
      speak(description);
    } else {
      setStatus('Monitoring…', '');
    }

  } catch (err) {
    console.error('Describe error:', err);
    if (err.rateLimited) {
      rateLimitedUntil = Date.now() + RATE_LIMIT_COOLDOWN_MS;
      setStatus('Waiting before next check…', '');
    } else {
      setStatus(`Error: ${err.message}`, 'error');
      descBox.textContent = 'Could not reach the backend. Is the server running?';
    }
  } finally {
    isBusy = false;
    btnDescribe.disabled = false;
  }
}

// ── Single-shot mode ──────────────────────────────────────────────────────────
function describeNow() {
  runDescribe({ skipSimilarityCheck: true });
}

// ── Continuous mode ───────────────────────────────────────────────────────────
// scheduled until the previous one has fully completed.
async function continuousLoop() {
  while (continuousActive) {
    const now = Date.now();

    if (rateLimitedUntil > now) {
      const secsLeft = Math.ceil((rateLimitedUntil - now) / 1000);
      setStatus(`Waiting ${secsLeft}s before next check…`, '');
      await sleep(1000);
      continue;
    }

    await runDescribe();

    if (continuousActive) {
      setStatus('Monitoring…', '');
      await sleep(CONTINUOUS_INTERVAL_MS);
    }
  }
}
function startContinuous() {
  if (continuousActive) return;
  continuousActive = true;
  camWrapper.classList.add('continuous-active');
  btnContinuous.textContent = 'Stop Continuous';
  btnContinuous.classList.add('running');
  setStatus('Monitoring periphery…', 'analyzing');
  continuousLoop();
}
function stopContinuous() {
  continuousActive = false;
  window.speechSynthesis.cancel();
  camWrapper.classList.remove('continuous-active');
  btnContinuous.textContent = 'Start Continuous';
  btnContinuous.classList.remove('running');
  setStatus('Stopped', '');
}

function toggleContinuous() {
  continuousActive ? stopContinuous() : startContinuous();
}

// ── Mode switching ────────────────────────────────────────────────────────────
function setMode(m) {
  mode = m;

  // Update toggle button styles
  btnSingle.classList.toggle('active', m === 'single');
  btnSingle.setAttribute('aria-pressed', String(m === 'single'));
  btnCont.classList.toggle('active', m === 'continuous');
  btnCont.setAttribute('aria-pressed', String(m === 'continuous'));

  // Show or hide the correct action button and update shortcut hint
  const hint = document.getElementById('shortcut-hint');
  if (m === 'single') {
    stopContinuous();
    btnDescribe.hidden = false;
    btnContinuous.hidden = true;
    if (hint) hint.textContent = 'Press Space to describe';
  } else {
    btnDescribe.hidden = true;
    btnContinuous.hidden = false;
    setStatus('Ready — press Start Continuous', '');
    if (hint) hint.textContent = 'Press Space to start / stop';
  }

  // Return focus to the document so the spacebar handler fires immediately.
  document.activeElement?.blur();
}

// ── Onboarding ────────────────────────────────────────────────────────────────
const onboardingModal = document.getElementById('onboarding-modal');

function dismissOnboarding() {
  onboardingModal.classList.add('hidden');
  bootCamera();
}

// ── Keyboard shortcut (Space) ─────────────────────────────────────────────────
document.addEventListener('keydown', e => {
  if (e.code !== 'Space') return;
  if (!onboardingModal.classList.contains('hidden')) return; // modal still open
  if (e.target.tagName === 'BUTTON') return; // let buttons handle their own space
  e.preventDefault();
  if (mode === 'single') {
    describeNow();
  } else {
    toggleContinuous();
  }
});

// ── Boot ──────────────────────────────────────────────────────────────────────
async function bootCamera() {
  if (!navigator.mediaDevices?.getUserMedia) {
    setStatus('Camera API not supported', 'error');
    descBox.textContent = 'Please use a modern browser (Chrome, Firefox, Edge, Safari 14+) over HTTPS or localhost.';
    return;
  }
  if (!window.speechSynthesis) {
    descBox.textContent += '\n⚠ SpeechSynthesis not available in this browser. Text descriptions will still appear above.';
  }
  setStatus('Starting camera…', '');
  await startCamera();
}