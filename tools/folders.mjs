// The folders a local browser needs to draw a home: the simulation, and the skill's layout code.

import { fileURLToPath } from 'node:url';
import path from 'node:path';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
export const simulationFolders = [
  ['/simulation/', path.join(root, 'simulation')],
  ['/skills/besthouse/lib/', path.join(root, 'skills/besthouse/lib')],
];
