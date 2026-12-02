import { move } from '../../telepa/handlers.mjs';
import { hosted } from './_hosted.js';

// A turn can chain three model calls.
export const config = { maxDuration: 60 };
export default hosted('POST', move);
