// Draws the pictures of the README. Run it with: npm run pictures
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dither, type Options } from '../src/index.ts';

const at = (path: string) => new URL(path, import.meta.url);
const draw = (name: string, picture: string, options: Options) =>
  writeFileSync(at(`../pictures/${name}.svg`), dither(picture, options));

const liquid = readFileSync(at('liquid.svg'), 'utf8');
const orb = readFileSync(at('orb.svg'), 'utf8');
mkdirSync(at('../pictures'), { recursive: true });

draw('liquid-dark', liquid, { colors: ['#4a4d00', '#f2ff00', '#ffffc4'] });
draw('liquid-light', liquid, { colors: ['#f2ff00', '#101010'], invert: true });
draw('orb-dot', orb, { colors: ['#8a8f98'], size: 8 });
draw('orb-bayer', orb, { colors: ['#8a8f98'], size: 5, pattern: 'bayer' });
draw('orb-tones', orb, { colors: ['#4a4d00', '#c2cc00', '#f2ff00'], size: 8 });
