import { readSvg } from './read.ts';

export interface Options {
  /** Hex colors, from the faintest tone to the strongest. */
  colors?: string[];
  /** How far apart the dots are, in the units of the picture. With `bayer`, the size of one square. */
  size?: number;
  /** Round dots that grow with the light, or the square 4x4 pattern of old screens. */
  pattern?: 'dot' | 'bayer';
  /** Draw where the picture is dark instead of where it is bright. For light backgrounds. */
  invert?: boolean;
  /** How wide the edge of a dot is, in the units of the picture. */
  soft?: number;
  /** A hex color behind the dots. Left out, the background stays transparent. */
  background?: string;
  /** Start of every id in the result. Change it when two results stand in one HTML page. */
  id?: string;
}

const round = (n: number) => +n.toFixed(3);

/** The order in which the squares of a 4x4 cell turn on (Bayer, 1973). */
const BAYER = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5];

/** A tile whose green says how much light each spot needs before it turns on. */
function tile(pattern: 'dot' | 'bayer', size: number, id: string) {
  const open = (side: number) => `<pattern id="${id}-tile" width="${side}" height="${side}" patternUnits="userSpaceOnUse">`;
  if (pattern === 'bayer') {
    const squares = BAYER.map((order, i) => {
      const green = Math.round(((order + 0.5) / 16) * 255);
      return `<rect x="${round((i % 4) * size)}" y="${round(Math.floor(i / 4) * size)}" width="${size}" height="${size}" fill="rgb(0,${green},0)"/>`;
    });
    return `${open(size * 4)}<g shape-rendering="crispEdges">${squares.join('')}</g></pattern>`;
  }
  const middle = round(size / 2);
  return (
    `<radialGradient id="${id}-dot"><stop/><stop offset="1" stop-color="#0f0"/></radialGradient>` +
    `${open(size)}<rect width="${size}" height="${size}" fill="#0f0"/>` +
    `<circle cx="${middle}" cy="${middle}" r="${round(size * Math.SQRT1_2)}" fill="url(#${id}-dot)"/></pattern>`
  );
}

function rgb(hex: string) {
  const digits = /^#([\da-f]{3}|[\da-f]{6})$/i.exec(hex)?.[1];
  if (!digits) throw new Error(`Colors are written as #rgb or #rrggbb, not "${hex}"`);
  const full = digits.length === 3 ? digits.replace(/./g, '$&$&') : digits;
  return [0, 2, 4].map((i) => round(parseInt(full.slice(i, i + 2), 16) / 255));
}

const positive = (name: string, value: number) => {
  if (!(value > 0 && Number.isFinite(value))) throw new Error(`"${name}" has to be a number above 0, not ${value}`);
};

/**
 * Turns an SVG into dots and returns it as a new SVG.
 *
 * Nothing is rasterized. The picture stays inside, untouched, and the browser compares it with a
 * pattern while it paints. So whatever moves in the picture still moves, and the dots follow.
 */
export function dither(svg: string, options: Options = {}): string {
  const { colors = ['#f2ff00'], size = 6, pattern = 'dot', invert = false, soft = 0.8, background, id = 'dither' } = options;
  positive('size', size);
  positive('soft', soft);
  if (colors.length === 0) throw new Error('"colors" needs at least one color');
  if (pattern !== 'dot' && pattern !== 'bayer') throw new Error(`"pattern" is "dot" or "bayer", not "${pattern}"`);
  if (!/^[a-z][\w-]*$/i.test(id)) throw new Error(`"id" has to start with a letter, then letters, digits, - and _, not "${id}"`);
  if (background) rgb(background);

  const { x, y, width, height, picture, attributes } = readSvg(svg);
  // Everything reaches one dot past the picture. Safari leaves a hairline at the border otherwise.
  const area = `x="${round(x - size)}" y="${round(y - size)}" width="${round(width + 2 * size)}" height="${round(height + 2 * size)}"`;
  const filter = (name: string, body: string) =>
    `<filter id="${id}${name}" filterUnits="userSpaceOnUse" ${area} color-interpolation-filters="sRGB">${body}</filter>`;

  // 1. The picture becomes light: brightness goes into red, green stays free for the pattern.
  const [r, g, b, more] = invert ? [-0.2126, -0.7152, -0.0722, 1] : [0.2126, 0.7152, 0.0722, 0];
  const toLight = `<feColorMatrix values="${r} ${g} ${b} 0 ${more} 0 0 0 0 0 0 0 0 0 0 0 0 0 1 0"/>`;

  // 2. One comparison per color: opaque where the light is above what the pattern asks for.
  //    `gain` makes that step as steep as the edge of a dot should be.
  const n = colors.length;
  const gain = pattern === 'dot' ? 1 + (n * size * Math.SQRT1_2) / soft : 1 + 32 * n;
  const step = (gain - 1) / n;
  const compare = colors.map((color, i) => {
    const [red, green, blue] = rgb(color);
    const alpha = `${round(gain)} ${round(-step)} 0 0 ${round(-step * i)}`;
    return `<feColorMatrix in="SourceGraphic" result="t${i}" values="0 0 0 0 ${red} 0 0 0 0 ${green} 0 0 0 0 ${blue} ${alpha}"/>`;
  });
  const stack = colors.map((_, i) => `<feMergeNode in="t${i}"/>`).join('');

  return [
    `<svg xmlns="http://www.w3.org/2000/svg" ${attributes}viewBox="${x} ${y} ${width} ${height}">`,
    `<defs>${tile(pattern, size, id)}${filter('-light', toLight)}${filter('', `${compare.join('')}<feMerge>${stack}</feMerge>`)}</defs>`,
    background ? `<rect ${area} fill="${background}"/>` : '',
    `<g filter="url(#${id})"><rect ${area}/><g filter="url(#${id}-light)">${picture}</g>`,
    `<rect ${area} fill="url(#${id}-tile)" style="mix-blend-mode:screen"/></g></svg>\n`
  ].join('');
}
