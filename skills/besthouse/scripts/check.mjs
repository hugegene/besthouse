#!/usr/bin/env node
// Checks a house.json file. Usage: node check.mjs house.json

import { checkHouse } from '../lib/schema/check.js';
import { readHouse } from './common.mjs';

const { errors, warnings } = checkHouse(readHouse(process.argv[2]));
for (const w of warnings) console.log(`warning: ${w}`);
for (const e of errors) console.log(`error: ${e}`);
console.log(errors.length ? `${errors.length} error(s): this house cannot be scored yet.` : 'The house passes all checks.');
process.exit(errors.length ? 1 : 0);
