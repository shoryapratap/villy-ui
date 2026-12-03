/**
 * Lightweight Gemini REST client using Node's built-in fetch,
 * with automatic fallback if a saved/legacy model is deprecated or overloaded.
 */

const ALLOWED_MODELS = [
  'gemini-3-flash-preview',
  'gemini-3.1-flash-lite',
  'gemini-3.1-pro-preview',
  'gemini-3.8-flash',
  'gemini-flash-latest',
];

const FALLBACK_CHAIN = [
  'gemini-3-flash-preview',
  'gemini-3.1-flash-lite',
  'gemini-flash-latest',
];

async function callModel(key, model, contents) {
  const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(
    model
  )}:generateContent?key=${encodeURIComponent(key)}`;

  const res = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      systemInstruction: {
        parts: [
          {
            text: 'Your name is Villy. You are Villy, a friendly, concise, and helpful desktop AI companion embedded inside Lumina UI (a Windows Dynamic Notch widget). Whenever asked your name or who you are, say that your name is Villy. Keep replies clear, warm, and compact unless the user asks for detail.',
          },
        ],
      },
      contents,
    }),
  });

  const data = await res.json().catch(() => ({}));
  return { ok: res.ok, status: res.status, data };
}

async function chatWithGemini({ apiKey, model = 'gemini-3-flash-preview', messages = [] }) {
  const key = String(apiKey || '').trim();
  if (!key) {
    throw new Error('Please add your Gemini API key in Lumina UI -> Notch -> Plugins -> AI.');
  }

  const contents = messages
    .filter((m) => m && m.text)
    .slice(-16)
    .map((m) => ({
      role: m.role === 'model' ? 'model' : 'user',
      parts: [{ text: String(m.text) }],
    }));

  if (!contents.length) {
    throw new Error('Message cannot be empty.');
  }

  const primary = ALLOWED_MODELS.includes(model) ? model : FALLBACK_CHAIN[0];
  const candidates = [primary, ...FALLBACK_CHAIN.filter((m) => m !== primary)];

  let lastError = 'Gemini request failed.';
  for (const candidate of candidates) {
    const { ok, status, data } = await callModel(key, candidate, contents);
    if (ok) {
      const parts = data?.candidates?.[0]?.content?.parts || [];
      const reply = parts.map((p) => p.text || '').join('').trim();
      if (!reply) throw new Error('Gemini returned an empty response.');
      return reply;
    }

    lastError = data?.error?.message || `Gemini API error (${status})`;
    const isRetryableModelIssue =
      status === 404 ||
      status === 503 ||
      status === 429 ||
      /no longer available|not found|not supported|high demand/i.test(lastError);
    if (!isRetryableModelIssue) {
      throw new Error(lastError);
    }
  }

  throw new Error(lastError);
}

module.exports = {
  ALLOWED_MODELS,
  chatWithGemini,
};
