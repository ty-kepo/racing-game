// Ember Peak GP hand-in program (Node 22, standard library only).
//
// The entry is the static game in game/ plus its screenshots. This program
// copies both into the output directory and writes dossier.json with the
// vendored make.fun library, which is the summary the judge reads. Run it
// locally the same way the grader does:
//
//   mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts
//
// To play the game itself, serve game/ instead: node serve.ts

import { cpSync, existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { lstatSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildDossier, DossierError, type DossierCaps } from './vendor/makefun-game.ts';

const repoRoot = fileURLToPath(new URL('.', import.meta.url));
const outputDir = process.env.MAKEFUN_OUTPUT_DIR ?? '/output';

// The scorer's caps: the dossier text budget shapes the bytes, the rest
// refuse an entry the scorer would refuse anyway (too many screenshots,
// an oversized game tree, an over-long path).
const caps: DossierCaps = {
  text_max_bytes: 163840,
  screenshots: { max: 4, max_bytes: 262144 },
  game_max_files: 993,
  game_max_bytes: 50331648,
  game_path_max_bytes: 1000,
};

function copyEntry(): void {
  mkdirSync(outputDir, { recursive: true });
  cpSync(join(repoRoot, 'game'), join(outputDir, 'game'), { recursive: true });
  mkdirSync(join(outputDir, 'screenshots'), { recursive: true });
  const shots = join(repoRoot, 'screenshots');
  if (existsSync(shots)) cpSync(shots, join(outputDir, 'screenshots'), { recursive: true });
}

/**
 * When buildDossier refuses, it stops at the first problem. This walk
 * lists every cap the entry is over, so a local run shows the whole
 * repair list at once instead of one fix per attempt.
 */
function describeRefusals(err: Error): string {
  const lines: string[] = [`main.ts: no dossier.json written: ${err.message}`];
  try {
    const gameDir = join(outputDir, 'game');
    let entries = 0;
    let bytes = 0;
    const stack = [gameDir];
    while (stack.length > 0) {
      const dir = stack.pop() as string;
      for (const entry of readdirSync(dir, { withFileTypes: true })) {
        entries += 1;
        const path = join(dir, entry.name);
        if (entry.isDirectory()) stack.push(path);
        else if (entry.isFile()) bytes += lstatSync(path).size;
        else lines.push(`  game/${entry.name} is a link or special file; game/ holds plain files only`);
      }
    }
    if (entries > (caps.game_max_files ?? Infinity)) {
      lines.push(`  game/ has ${entries} files and directories (max ${caps.game_max_files})`);
    }
    if (bytes > (caps.game_max_bytes ?? Infinity)) {
      lines.push(`  game/ files come to ${bytes} bytes (max ${caps.game_max_bytes})`);
    }
    const shotsDir = join(outputDir, 'screenshots');
    if (existsSync(shotsDir)) {
      const shots = readdirSync(shotsDir).filter((name) => !name.startsWith('.')).sort();
      if (shots.length > 4) lines.push(`  screenshots/ has ${shots.length} files (max 4): ${shots.join(', ')}`);
      for (const name of shots) {
        const size = lstatSync(join(shotsDir, name)).size;
        if (size > 262144) lines.push(`  screenshots/${name} is ${size} bytes (max 262144)`);
      }
    }
  } catch {
    // The walk itself failed; buildDossier's own message above still stands.
  }
  return lines.join('\n');
}

copyEntry();
try {
  writeFileSync(join(outputDir, 'dossier.json'), buildDossier(outputDir, caps));
} catch (err) {
  if (!(err instanceof DossierError)) throw err;
  console.error(describeRefusals(err));
  process.exitCode = 1;
}
