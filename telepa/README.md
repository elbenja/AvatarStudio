# Telepa

A voice guessing game. The player thinks of a person, a character, an animal or an object, and Telepa works it out with yes-or-no questions.

## Run

Put `OPENAI_API_KEY=your-project-key` in `telepa/.env`, then from the repository root, with Node 22 or newer:

```bash
node telepa/server.mjs
```

Open http://127.0.0.1:4174. The server listens on loopback only. Voice and clues are sent to OpenAI, so use relationships ("my sister", "my dog") and keep private names to yourself.

Turn the Voice switch off on the start screen to play with buttons only.

## Hosted

The site build copies Telepa's pages to `/telepa/`, and the files in `api/telepa/` serve the same handlers (`handlers.mjs`) as Vercel functions. It needs `OPENAI_API_KEY` in the Vercel project's environment variables. The hosted page is open to anyone with the link and has no spend limit beyond a per-instance rate limit.

## How it works

- **Voice** (`server.mjs`, `app.js`): GPT-Live-1.1 over WebRTC. The voice model only hosts. When the player answers, it delegates to the browser, which asks the engine for the next line and hands it back to be spoken. Tapped answers work at any time. Undo takes back the last answer, and the X on a clue removes that one answer (an opening question is asked again).
- **Engine** (`agents.mjs`): GPT-6 Luna with low reasoning, one request per turn (about 2.7 seconds).
  - A scripted opener settles the kind of thing in two to five questions with no model call. For a fictional character it also asks where the character started: a book or comic, a video game, or animation.
  - The answers route the round to one of nine agents: Public Figures, Inner Circle, Animals, Things, four character specialists (Books & Comics, Animation, Video Games, Film & Television), or a Generalist when the opener answers are unclear.
  - Each turn the specialist lists up to six weighted candidates, then asks the question that splits their weight in half.
  - Code holds the model to its own numbers: it guesses once the favourite reaches 0.4, or when two front-runners together reach 0.6. It rejects repeated questions, repeated guesses and category guesses.
  - Before a guess is spoken, a checker answers the round's Yes and No questions for the guessed name without seeing the player's answers. Code compares the two: two clashes, or one among the last five questions, rule the name out. One older clash is forgiven as a player slip, and a guess the engine makes after being told about a clash is spoken unchecked. This adds about a second to a guess.
- **Look-ahead** (`app.js`): while the player thinks, the browser fetches the next move for both Yes and No, so the usual reply is instant. This triples engine requests.
- **Interface** (`index.html`, `style.css`, `tokens.css`, `icons.js`): built on the 3DandCanvas design system.

## Measure

```bash
node telepa/eval.mjs
```

Plays 16 rounds against a model that answers for a secret target, and sometimes answers loosely as people do, and prints each transcript, the share solved, mean turns and median model latency. Pass targets as arguments to test others: `node telepa/eval.mjs "Frida Kahlo" "A bicycle"`. Results move by a round or two between runs.

See [the prototype plan](PLAN.md).
