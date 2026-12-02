// Wraps a handler from telepa/handlers.mjs as a hosted function. The local server (telepa/server.mjs)
// serves the same handlers at the same paths.
import { sameOrigin } from '../../telepa/handlers.mjs';

export const hosted = (method, handle) => async (req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  const send = ([code, data]) => res.status(code).json(data);
  if (req.method !== method) return send([404, { error: 'Page not found.' }]);
  if (method === 'GET') return send(handle());
  if (!sameOrigin(req.headers)) return send([403, { error: 'Start the round in Telepa.' }]);
  if (!process.env.OPENAI_API_KEY) return send([503, { error: 'Telepa is not set up yet.' }]);
  return send(await handle(req.body));
};
