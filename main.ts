// Girder Grove （桁架工坊） — entry program for the make.fun physics sandbox
// bounty. It hands the game in: copies game/ and screenshots/ from beside
// this file into the output directory and writes /output/dossier.json with
// the vendored make.fun library.
//
// Run it outside the grader with MAKEFUN_OUTPUT_DIR standing in for /output:
//   MAKEFUN_OUTPUT_DIR=out node main.ts
//
// The grader's container has a read-only root, so this program never removes
// the output directory itself: it only clears what is inside it, then
// recreates game/ and screenshots/ underneath.

import { cpSync, existsSync, lstatSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildDossier, DossierError, type DossierCaps } from './vendor/makefun-game.ts';

const here = fileURLToPath(new URL('.', import.meta.url));
const out = process.env.MAKEFUN_OUTPUT_DIR ?? '/output';

// The scorer's own caps: the text cap shapes the dossier bytes; the rest
// refuse an entry the scorer would refuse (more than 4 screenshots or one
// over 256 KiB; more than 993 files in game/ or 48 MiB of game files in all,
// or a path under game/ over 1000 bytes).
const caps: DossierCaps = {
  text_max_bytes: 163840,
  screenshots: { max: 4, max_bytes: 262144 },
  game_max_files: 993,
  game_max_bytes: 50331648,
  game_path_max_bytes: 1000,
};

// Remove everything inside `dir` without removing `dir` itself. The grader
// runs with a read-only parent, so deleting the directory would fail.
function clearContents(dir: string): void {
  for (const entry of readdirSync(dir)) {
    rmSync(join(dir, entry), { recursive: true, force: true });
  }
}

function main(): void {
  stageEntry(out);
  try {
    writeFileSync(join(out, 'dossier.json'), buildDossier(out, caps));
  } catch (err) {
    if (!(err instanceof DossierError)) throw err;
    console.error(refusalReport(out, caps, err));
    process.exitCode = 1;
  }
}

// Stage the entry into the output directory: a clean game/ and screenshots/
// beside it. screenshots/ may still be empty before the maker has taken the
// game's screenshots; buildDossier will refuse that, and the refusal report
// below names it, so the run fails loudly instead of handing in a coverless
// entry.
function stageEntry(outDir: string): void {
  mkdirSync(outDir, { recursive: true });
  clearContents(outDir);
  cpSync(join(here, 'game'), join(outDir, 'game'), { recursive: true });
  mkdirSync(join(outDir, 'screenshots'), { recursive: true });
  if (existsSync(join(here, 'screenshots'))) {
    cpSync(join(here, 'screenshots'), join(outDir, 'screenshots'), { recursive: true });
  }
}

// Every refusal buildDossier would make of the output directory, one line
// each, so a failed local run says plainly what to fix. buildDossier itself
// stops at the first refusal; this walks the same trees and lists them all.
function refusalReport(dir: string, caps: DossierCaps, err: Error): string {
  const found: string[] = [];
  const n = (v: number): string => v.toLocaleString('en-US');
  const gameDir = join(dir, 'game');
  let gameEntries = 0;
  let gameBytes = 0;
  let indexBytes = -1;
  const walk = (d: string, rel: string): void => {
    let entries;
    try {
      entries = readdirSync(d, { withFileTypes: true });
    } catch {
      found.push(`dossier: game/${rel} cannot be read`);
      return;
    }
    for (const e of entries) {
      const path = rel === '' ? e.name : `${rel}/${e.name}`;
      gameEntries += 1;
      if (Buffer.byteLength(path) > (caps.game_path_max_bytes ?? 1000)) {
        found.push(`dossier cap: game/${path} is a path of ${n(Buffer.byteLength(path))} bytes (max ${n(caps.game_path_max_bytes ?? 1000)})`);
      }
      const full = join(d, e.name);
      if (e.isDirectory()) {
        if (path === 'index.html') found.push('dossier: game/index.html is a directory, not the page');
        walk(full, path);
      } else if (e.isFile()) {
        const size = lstatSync(full).size;
        gameBytes += size;
        if (path === 'index.html') indexBytes = size;
      } else {
        found.push(`dossier: game/${path} is a symbolic link or special file (game/ holds plain files and directories only)`);
      }
    }
  };
  if (!existsSync(gameDir)) {
    found.push('dossier: game/ is missing (it is a directory of static files, its index.html at its root)');
  } else {
    walk(gameDir, '');
  }
  if (gameEntries > (caps.game_max_files ?? 993)) {
    found.push(`dossier cap: game/ has ${n(gameEntries)} files and directories (max ${n(caps.game_max_files ?? 993)})`);
  }
  if (gameBytes > (caps.game_max_bytes ?? 50331648)) {
    found.push(`dossier cap: game/'s files come to ${n(gameBytes)} bytes (max ${n(caps.game_max_bytes ?? 50331648)})`);
  }
  if (indexBytes < 0) {
    found.push('dossier: game/index.html is missing (the page a browser opens, at game/\'s root)');
  } else if (indexBytes > 1024 * 1024) {
    found.push(`dossier cap: game/index.html is ${n(indexBytes)} bytes (max 1,048,576)`);
  }
  const shotsDir = join(dir, 'screenshots');
  const maxShots = caps.screenshots?.max ?? 4;
  const maxShotBytes = caps.screenshots?.max_bytes ?? 262144;
  if (!existsSync(shotsDir)) {
    found.push('dossier: screenshots/ is missing (it holds your PNG or JPEG screenshots, the first by name the cover)');
  } else {
    const shots = readdirSync(shotsDir, { withFileTypes: true })
      .filter((e) => e.isFile() && !e.name.startsWith('.'))
      .map((e) => e.name)
      .sort();
    if (shots.length === 0) found.push('dossier: screenshots/ holds no image (the first by name is the cover)');
    if (shots.length > maxShots) {
      found.push(`dossier cap: screenshots/ has ${n(shots.length)} files (max ${n(maxShots)}): ${shots.join(', ')}`);
    }
    const png = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
    for (const name of shots) {
      if (!/^[A-Za-z0-9_][A-Za-z0-9._-]{0,127}$/.test(name)) {
        found.push(`dossier: screenshots/${name}: a name is letters, digits and . _ -, 1 to 128 characters, not starting with . or -`);
      }
      const bytes = readFileSync(join(shotsDir, name));
      if (bytes.length > maxShotBytes) {
        found.push(`dossier cap: screenshots/${name} is ${n(bytes.length)} bytes (max ${n(maxShotBytes)})`);
      }
      const head = bytes.subarray(0, 8);
      if (!head.equals(png) && !(head[0] === 0xff && head[1] === 0xd8 && head[2] === 0xff)) {
        found.push(`dossier: screenshots/${name} is neither a PNG nor a JPEG (screenshots/ holds only the images)`);
      }
    }
  }
  if (found.length === 0) return `main.ts: no dossier.json written: ${err.message}`;
  return [
    `main.ts: no dossier.json written: buildDossier refuses this entry (${found.length === 1 ? '1 reason' : `${found.length} reasons`}):`,
    ...found.map((line) => `  ${line}`),
    `(buildDossier stopped at the first it met: ${err.message})`,
  ].join('\n');
}

main();
