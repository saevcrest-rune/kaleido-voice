const express = require('express');
const multer = require('multer');
const app = express();
const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: 15 * 1024 * 1024 } });
const MODEL = process.env.MODEL || 'claude-sonnet-4-6';
const OK_TYPES = ['application/pdf', 'image/png', 'image/jpeg', 'image/webp'];

app.use(express.json({ limit: '2mb' }));
app.use(express.static('public'));

app.get('/api/status', (req, res) => res.json({ keySet: !!process.env.ANTHROPIC_API_KEY }));

async function claude(system, messages, max = 4000) {
  const r = await fetch('https://api.anthropic.com/v1/messages', {
    method: 'POST',
    headers: { 'content-type': 'application/json', 'x-api-key': process.env.ANTHROPIC_API_KEY, 'anthropic-version': '2023-06-01' },
    body: JSON.stringify({ model: MODEL, max_tokens: max, system, messages })
  });
  const d = await r.json();
  if (!r.ok) { const e = new Error(d.error?.message || 'AI service error'); e.status = r.status; throw e; }
  return d.content.map(c => c.text || '').join('');
}
const parseJSON = t => JSON.parse(t.replace(/```json|```/g, '').trim());
const needKey = (res) => !process.env.ANTHROPIC_API_KEY && res.status(503).json({ error: 'key_not_set' });

const EXTRACT = `You are the document-extraction engine of an accessibility tool for students. Read the uploaded study material (OCR if scanned) and return ONLY JSON:
{"readable":true|false,"issue":"if not readable or partly unreadable, explain what is wrong and what a better upload looks like","language":"language of the source","title":"...","sections":[{"type":"heading|text|diagram|table","content":"verbatim text for heading/text; for table, rows as 'col1 | col2' lines","description":"for diagram/table only: an accessible description covering title, every label, spatial layout (what is above/left/connected to what), relationships, and the main educational takeaway"}]}
Rules: never invent text you cannot read. If the page is blurry, cropped or unreadable, set readable=false and sections=[]. Mark unclear words as [unclear].`;

app.post('/api/process', upload.single('file'), async (req, res) => {
  if (needKey(res)) return;
  const f = req.file;
  if (!f) return res.status(400).json({ error: 'no_file' });
  if (!OK_TYPES.includes(f.mimetype)) return res.status(415).json({ error: 'unsupported' });
  try {
    const block = f.mimetype === 'application/pdf'
      ? { type: 'document', source: { type: 'base64', media_type: f.mimetype, data: f.buffer.toString('base64') } }
      : { type: 'image', source: { type: 'base64', media_type: f.mimetype, data: f.buffer.toString('base64') } };
    const out = await claude(EXTRACT, [{ role: 'user', content: [block, { type: 'text', text: 'Extract and structure this material.' }] }], 8000);
    res.json(parseJSON(out));
  } catch (e) {
    if (e.status === 401) return res.status(401).json({ error: 'bad_key' });
    const corrupt = e.status === 400;
    res.status(corrupt ? 422 : 500).json({ error: corrupt ? 'unreadable' : 'failed', message: e.message });
  }
});

app.post('/api/chat', async (req, res) => {
  if (needKey(res)) return;
  const { message, doc, history = [], prefs = {} } = req.body;
  const system = `You are Kaleido, a patient voice tutor for Indian school and college students, including blind students and students with dyslexia. The student's uploaded material (structured JSON) is below. Use ONLY it as the source; if asked about something not in it, say so instead of guessing.
Preferences: language=${prefs.language}, format=${prefs.format}, complexity=${prefs.complexity}.
Languages: English, Hindi (Devanagari), Marathi (Devanagari), Hinglish (Hindi in Roman script). If the student asks for a language or format in their message, follow it. Keep technical terms recognisable.
Your reply will be spoken aloud: no markdown, no bullet symbols, short sentences, spell out symbols. For diagrams and tables describe labels, layout and relationships, not a list of objects. Keep context across turns ("again", "simpler", "example").
Return ONLY JSON: {"reply":"text to speak and show","lang":"en-IN|hi-IN|mr-IN","prefs":{"language":"English|Hindi|Marathi|Hinglish","format":"spoken|simple text|diagram description","complexity":"simple|standard|detailed"}}. Update prefs only if the student asked to change them.
MATERIAL: ${JSON.stringify(doc || 'none uploaded').slice(0, 60000)}`;
  try {
    const msgs = [...history.slice(-12), { role: 'user', content: message }];
    const out = await claude(system, msgs, 2000);
    try { res.json(parseJSON(out)); } catch { res.json({ reply: out, lang: 'en-IN' }); }
  } catch (e) { res.status(e.status === 401 ? 401 : 500).json({ error: e.status === 401 ? 'bad_key' : 'failed', message: e.message }); }
});

app.listen(3000, () => console.log('Kaleido Voice on http://localhost:3000'));
