#!/usr/bin/env node
import { readFileSync, writeFileSync } from 'node:fs';
import { parseArgs } from 'node:util';
import { dither } from './index.ts';

const HELP = `svg-dither <picture.svg> [options]

  -o, --out <file>       where to write it (default: standard output)
  -c, --colors <list>    hex colors, faintest first (default: "#f2ff00")
  -s, --size <number>    how far apart the dots are (default: 100 along the longer side)
  -p, --pattern <name>   dot or bayer (default: dot)
  -i, --invert           draw the dark parts, for light backgrounds
      --soft <number>    how wide the edge of a dot is (default: a tenth of the size)
      --background <hex> a color behind the dots
      --id <name>        start of every id in the result

Use - as the picture to read from standard input.
`;

try {
  const { values, positionals } = parseArgs({
    allowPositionals: true,
    options: {
      out: { type: 'string', short: 'o' },
      colors: { type: 'string', short: 'c' },
      size: { type: 'string', short: 's' },
      pattern: { type: 'string', short: 'p' },
      invert: { type: 'boolean', short: 'i' },
      soft: { type: 'string' },
      background: { type: 'string' },
      id: { type: 'string' },
      help: { type: 'boolean', short: 'h' }
    }
  });
  if (values.help || positionals.length !== 1) {
    process[values.help ? 'stdout' : 'stderr'].write(HELP);
    process.exit(values.help ? 0 : 1);
  }
  const result = dither(readFileSync(positionals[0] === '-' ? 0 : positionals[0], 'utf8'), {
    colors: values.colors?.split(',').map((color) => color.trim()),
    size: values.size === undefined ? undefined : Number(values.size),
    pattern: values.pattern as 'dot' | 'bayer' | undefined,
    invert: values.invert,
    soft: values.soft === undefined ? undefined : Number(values.soft),
    background: values.background,
    id: values.id
  });
  if (values.out) writeFileSync(values.out, result);
  else process.stdout.write(result);
} catch (error) {
  process.stderr.write(`svg-dither: ${(error as Error).message}\n`);
  process.exit(1);
}
