import { icon } from './icons.js';

const $ = id => document.getElementById(id);
const canvas = $('canvas');
const answers = ['Yes', 'Probably', "Don't know", 'Probably not', 'No'];
const domainNames = {
  general: 'Open', public: 'Public Figure', page: 'Book Character', toon: 'Animated Character', game: 'Game Character', screen: 'Screen Character',
  personal: 'Someone You Know', animal: 'Animal', object: 'Thing',
};
const stateNames = {
  idle: 'Ready', connecting: 'Connecting', listening: 'Listening', speaking: 'Speaking', thinking: 'Thinking',
  solved: 'Solved', stumped: 'Round Over',
};
const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));

let limits = { questionLimit: 20, guessLimit: 5 };
let round = null;
let voice = null;
let connecting = false;
let audio = null;
let cache = new Map();
let retry = null;

async function post(path, data) {
  const response = await fetch(path, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(data),
  });
  const result = await response.json();
  if (!response.ok) throw new Error(result.error);
  return result;
}

function toast(message, action) {
  $('toast-text').textContent = message ?? '';
  $('toast').hidden = !message;
  retry = action;
  $('retry').hidden = !action;
}

// ── Round ────────────────────────────────────────────────────────────────

// Moves are cached by transcript, so a move fetched ahead of time is reused when the answer lands.
function moveFor(turns) {
  const key = JSON.stringify(turns.map(turn => [turn.text, turn.answer]));
  if (!cache.has(key)) {
    const pending = post('/api/telepa/move', { turns, domain: round.domain });
    pending.catch(() => cache.delete(key));
    cache.set(key, pending);
  }
  return cache.get(key);
}

// While the player is still listening to a question, work out the reply to both plain answers.
function lookAhead() {
  const { turns, current } = round;
  const replies = current.kind === 'guess' ? ['No'] : ['Yes', 'No'];
  for (const answer of replies) {
    moveFor([...turns, { kind: current.kind, text: current.text, answer }]).catch(() => {});
  }
}

const lineFor = move => move.kind === 'guess' ? `My guess: ${move.text}. Am I right?` : move.text;
const count = kind => round.turns.filter(turn => turn.kind === kind).length;

async function advance(turns, delegationId = null, silent = false) {
  const active = round;
  active.pending = true;
  render();
  try {
    const move = await moveFor(turns);
    if (round !== active) return;
    active.turns = turns;
    active.current = move;
    active.domain = move.domain;
    active.started ||= Date.now();
    if (move.kind === 'concede') return finish('stumped', delegationId);
    if (!silent) say(lineFor(move), delegationId);
    lookAhead();
  } catch (error) {
    if (round !== active) return;
    toast(error.message || 'Something went wrong.', () => { toast(); advance(turns); });
    if (delegationId) say('Something went wrong on my side. One moment.', delegationId);
  } finally {
    if (round === active) {
      active.pending = false;
      render();
    }
  }
}

function answer(text, delegationId = null) {
  if (!round?.current || round.pending || round.done) return;
  const { current } = round;
  const turns = [...round.turns, { kind: current.kind, text: current.text, answer: text, scripted: current.agent === 'Opener' }];
  toast();
  if (!delegationId) note(`The player answered "${text}" on screen.`);
  if (current.kind === 'guess') {
    const used = turns.filter(turn => turn.kind === 'guess').length;
    if (text === 'Yes' || used >= limits.guessLimit) {
      round.turns = turns;
      return finish(text === 'Yes' ? 'solved' : 'stumped', delegationId);
    }
  }
  advance(turns, delegationId);
}

function finish(result, delegationId = null) {
  round.done = result;
  round.ended = Date.now();
  round.endedFrame = performance.now();
  round.pending = false;
  const questions = count('question');
  say(result === 'solved'
    ? `I got it: ${round.current.text}, in ${questions} questions. Celebrate in one short sentence, then ask if they want another round.`
    : 'You stumped me. Congratulate the player in one short sentence, then ask if they want another round.', delegationId);
  // The microphone stays open long enough to hear "again", then the session closes.
  round.closing = setTimeout(disconnect, 30_000);
  render();
}

function undo() {
  if (!round?.turns.length || round.pending || round.done) return;
  note('The player took back their last answer.');
  advance(round.turns.slice(0, -1));
}

// Takes back one earlier answer. Later answers build on an opening question, so removing
// one of those asks it again; any other clue is dropped and the rest are kept.
function remove(index) {
  if (!round?.turns[index] || round.pending || round.done) return;
  const { turns } = round;
  note('The player removed an earlier answer.');
  advance(turns[index].scripted ? turns.slice(0, index) : turns.filter((_, at) => at !== index));
}

async function start() {
  $('start').disabled = true;
  audio ||= new AudioContext();
  if ($('voice').checked) {
    connecting = true;
    try {
      await connect();
    } catch (error) {
      disconnect();
      toast(error.name === 'NotAllowedError' ? 'Microphone is blocked. Use the buttons.' : 'Voice is unavailable. Use the buttons.');
    }
    connecting = false;
  }
  begin();
  // With voice on, the session's greeting already asks the first question.
  advance([], null, Boolean(voice));
}

function begin() {
  clearTimeout(round?.closing);
  round = { turns: [], current: null, pending: false, done: null, started: 0 };
  cache = new Map();
  toast();
  canvas.dataset.view = 'game';
}

// A new round keeps the voice session when it is still open.
function again() {
  if (!voice?.ready) {
    end();
    return start();
  }
  begin();
  advance([]);
}

function end() {
  clearTimeout(round?.closing);
  round = null;
  disconnect();
  toast();
  canvas.dataset.view = 'setup';
  $('start').disabled = false;
}

// ── Voice ────────────────────────────────────────────────────────────────

const patterns = [
  ["Don't know", /\b(don'?t know|do not know|no idea|not sure|no clue|unsure|can'?t say|maybe|no s[eé])\b/],
  ['Probably not', /\b(probably not|(don'?t|do not) think so|not really|doubt it|unlikely)\b/],
  ['Probably', /\b(probably|think so|kind of|kinda|sort of|i guess|mostly|partly|sometimes)\b/],
  ['No', /^(no|nope|nah|negative|not at all|never|incorrect|wrong)\b|\b(isn'?t|is not|it'?s not|doesn'?t|does not|wasn'?t|aren'?t|are not|i don'?t|i do not)\b/],
  ['Yes', /^(yes|yeah|yep|yup|yea|sure|correct|right|absolutely|definitely|of course|exactly|indeed|true|uh huh|mhm|mm hmm|that'?s (right|correct|it)|you got it|s[ií])\b|^(it|he|she|they|that|i) (is|are|does|do|did|was|has|have|can|am)$/],
];

// Maps a spoken reply to one of the five answers. Longer replies carry extra clues,
// so they go to the engine word for word unless `anyLength` is set.
function classify(text, anyLength = false) {
  const said = text.toLowerCase().replace(/[^\p{L}\p{N}' ]+/gu, ' ').replace(/\s+/g, ' ').trim();
  if (!said || (!anyLength && said.split(' ').length > 6)) return null;
  return patterns.find(([, pattern]) => pattern.test(said))?.[0] ?? null;
}

function send(event) {
  if (voice?.events?.readyState === 'open') voice.events.send(JSON.stringify(event));
}

// Hands the host a line to say. A delegation id ties it to the player's spoken answer.
function say(content, delegationId = null) {
  if (!voice?.ready) return;
  voice.heard = '';
  $('caption').textContent = '';
  send({ type: 'session.commentary.append', event_id: crypto.randomUUID(), delegation_id: delegationId, content });
}

// Silent context for the host. With a delegation id it also settles that delegation.
function note(content, delegationId = null) {
  if (voice?.ready) send({ type: 'session.thinking.append', event_id: crypto.randomUUID(), delegation_id: delegationId, content });
}

function take(delegationId) {
  const text = voice.heard.replace(/\s+/g, ' ').trim();
  voice.heard = '';
  voice.handledAt = Date.now();
  clearTimeout(voice.fallback);
  if (round?.done) {
    // After a round, "yes" or "again" starts the next one.
    const wants = classify(text, true) === 'Yes' || /\b(again|another|one more|play)\b/i.test(text);
    if (delegationId) note('', delegationId);
    return wants && Date.now() - round.ended > 2500 ? again() : undefined;
  }
  if (!round?.current || round.pending) return delegationId && note('', delegationId);
  const { current } = round;
  if (current.kind === 'guess') {
    const lean = { Yes: 'Yes', Probably: 'Yes', No: 'No', 'Probably not': 'No' }[classify(text, true)];
    return lean ? answer(lean, delegationId) : say(`I need a yes or a no. Is it ${current.text}?`, delegationId);
  }
  if (!text) return say(`I didn't catch that. ${current.text}`, delegationId);
  answer(classify(text) ?? text.slice(0, 200), delegationId);
}

// The host decided the player answered. Transcripts trail the audio, so wait for the words to settle.
async function onDelegation(session, delegationId) {
  clearTimeout(session.fallback);
  const since = Date.now();
  const justHandled = () => Date.now() - session.handledAt < 4000;
  while (Date.now() - since < 1500) {
    if (session.heard.trim() ? Date.now() - session.heardAt > 350 : justHandled()) break;
    await sleep(80);
  }
  if (voice !== session) return;
  if (!session.heard.trim() && justHandled()) return note('', delegationId);
  take(delegationId);
}

function onEvent(session, event) {
  if (event.type === 'session.started') {
    session.ready = true;
    session.onStarted();
  } else if (event.type === 'session.closed') {
    session.release();
  } else if (voice !== session) {
    // A closing session has nothing more to say to the game.
  } else if (event.type === 'session.input_transcript.delta') {
    // A long pause starts a new reply; earlier mutterings are not part of the answer.
    session.heard = Date.now() - session.heardAt > 2500 ? event.delta : session.heard + event.delta;
    session.heardAt = Date.now();
    $('caption').textContent = session.heard.trim();
    // If the host never delegates a clear answer, take it anyway. A guess or a new round needs a plain yes or no.
    clearTimeout(session.fallback);
    session.fallback = setTimeout(() => {
      if (voice !== session || !round?.current) return;
      const asking = !round.done && round.current.kind === 'question';
      const reply = classify(session.heard, !asking);
      if (asking ? reply : reply === 'Yes' || reply === 'No') take(null);
    }, 1800);
  } else if (event.type === 'session.delegation.created') {
    onDelegation(session, event.delegation.id);
  } else if (event.type === 'error') {
    console.warn('Telepa voice error', event.error?.code, event.error?.message);
  }
}

function analyser(stream) {
  const node = audio.createAnalyser();
  node.fftSize = 128;
  node.smoothingTimeConstant = 0.7;
  audio.createMediaStreamSource(stream).connect(node);
  return node;
}

async function connect() {
  const peer = new RTCPeerConnection();
  const session = voice = { peer, ready: false, muted: false, heard: '', heardAt: 0, handledAt: 0 };
  session.release = () => {
    clearTimeout(session.fallback);
    session.mic?.getTracks().forEach(track => track.stop());
    peer.close();
    if ($('speaker').srcObject === session.stream) $('speaker').srcObject = null;
  };
  peer.addEventListener('track', ({ track }) => {
    session.stream = new MediaStream([track]);
    $('speaker').srcObject = session.stream;
    $('speaker').play().catch(() => toast('Tap anywhere to hear Telepa.'));
    session.out = analyser(session.stream);
  });
  session.mic = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true } });
  for (const track of session.mic.getAudioTracks()) peer.addTrack(track, session.mic);
  session.in = analyser(session.mic);

  // The event channel must exist before the offer is created.
  session.events = peer.createDataChannel('oai-events');
  const started = new Promise((resolve, reject) => {
    session.onStarted = resolve;
    session.events.addEventListener('close', () => reject(new Error('Voice closed')));
    setTimeout(() => reject(new Error('Voice timed out')), 20_000);
  });
  session.events.addEventListener('message', ({ data }) => onEvent(session, JSON.parse(data)));
  session.events.addEventListener('close', () => {
    if (voice !== session) return;
    voice = null;
    session.release();
    if (round && !round.done) toast('Voice disconnected. Use the buttons.');
  });

  await peer.setLocalDescription(await peer.createOffer());
  if (peer.iceGatheringState !== 'complete') {
    await Promise.race([
      new Promise(resolve => peer.addEventListener('icegatheringstatechange', () => {
        if (peer.iceGatheringState === 'complete') resolve();
      })),
      sleep(5000),
    ]);
  }
  const { sdp } = await post('/api/telepa/session', { sdp: peer.localDescription.sdp });
  await peer.setRemoteDescription({ type: 'answer', sdp });
  await started;
}

function disconnect() {
  const session = voice;
  if (!session) return;
  voice = null;
  clearTimeout(session.fallback);
  // Free the microphone at once; keep the connection until the session confirms it closed.
  session.mic?.getTracks().forEach(track => track.stop());
  if (session.events?.readyState === 'open') {
    session.events.send(JSON.stringify({ type: 'session.close' }));
    setTimeout(session.release, 3000);
  } else {
    session.release();
  }
}

// ── Rendering ────────────────────────────────────────────────────────────

function row(turn, index) {
  const item = document.createElement('li');
  const text = document.createElement('span');
  const chip = document.createElement('span');
  const plain = answers.includes(turn.answer);
  text.textContent = plain ? turn.text : `${turn.text} “${turn.answer}”`;
  chip.textContent = turn.kind === 'guess' ? (turn.answer === 'Yes' ? 'Correct' : 'Wrong') : plain ? turn.answer : 'Said';
  chip.className = `chip ${turn.answer === 'Yes' ? 'on' : turn.answer === 'No' ? '' : 'outline'}`;
  if (turn.kind === 'guess') item.className = 'guess';
  item.append(text, chip);
  if (turn.kind === 'question' && !round.done) {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'icon-btn remove';
    button.title = turn.scripted ? 'Ask Again' : 'Remove';
    button.setAttribute('aria-label', `${button.title}: ${turn.text}`);
    button.disabled = round.pending;
    button.append(icon('cancel-01', 16));
    button.addEventListener('click', () => remove(index));
    item.append(button);
  }
  return item;
}

function setLine(text) {
  const line = $('line');
  if (line.textContent === text) return;
  line.textContent = text;
  line.classList.remove('swap');
  void line.offsetWidth;
  line.classList.add('swap');
}

function clock() {
  if (!round?.started) return '0:00';
  const seconds = Math.floor(((round.ended ?? Date.now()) - round.started) / 1000);
  return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`;
}

function render() {
  if (!round) return;
  const { turns, current, pending, done } = round;
  const asking = current && !done;
  const questions = count('question') + Number(asking && current.kind === 'question');
  const guesses = count('guess') + Number(asking && current.kind === 'guess');

  $('count').textContent = String(questions).padStart(2, '0');
  $('count-limit').textContent = `/${limits.questionLimit}`;
  $('clock').textContent = clock();
  $('undo').disabled = !turns.length || pending || Boolean(done);
  $('mic').disabled = !voice;
  $('mic').setAttribute('aria-pressed', String(Boolean(voice && !voice.muted)));

  $('clues').replaceChildren(...turns.map(row));
  $('clues').scrollTop = $('clues').scrollHeight;
  $('clue-count').textContent = turns.length;
  $('clues-empty').hidden = turns.length > 0;

  if (current) {
    $('agent').textContent = current.agent;
    $('domain').textContent = domainNames[current.domain];
    const confidence = done === 'solved' ? 1 : current.confidence;
    $('confidence').textContent = `${Math.round(confidence * 100)}%`;
    $('confidence-bar').style.width = `${confidence * 100}%`;
    $('pool').textContent = current.pool == null ? '—' : current.pool >= 6 ? '6+' : current.pool;
  }
  $('guesses').textContent = `${guesses}/${limits.guessLimit}`;

  if (done) {
    $('eyebrow').textContent = done === 'solved' ? 'Solved' : 'Round Over';
    setLine(done === 'solved' ? current.text : 'You Stumped Me');
    $('caption').textContent = `${done === 'solved' ? 'Got it in ' : ''}${count('question')} questions · ${clock()}`;
  } else if (current) {
    $('eyebrow').textContent = current.kind === 'guess' ? `Guess ${guesses}` : `Question ${questions}`;
    setLine(current.text);
  } else {
    $('eyebrow').textContent = 'Question 1';
    setLine('');
  }
  $('again').hidden = !done;

  const options = !asking ? [] : current.kind === 'guess' ? [['Correct', 'Yes'], ['Wrong', 'No']] : answers.map(label => [label, label]);
  $('composer').replaceChildren(...options.map(([label, value], index) => {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = index === 0 ? 'btn solid' : 'btn';
    button.textContent = label;
    button.disabled = pending;
    button.addEventListener('click', () => answer(value));
    return button;
  }));
}

// ── Orb ──────────────────────────────────────────────────────────────────

const ring = $('ring');
const pen = ring.getContext('2d');
const size = 280;
const ticks = 72;
const bins = new Uint8Array(64);
const still = matchMedia('(prefers-reduced-motion: reduce)');
let loudAt = 0;
let state = '';
ring.width = ring.height = size * devicePixelRatio;
pen.scale(devicePixelRatio, devicePixelRatio);
pen.lineCap = 'round';
pen.lineWidth = 2;

function levels(node) {
  if (!node) return null;
  node.getByteFrequencyData(bins);
  return bins;
}

function frame(time) {
  requestAnimationFrame(frame);
  const out = levels(voice?.out);
  if (out && Math.max(...out.subarray(0, 24)) > 40) loudAt = time;
  const next = connecting ? 'connecting'
    : round?.done ? round.done
    : time - loudAt < 350 && voice ? 'speaking'
    : round?.pending ? 'thinking'
    : voice?.ready && !voice.muted && round && !round.done ? 'listening'
    : 'idle';
  if (next !== state) {
    state = canvas.dataset.state = next;
    $('status-text').textContent = voice?.muted && next === 'idle' ? 'Muted' : stateNames[next];
    $('core').replaceChildren(icon(next === 'listening' ? 'mic-01' : next === 'solved' ? 'tick-02' : 'sparkles', 28));
  }
  const heard = state === 'speaking' ? out : state === 'listening' ? levels(voice.in) : null;
  const sweep = (time / 900) % 1;
  // A solved round sends one burst out through the ring.
  const burst = state === 'solved' && !still.matches ? Math.max(0, 1 - (time - round.endedFrame) / 900) ** 2 : 0;
  pen.clearRect(0, 0, size, size);
  for (let index = 0; index < ticks; index++) {
    // Mirror the spectrum so the ring is symmetric left to right.
    const bin = Math.min(index, ticks - index);
    const level = heard ? heard[Math.floor(bin * 0.6) + 1] / 255 : 0;
    let colour = '#dedede';
    if (state === 'speaking' || state === 'solved') colour = '#2f80ff';
    else if (state === 'listening') colour = level > 0.12 ? '#1a1a1a' : '#c4c4c4';
    else if (state === 'thinking' || state === 'connecting') {
      const distance = still.matches ? 0.5 : (index / ticks - sweep + 1) % 1;
      colour = distance > 0.75 ? '#1a1a1a' : '#dedede';
    }
    const angle = (index / ticks) * Math.PI * 2 - Math.PI / 2;
    const from = 76;
    const to = from + 5 + level * 40 + burst * 30;
    pen.strokeStyle = colour;
    pen.beginPath();
    pen.moveTo(size / 2 + Math.cos(angle) * from, size / 2 + Math.sin(angle) * from);
    pen.lineTo(size / 2 + Math.cos(angle) * to, size / 2 + Math.sin(angle) * to);
    pen.stroke();
  }
}
requestAnimationFrame(frame);
setInterval(() => { if (round && !round.done) $('clock').textContent = clock(); }, 1000);

// ── Wiring ───────────────────────────────────────────────────────────────

$('mic').append(icon('mic-01'));
$('undo').append(icon('arrow-left-02'));
$('end').append(icon('cancel-01'));
$('start').addEventListener('click', start);
$('again').addEventListener('click', again);
$('end').addEventListener('click', end);
$('undo').addEventListener('click', undo);
$('retry').addEventListener('click', () => retry?.());
$('mic').addEventListener('click', () => {
  voice.muted = !voice.muted;
  for (const track of voice.mic.getAudioTracks()) track.enabled = !voice.muted;
  state = '';
  render();
});

try {
  const response = await fetch('/api/telepa/status');
  const { live, ...rest } = await response.json();
  limits = rest;
  $('start').disabled = !live;
  if (!live) $('notice').textContent = 'Add OPENAI_API_KEY to telepa/.env, then restart the server.';
} catch {
  $('notice').textContent = 'The Telepa server is not running.';
}
