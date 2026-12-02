import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';

try { process.loadEnvFile(new URL('.env', import.meta.url)); } catch { /* no key: the page says so */ }
const { nextMove, firstQuestion, questionLimit, guessLimit } = await import('./agents.mjs');

const host = '127.0.0.1';
const port = 4174;
const origin = `http://${host}:${port}`;
const key = process.env.OPENAI_API_KEY;
const files = {
  '/': ['index.html', 'text/html'],
  '/app.js': ['app.js', 'text/javascript'],
  '/icons.js': ['icons.js', 'text/javascript'],
  '/style.css': ['style.css', 'text/css'],
  '/tokens.css': ['tokens.css', 'text/css'],
};

// The voice model only hosts. Every question and guess comes from the engine in agents.mjs,
// delivered by the browser as a client delegation result.
const hostInstructions = `You are Telepa, the voice of a mind-reading guessing game. The player secretly thinks of a person, a character, an animal or a thing, and you uncover it with yes-or-no questions.
Sound quick, curious and a little theatrical, like a confident stage mentalist. One short sentence per turn. Speak the player's language.

Backchannel policy: Use few backchannels. A brief "mm" or "interesting" is enough.

Interruption policy: Stop speaking when the player interrupts. Listen to what they say.

Delegation policy:
Backend tools:
- Game engine: tracks every clue and decides the next question or the guess. It is the only source of questions and guesses.

Delegate to the backend when:
- The player answers the current question or reacts to your guess, in any words: "yes", "nope", "I think so", "no idea", "sort of", or a longer answer. A reply to a guess always goes to the backend, even a single "yes".
- A round has ended and the player says whether they want another one.

Do not delegate when:
- The player asks you to repeat or explain the current question. Repeat it.
- The player chats or thinks out loud without answering. Bring them back to the question in a few words.
- The player wants to change an earlier answer. Tell them to tap Undo on the screen.

Delegate to the backend before saying anything that depends on the engine.
Never invent a question or a guess, and never guess while waiting.
When the engine's line arrives, say it at once and keep its meaning exact. You may put two or three words of reaction in front of it.
Never ask for names or private details, and never claim to really read minds.`;

function json(res, status, data) {
  res.writeHead(status, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' });
  res.end(JSON.stringify(data));
}

async function readBody(req, limit) {
  let body = '';
  for await (const chunk of req) {
    body += chunk;
    if (body.length > limit) throw new Error('Request too large');
  }
  return JSON.parse(body);
}

function failure(error) {
  if (error.status === 401 || error.status === 403) return [503, 'Check the OpenAI key and its permissions.'];
  if (error.code === 'insufficient_quota' || error.code === 'billing_hard_limit_reached') {
    return [503, 'OpenAI usage is blocked. Check billing and usage limits.'];
  }
  if (error.status === 429) return [429, 'OpenAI is limiting requests. Try again in a moment.'];
  if (error.name === 'TimeoutError') return [504, 'OpenAI took too long. Try again.'];
  return [502, 'That turn failed. Try again.'];
}

let recent = [];
function allow(perMinute) {
  const now = Date.now();
  recent = recent.filter(time => time > now - 60_000);
  if (recent.length >= perMinute) return false;
  recent.push(now);
  return true;
}

async function move(req, res) {
  let turns;
  let domain;
  try {
    ({ turns, domain } = await readBody(req, 16_384));
    const valid = Array.isArray(turns) && turns.length <= questionLimit + guessLimit &&
      turns.every(turn => turn && ['question', 'guess'].includes(turn.kind) &&
        typeof turn.text === 'string' && turn.text.length <= 200 &&
        typeof turn.answer === 'string' && turn.answer.length <= 200);
    if (!valid) throw new Error('Invalid round');
  } catch {
    return json(res, 400, { error: 'This round could not be read. Start again.' });
  }
  // Each turn is fetched three times: once for real and once ahead for Yes and for No.
  if (!allow(120)) return json(res, 429, { error: 'Too many requests. Wait a moment.' });
  try {
    return json(res, 200, await nextMove(turns, domain));
  } catch (error) {
    console.warn('Telepa move failed', { type: error.name, status: error.status, code: error.code });
    const [status, message] = failure(error);
    return json(res, status, { error: message });
  }
}

async function session(req, res) {
  let sdp;
  try {
    ({ sdp } = await readBody(req, 32_768));
    if (typeof sdp !== 'string' || !sdp.trim()) throw new Error('Missing offer');
  } catch {
    return json(res, 400, { error: 'The voice connection could not be read.' });
  }
  if (!allow(120)) return json(res, 429, { error: 'Too many requests. Wait a moment.' });
  const response = await fetch('https://api.openai.com/v1/live/sessions', {
    method: 'POST',
    headers: { Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' },
    signal: AbortSignal.timeout(20_000),
    body: JSON.stringify({
      session: {
        model: 'gpt-live-1.1',
        instructions: hostInstructions,
        // Give the engine the longest allowed head start before the model fills the silence.
        delegation: { type: 'client', acknowledgement_delay_ms: 800 },
        input: [{
          type: 'message',
          role: 'developer',
          content: [{
            type: 'input_text',
            text: `Greet the player now in English in one short sentence as Telepa, then ask the first question: "${firstQuestion}" Then pause and listen.`,
          }],
        }],
      },
      transport: { type: 'webrtc', sdp },
    }),
  }).catch(error => error);
  if (!response.ok) {
    const details = response instanceof Response ? await response.json().catch(() => null) : null;
    console.warn('Telepa voice session failed', {
      status: response.status, code: details?.error?.code, message: details?.error?.message ?? response.message,
    });
    const [status, message] = failure({ status: response.status, code: details?.error?.code, name: response.name });
    return json(res, status, { error: status === 502 ? 'Voice could not start.' : message });
  }
  const result = await response.json();
  return json(res, 201, { sdp: result.transport.sdp });
}

createServer(async (req, res) => {
  if (req.headers.host !== `${host}:${port}`) return json(res, 403, { error: 'Local access only.' });
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Content-Security-Policy',
    "default-src 'self'; style-src 'self' https://fonts.googleapis.com; font-src https://fonts.gstatic.com; frame-ancestors 'none'; base-uri 'none'");
  if (req.method === 'GET' && req.url === '/api/status') {
    return json(res, 200, { live: Boolean(key), questionLimit, guessLimit });
  }
  if (req.method === 'POST' && (req.url === '/api/move' || req.url === '/api/session')) {
    if (req.headers.origin !== origin || req.headers['content-type'] !== 'application/json') {
      return json(res, 403, { error: 'Start the round in Telepa.' });
    }
    if (!key) return json(res, 503, { error: 'Add an OpenAI key to telepa/.env.' });
    return req.url === '/api/move' ? move(req, res) : session(req, res);
  }
  if (req.method === 'GET' && Object.hasOwn(files, req.url)) {
    const [file, type] = files[req.url];
    const content = await readFile(new URL(file, import.meta.url));
    res.writeHead(200, { 'Content-Type': `${type}; charset=utf-8`, 'Cache-Control': 'no-store' });
    return res.end(content);
  }
  return json(res, 404, { error: 'Page not found.' });
}).listen(port, host, () => console.log(`Telepa is at ${origin}`));
