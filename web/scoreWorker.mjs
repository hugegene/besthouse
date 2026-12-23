// Runs in its own thread: checks one house and scores it. Scoring a large home can take
// several seconds, and this keeps the website answering other visitors meanwhile.

import { parentPort, workerData } from 'node:worker_threads';
import { checkHouse } from '../skills/besthouse/lib/schema/check.js';
import { scoreHouse } from '../simulation/engine/index.js';

const { errors, warnings } = checkHouse(workerData.house);
parentPort.postMessage(errors.length ? { errors, warnings } : { errors, warnings, result: scoreHouse(workerData.house) });
