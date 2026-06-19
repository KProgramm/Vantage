# Vantage — Peripheral Vision Assistant

> An accessibility tool that narrates the world your eyes can't see.

---

## The Problem

People living with **retinitis pigmentosa** and similar conditions that cause **tunnel vision** typically retain only a **20-degree central visual field** — roughly the width of your fist held at arm's length. The average human field of view spans 160–180 degrees.

A standard webcam captures **60–90 degrees** of the surrounding scene. That means a camera pointed forward sees almost 5× more than a person with tunnel vision can perceive. The edges of the frame — where approaching people, obstacles, open doors, and moving objects live — are entirely invisible to the user.

**Vantage bridges that gap.** It points an AI's attention specifically at the *periphery* of the camera frame, the part the user cannot see — and reads a short spoken description aloud in real time.

---

## Features

| Feature | Details |
|---|---|
| **Live webcam feed** | Mirrored selfie-style so left/right feel natural |
| **Describe Now** | Tap once → AI analyses the periphery → reads result aloud |
| **Continuous Mode** | Captures a frame every 12 seconds, speaks only when something new appears |
| **Deduplication** | Won't repeat the same description if the scene hasn't changed |
| **TTS** | Uses the browser's built-in `SpeechSynthesis` API — no extra setup |
| **High-contrast UI** | Large targets, blue-on-light-gray clinical palette, ARIA labels |
| **Secure API** | Groq API key stays on the backend — never sent to the browser |

---

## Project Structure

```
vantage/
├── backend/
│   ├── server.js        # Express server (calls the Groq API)
│   └── package.json
├── frontend/
│   ├── index.html
│   ├── style.css
│   └── app.js
├── .env.example         # Template: copy to backend/.env
└── README.md
```

---

## Prerequisites

- **Node.js** v18 or newer ([nodejs.org](https://nodejs.org))
- A **Groq API key** (free tier available)

---

## Step 1 — Get a Free Groq API Key

1. Go to **[Groq Console](https://console.groq.com/keys)**
2. Sign in or create a free account
3. Click **"Create API key"**
4. Copy the key — you'll need it in Step 3

The free tier has a very generous rate limit, well above what Vantage uses in continuous mode.

---

## Step 2 — Install Dependencies

```bash
cd backend
npm install
```

---

## Step 3 — Configure Your API Key

```bash
# From the project root:
cp .env.example backend/.env
```

Open `backend/.env` in a text editor and replace the placeholder:

```
GROQ_API_KEY=your_actual_key_here
PORT=3000
```

---

## Step 4 — Start the App

```bash
cd backend
npm start
```

You should see:

```
Vantage running at http://localhost:3000
```

Open **[http://localhost:3000](http://localhost:3000)** in your browser — the Express server serves both the API and the frontend from the same port. That's it.

---

## How to Use

1. **Allow camera access** when the browser prompts
2. **Single Shot mode** (default): tap **Describe Now** whenever you want an instant read-out of the peripheral scene
3. **Continuous mode**: switch the toggle, then tap **Start Continuous** — the app will silently scan every 12 seconds and speak only when something new appears at the edges of the frame

The blue circle in the center of the camera feed represents roughly what a person with tunnel vision can see. Everything outside that circle is what Vantage narrates.

---

## How the AI Prompt Works

Every captured frame is sent to **Llama 4 Scout via Groq** with an instruction to:
- Focus on everything **outside the central area** of the image
- Report people, obstacles, steps, doors, and furniture by position (left/right)
- Prioritise hazards first, then people, then large furniture
- Respond in **one or two spoken sentences, max 30 words**

This keeps the audio non-intrusive while surfacing only the information that matters for someone navigating with tunnel vision.

---

## Troubleshooting

| Issue | Fix |
|---|---|
| "Could not reach the backend" | Make sure `npm start` is running in `backend/` and visit `http://localhost:3000`, not via a `file://` URL |
| Camera shows black / permission denied | Allow camera access in browser settings and reload |
| No audio | Check system volume; try clicking the page first (browser autoplay policy requires a user gesture) |
| API key error | Double-check `backend/.env` has `GROQ_API_KEY=...` with no extra spaces or quotes |

---

## License

MIT — build on it, fork it, ship it.
