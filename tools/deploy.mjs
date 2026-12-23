// UMA Blob hat genau eine spielbare Adresse. Nur die Brücke führt beide Arbeitsstände zusammen.
import { execFileSync } from 'node:child_process';
import { homedir } from 'node:os';
import { join } from 'node:path';

const repo = join(homedir(), 'Documents/React Projects/notetree-tanstack');
const publish = join(repo, 'scripts/spiel-bruecke/dev-seite/veroeffentlichen.mjs');
execFileSync(process.execPath, [publish, 'alienblob', '--hochladen'], { cwd: repo, stdio: 'inherit' });
