require('dotenv').config();
const express = require('express');
const fetch = require('node-fetch');
const path = require('path');

const app = express();
const PORT = process.env.PORT || 3000;
const GROQ_API_KEY = process.env.GROQ_API_KEY;
const GROQ_MODEL = 'meta-llama/llama-4-scout-17b-16e-instruct';
const GROQ_API_URL = 'https://api.groq.com/openai/v1/chat/completions';

app.use(express.static(path.join(__dirname, '..', 'frontend')));
app.use(express.json({ limit: '10mb' }));

const PERIPHERY_PROMPT = `You are an accessibility assistant for someone with severe tunnel vision (retinitis pigmentosa). Their usable visual field covers only the central ~20% circle of the image — everything outside that circle is completely invisible to them.

Describe what is visible in the LEFT side, RIGHT side, TOP, and BOTTOM of this image — the areas outside the center. This includes furniture, people, doors, walls, steps, and objects. You are describing the parts of the scene they literally cannot perceive.

Always check for open doors, doorways, or steps first — if any are present, mention them before anything else.

Otherwise report in this order: people, then large furniture or obstacles that could be walked into, then other objects.

Respond in 1-2 natural spoken sentences — no labels, no lists, no "Left side:" or "Right:" prefixes. Write as you would speak it aloud. Example: "There's an open door on your right and a chair on the left."

If nothing is visible outside the central area, say exactly: "Periphery clear."

Rules:
- 1-2 sentences, max 30 words total
- Name what it is and where: "chair on the left", "open door on the right"
- Never imply motion — this is a single still frame with no motion data
- Ignore the user's own hands, arms, legs, or feet
- LEFT in the image = physically to the user's left; RIGHT = physically to the user's right`;

app.post('/api/describe', async (req, res) => {
  if (!GROQ_API_KEY) {
    return res.status(500).json({ error: 'GROQ_API_KEY not configured on server.' });
  }

  const { imageData } = req.body;
  if (!imageData) {
    return res.status(400).json({ error: 'Missing imageData in request body.' });
  }

  const dataUrl = imageData.startsWith('data:')
    ? imageData
    : `data:image/jpeg;base64,${imageData}`;

  const payload = {
    model: GROQ_MODEL,
    messages: [
      {
        role: 'user',
        content: [
          { type: 'text', text: PERIPHERY_PROMPT },
          { type: 'image_url', image_url: { url: dataUrl } },
        ],
      },
    ],
    temperature: 0.4,
    max_tokens: 256,
  };
  try {
    const response = await fetch(GROQ_API_URL, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Authorization': `Bearer ${GROQ_API_KEY}`,
      },
      body: JSON.stringify(payload),
    });

    if (response.status === 429) {
      return res.status(429).json({ error: 'Rate limited by Groq API.' });
    }

    const rawText = await response.text();

    if (!response.ok) {
      console.error('Groq API error:', rawText);
      return res.status(response.status).json({ error: 'Groq API request failed.', details: rawText });
    }

    const data = JSON.parse(rawText);
    const text = data?.choices?.[0]?.message?.content ?? '';
    res.json({ description: text.trim() });
  } catch (err) {
    console.error('Server error:', err);
    res.status(500).json({ error: 'Internal server error.' });
  }
});

app.get('/health', (_req, res) => res.json({ status: 'ok' }));

app.listen(PORT, () => {
  console.log(`Vantage running at http://localhost:${PORT}`);
  if (!GROQ_API_KEY) {
    console.warn('WARNING: GROQ_API_KEY is not set. Copy .env.example to .env and add your key.');
  }
});
