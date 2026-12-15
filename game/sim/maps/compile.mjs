// Fills the generated part of the place files in this folder (or of the files named), checks them and says what it
// found. Run it after a place's points or the builder's rules changed:
//   node game/sim/maps/compile.mjs [file ...]
// examples.test.mjs fails when a committed place is not what this script writes.
import { readFileSync, writeFileSync, readdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { join } from 'node:path';
import { strip, text, validate } from './place.mjs';
import { check, compile, figures, sample } from './geometry.mjs';

export const FOLDER = fileURLToPath(new URL('../../data/places/', import.meta.url));
/** The place files of this folder. */
export const files = () => readdirSync(FOLDER).filter((f) => f.endsWith('.json')).sort();
export const read = (name) => JSON.parse(readFileSync(join(FOLDER, name), 'utf8'));

/** A place file's text as the builder writes it: the source part of `place` with a fresh generated part. */
export const written = (place) => text(compile(strip(place)));

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  const named = process.argv.slice(2);
  for (const file of named.length ? named : files().map((f) => join(FOLDER, f))) {
    const place = strip(JSON.parse(readFileSync(file, 'utf8'))),
      wrong = validate(place);
    if (wrong.length) {
      console.log(`${file}: not a place\n  ` + wrong.join('\n  '));
      process.exitCode = 1;
      continue;
    }
    const line = sample(place.points, place.closed),
      f = figures(line),
      issues = check(place, line);
    writeFileSync(file, written(place));
    console.log(`${file}: ${f.length.toFixed(1)} m, ${f.corners} corners, tightest ${f.tightest.radius.toFixed(1)} m at ${Math.round(f.tightest.s)} m, heights ${f.low.toFixed(1)} to ${f.high.toFixed(1)} m, steepest ${Math.round(f.steep * 100)} %`);
    console.log('  points at ' + line.knots.map((s) => Math.round(s)).join(' '));
    for (const i of issues) console.log(`  ${i.level}: ${i.text}` + (i.from != null ? ` (${Math.round(i.from)} to ${Math.round(i.to)} m)` : ''));
    if (issues.some((i) => i.level === 'error')) process.exitCode = 1;
  }
}
