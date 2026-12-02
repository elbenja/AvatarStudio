// Hosted entry for Telepa's API: /api/telepa/status, /api/telepa/move and /api/telepa/session.
// The logic lives in telepa/handlers.mjs and is shared with the local server.
import { status, move, session, sameOrigin } from '../../telepa/handlers.mjs';

// A turn can chain three model calls.
export const config = { maxDuration: 60 };
const posts = { move, session };

export default async function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store');
  const { action } = req.query;
  const send = ([code, data]) => res.status(code).json(data);
  if (req.method === 'GET' && action === 'status') return send(status());
  if (req.method !== 'POST' || !Object.hasOwn(posts, action)) return send([404, { error: 'Page not found.' }]);
  if (!sameOrigin(req.headers)) return send([403, { error: 'Start the round in Telepa.' }]);
  if (!process.env.OPENAI_API_KEY) return send([503, { error: 'Telepa is not set up yet.' }]);
  return send(await posts[action](req.body));
}
