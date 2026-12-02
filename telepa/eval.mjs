// Self-play check for the guessing engine: an oracle model holds each secret and answers.
// Run: node telepa/eval.mjs            (all targets)
//      node telepa/eval.mjs "A kettle" (your own targets)
import { nextMove, questionLimit, guessLimit } from './agents.mjs';

try { process.loadEnvFile(new URL('.env', import.meta.url)); } catch { /* key may come from the environment */ }

const targets = process.argv.slice(2).length ? process.argv.slice(2) : [
  'Lionel Messi', 'Taylor Swift', 'Albert Einstein', 'Barack Obama',
  'Pikachu', 'Harry Potter', 'Darth Vader', 'Mario',
  'my mom', 'my best friend', 'my dog',
  'A giraffe', 'A penguin',
  'A toothbrush', 'A pizza', 'The Eiffel Tower',
];

async function oracle(secret, move) {
  const response = await fetch('https://api.openai.com/v1/responses', {
    method: 'POST',
    headers: { Authorization: `Bearer ${process.env.OPENAI_API_KEY}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({
      model: 'gpt-6-luna',
      // The oracle reasons a little so its slips do not hide the engine's.
      reasoning: { effort: 'low' },
      store: false,
      instructions: `You are a player in twenty questions. You picked: ${secret}. If that starts with "my", it is your own and you know them personally.
Answer the way an ordinary person would, with exactly one of: Yes, No, Probably, Probably not, Don't know.
For a guess, reply Yes only if it names what you picked.`,
      input: move.kind === 'guess' ? `Guess: ${move.text}` : move.text,
    }),
  });
  const result = await response.json();
  return result.output.flatMap(item => item.content ?? []).findLast(part => part.type === 'output_text').text.trim().replace(/\.$/, '');
}

async function play(secret) {
  const turns = [];
  const times = [];
  let domain;
  while (true) {
    const started = Date.now();
    const move = await nextMove(turns, domain);
    if (move.agent !== 'Opener') times.push(Date.now() - started);
    domain = move.domain;
    if (move.kind === 'concede') break;
    const answer = await oracle(secret, move);
    turns.push({ kind: move.kind, text: move.text, answer, confidence: move.confidence });
    const guesses = turns.filter(turn => turn.kind === 'guess').length;
    if (move.kind === 'guess' && (answer === 'Yes' || guesses >= guessLimit)) break;
    if (turns.length > questionLimit + guessLimit) break;
  }
  const last = turns.at(-1);
  return { secret, solved: last?.kind === 'guess' && last.answer === 'Yes', turns, times };
}

const games = await Promise.all(targets.map(secret => play(secret).catch(error => {
  console.error(secret, error.message, error.code ?? '');
  return { secret, solved: false, turns: [], times: [] };
})));
const median = list => list.toSorted((a, b) => a - b)[Math.floor(list.length / 2)] ?? 0;
for (const game of games) {
  console.log(`\n${game.solved ? 'SOLVED ' : 'MISSED '} ${game.secret} in ${game.turns.length} turns`);
  for (const turn of game.turns) console.log(`  ${turn.confidence.toFixed(2)} ${turn.kind === 'guess' ? 'GUESS ' : ''}${turn.text} — ${turn.answer}`);
}
const solved = games.filter(game => game.solved);
console.log(`\nSolved ${solved.length}/${games.length}. Mean turns when solved: ${
  (solved.reduce((sum, game) => sum + game.turns.length, 0) / (solved.length || 1)).toFixed(1)}. Median model turn: ${
  median(games.flatMap(game => game.times))} ms.`);
