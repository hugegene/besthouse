// Checks and scores houses in worker threads: a few at a time, with a waiting line and a
// time limit, so that one huge or malicious house cannot stall the website.

import { Worker } from 'node:worker_threads';

export function makeScorer({ atOnce = 2, waiting = 20, timeoutMs = 45_000 } = {}) {
  let running = 0;
  const line = [];

  const start = ({ house, resolve, reject }) => {
    running++;
    const worker = new Worker(new URL('./scoreWorker.mjs', import.meta.url), { workerData: { house } });
    let done = false;
    const finish = (fn, value) => {
      if (done) return;
      done = true;
      clearTimeout(timer);
      running--;
      if (line.length) start(line.shift());
      fn(value);
    };
    const timer = setTimeout(() => {
      worker.terminate();
      finish(reject, Object.assign(new Error('scoring took too long'), { code: 'TOO_SLOW' }));
    }, timeoutMs);
    worker.once('message', (answer) => finish(resolve, answer));
    worker.once('error', (err) => finish(reject, err));
    worker.once('exit', (code) => { if (code !== 0) finish(reject, new Error(`the scoring thread stopped with code ${code}`)); });
  };

  return {
    // Resolves to { errors, warnings, result } (result only when there are no errors).
    score(house) {
      return new Promise((resolve, reject) => {
        const job = { house, resolve, reject };
        if (running < atOnce) start(job);
        else if (line.length < waiting) line.push(job);
        else reject(Object.assign(new Error('too many houses are waiting to be scored'), { code: 'BUSY' }));
      });
    },
    get busy() { return running + line.length; },
  };
}
