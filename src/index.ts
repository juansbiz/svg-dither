import { readSvg } from './read.ts';

export interface Options {
  /** Hex colors, from the faintest tone to the strongest. */
  colors?: string[];
  /**
   * How far apart the dots are, in the units of the picture. With `bayer`, the size of one square.
   * Left out, 100 of them fit along the longer side.
   */
  size?: number;
  /** Round dots that grow with the light, or the square 4x4 pattern of old screens. */
  pattern?: 'dot' | 'bayer';
  /** Draw where the picture is dark instead of where it is bright. For light backgrounds. */
  invert?: boolean;
  /** How wide the edge of a round dot is, in the units of the picture. Left out, a tenth of `size`. */
  soft?: number;
  /** A hex color behind the dots. Left out, the background stays transparent. */
  background?: string;
  /** Start of the ids this adds. Change it when two results stand in one HTML page. */
  id?: string;
}

const round = (n: number) => +n.toFixed(4);

/**
 * Light and pattern both start at 96 of 255 instead of at zero. WebKit rounds dark values so
 * coarsely (8, 12 and 16 all become 13) that the faintest dots would get lost there.
 */
const FLOOR = 96 / 255;
const lift = (value: number) => FLOOR + (1 - FLOOR) * value;
const channel = (value: number) => Math.round(lift(value) * 255);

/** Written as a style, because a `rect { fill: red }` inside the picture would win over an attribute. */
const paint = (fill: string) => `style="fill:${fill};stroke:none;opacity:1"`;

/** The order in which the squares of a 4x4 cell turn on (Bayer, 1973). */
const BAYER = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5];

/** A tile whose green says how much light each spot needs before it turns on. */
function tile(pattern: 'dot' | 'bayer', size: number, id: string) {
  const open = (side: number) => `<pattern id="${id}-tile" width="${side}" height="${side}" patternUnits="userSpaceOnUse">`;
  if (pattern === 'bayer') {
    const squares = BAYER.map(
      (order, i) =>
        `<rect x="${round((i % 4) * size)}" y="${round(Math.floor(i / 4) * size)}" width="${size}" height="${size}"` +
        ` ${paint(`rgb(0,${channel((order + 0.5) / 16)},0)`)}/>`
    );
    return `${open(size * 4)}<g shape-rendering="crispEdges">${squares.join('')}</g></pattern>`;
  }
  const middle = round(size / 2);
  return (
    `<radialGradient id="${id}-dot"><stop style="stop-color:rgb(0,${channel(0)},0)"/><stop offset="1" style="stop-color:#0f0"/></radialGradient>` +
    `${open(size)}<rect width="${size}" height="${size}" ${paint('#0f0')}/>` +
    `<circle cx="${middle}" cy="${middle}" r="${round(size * Math.SQRT1_2)}" ${paint(`url(#${id}-dot)`)}/></pattern>`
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
  const { colors = ['#f2ff00'], pattern = 'dot', invert = false, background, id = 'dither' } = options;
  if (colors.length === 0) throw new Error('"colors" needs at least one color');
  if (pattern !== 'dot' && pattern !== 'bayer') throw new Error(`"pattern" is "dot" or "bayer", not "${pattern}"`);
  if (!/^[a-z][\w-]*$/i.test(id)) throw new Error(`"id" has to start with a letter, then letters, digits, - and _, not "${id}"`);
  if (background) rgb(background);

  const { x, y, width, height, picture, attributes } = readSvg(svg);
  if (new RegExp(`\\sid\\s*=\\s*["']${id}(-light|-tile|-dot)?["']`).test(picture))
    throw new Error(`The picture already has the id "${id}". Choose another one with the option "id"`);
  const { size = Math.max(width, height) / 100 } = options;
  const { soft = size / 10 } = options;
  positive('size', size);
  positive('soft', soft);

  // Everything reaches past the picture. Safari on the iPhone paints the last pixels of a filter
  // wrong, and with a border of one dot a line of dots lit up where the picture was empty.
  const border = size + Math.max(width, height) / 20;
  const area = `x="${round(x - border)}" y="${round(y - border)}" width="${round(width + 2 * border)}" height="${round(height + 2 * border)}"`;
  const filter = (name: string, body: string) =>
    `<filter id="${id}${name}" filterUnits="userSpaceOnUse" ${area} color-interpolation-filters="sRGB">${body}</filter>`;

  // 1. The picture becomes light: brightness goes into red, green stays free for the pattern.
  const sign = (invert ? -1 : 1) * (1 - FLOOR);
  const [r, g, b] = [0.2126, 0.7152, 0.0722].map((weight) => round(sign * weight));
  const toLight = `<feColorMatrix values="${r} ${g} ${b} 0 ${round(lift(invert ? 1 : 0))} 0 0 0 0 0 0 0 0 0 0 0 0 0 1 0"/>`;

  // 2. One comparison per color: opaque where the light is above what the pattern asks for.
  //    alpha = gain * light - step * (pattern + i), so black stays empty and white is filled.
  //    `gain` makes the edge of a dot as steep as `soft` asks for.
  const n = colors.length;
  const gain = pattern === 'dot' ? 1 + (n * size * Math.SQRT1_2) / soft : 1 + 64 * n;
  const step = (gain - 1) / n;
  const compare = colors.map((color, i) => {
    const [red, green, blue] = rgb(color);
    const start = (-FLOOR * (gain - step)) / (1 - FLOOR) - step * i;
    const alpha = `${round(gain / (1 - FLOOR))} ${round(-step / (1 - FLOOR))} 0 0 ${round(start)}`;
    return `<feColorMatrix in="SourceGraphic" result="t${i}" values="0 0 0 0 ${red} 0 0 0 0 ${green} 0 0 0 0 ${blue} ${alpha}"/>`;
  });
  const stack = colors.map((_, i) => `<feMergeNode in="t${i}"/>`).join('');

  return [
    `<svg xmlns="http://www.w3.org/2000/svg" ${attributes}viewBox="${x} ${y} ${width} ${height}">`,
    `<defs>${tile(pattern, size, id)}${filter('-light', toLight)}${filter('', `${compare.join('')}<feMerge>${stack}</feMerge>`)}</defs>`,
    background ? `<rect ${area} ${paint(background)}/>` : '',
    `<g filter="url(#${id})"><rect ${area} ${paint(`rgb(${channel(0)},0,0)`)}/><g filter="url(#${id}-light)">${picture}</g>`,
    `<g style="mix-blend-mode:screen"><rect ${area} ${paint(`url(#${id}-tile)`)}/></g></g></svg>\n`
  ].join('');
}
