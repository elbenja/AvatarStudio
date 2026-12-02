import { session } from '../../telepa/handlers.mjs';
import { hosted } from './_hosted.js';

export const config = { maxDuration: 60 };
export default hosted('POST', session);
