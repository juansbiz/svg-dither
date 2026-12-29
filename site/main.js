// @ts-check
import { dither } from './dist/index.js';

const $ = (/** @type {string} */ id) => /** @type {HTMLElement} */ (document.getElementById(id));
const load = (/** @type {string} */ name) => fetch(`examples/${name}.svg`).then((answer) => answer.text());

const [liquid, orb] = await Promise.all([load('liquid'), load('orb')]);
/** @type {Record<string, string>} */
const pictures = { liquid, orb };

const light = matchMedia('(prefers-color-scheme: light)');
const palette = () => (light.matches ? ['#f2ff00', '#101010'] : ['#4a4d00', '#f2ff00', '#ffffc4']);

const state = {
  picture: 'liquid',
  size: 6,
  colors: palette(),
  /** @type {'dot' | 'bayer'} */ pattern: 'dot',
  invert: light.matches
};

/** What the size may be, and how far to drag for one step. */
const range = { min: 3, max: 32, step: 1, drag: 9 };

/** Dots are measured in the units of the picture, and an icon has fewer of those than a banner. */
function fit(/** @type {string} */ svg) {
  const [, , width, height] = /** @type {RegExpExecArray} */ (/viewBox="([^"]+)"/.exec(dither(svg)))[1].split(' ').map(Number);
  const usual = Math.max(width, height) / 100;
  range.step = 10 ** Math.floor(Math.log10(usual / 2));
  range.min = 3 * range.step;
  range.max = Math.ceil((usual * 8) / range.step) * range.step;
  return neat(usual);
}
const neat = (/** @type {number} */ value) => Number((Math.round(value / range.step) * range.step).toPrecision(6));

// Drawing

const url = (/** @type {string} */ svg) => `data:image/svg+xml,${encodeURIComponent(svg)}`;
const options = () => ({ size: state.size, colors: state.colors, pattern: state.pattern, invert: state.invert });

/** A new picture starts its film again. This lets it start where the last one was. */
const began = performance.now();
const goOn = (/** @type {string} */ svg) => {
  const now = ((performance.now() - began) / 1000).toFixed(2);
  return svg.replace('linear infinite', `linear -${now}s infinite`).replace('dur="12s"', `begin="-${now}s" dur="12s"`);
};

let turn = 0;
async function draw() {
  const mine = ++turn;
  const image = new Image();
  image.alt = `The picture "${state.picture}", drawn in dots`;
  image.src = url(dither(goOn(pictures[state.picture]), options()));
  await image.decode();
  if (mine !== turn) return; // a newer one is on its way
  $('stage').classList.toggle('whole', state.picture !== 'liquid');
  $('stage').replaceChildren(image);
}

let asked = 0;
function change(/** @type {Partial<typeof state>} */ next) {
  Object.assign(state, next);
  write();
  cancelAnimationFrame(asked);
  asked = requestAnimationFrame(draw);
}

// The code is the control panel

const code = () => `dither(${state.picture}, {
  size: ${state.size},
  colors: [${state.colors.map((color) => `'${color}'`).join(', ')}],
  pattern: '${state.pattern}',
  invert: ${state.invert}
})`;

const make = (/** @type {string} */ tag, /** @type {Record<string, string>} */ attributes, text = '') => {
  const element = document.createElement(tag);
  for (const [name, value] of Object.entries(attributes)) element.setAttribute(name, value);
  element.textContent = text;
  return element;
};

const word = (/** @type {string} */ label, /** @type {() => string} */ read, /** @type {() => void} */ press) => {
  const button = make('button', { class: 'value', type: 'button' });
  button.onclick = press;
  updates.push(() => {
    button.textContent = read();
    button.setAttribute('aria-label', `${label}: ${read()}`);
  });
  return button;
};

const slider = () => {
  const slider = make('span', { class: 'value', role: 'slider', tabindex: '0', 'aria-label': 'size' });
  const set = (/** @type {number} */ value) => {
    const size = neat(Math.min(range.max, Math.max(range.min, value)));
    if (size !== state.size) change({ size });
  };
  let from = 0;
  let start = 0;
  slider.onpointerdown = (event) => {
    slider.setPointerCapture(event.pointerId);
    slider.classList.add('held');
    from = event.clientX;
    start = state.size;
  };
  slider.onpointermove = (event) => {
    if (slider.hasPointerCapture(event.pointerId)) set(start + Math.round((event.clientX - from) / range.drag) * range.step);
  };
  slider.onlostpointercapture = () => slider.classList.remove('held');
  slider.onkeydown = (event) => {
    const move = { ArrowRight: 1, ArrowUp: 1, ArrowLeft: -1, ArrowDown: -1, Home: -Infinity, End: Infinity }[event.key];
    if (move === undefined) return;
    event.preventDefault();
    set(state.size + move * range.step);
  };
  updates.push(() => {
    slider.textContent = `${state.size}`;
    slider.setAttribute('aria-valuenow', `${state.size}`);
    slider.setAttribute('aria-valuemin', `${range.min}`);
    slider.setAttribute('aria-valuemax', `${range.max}`);
  });
  return slider;
};

/** @type {(() => void)[]} */
const updates = [];
const swatches = make('span', {});
const names = () => Object.keys(pictures);
const use = (/** @type {string} */ picture) => change({ picture, size: fit(pictures[picture]) });

$('code').append(
  'dither(', word('Picture', () => state.picture, () => use(names()[(names().indexOf(state.picture) + 1) % names().length])), ', {\n  size: ',
  slider(), ',\n  colors: [', swatches, '],\n  pattern: ',
  word('Pattern', () => `'${state.pattern}'`, () => change({ pattern: state.pattern === 'dot' ? 'bayer' : 'dot' })), ',\n  invert: ',
  word('Invert', () => `${state.invert}`, () => change({ invert: !state.invert })), '\n})'
);

function colors() {
  swatches.replaceChildren(
    ...state.colors.flatMap((color, i) => {
      const label = make('label', { style: `background:${color}` });
      const input = /** @type {HTMLInputElement} */ (make('input', { type: 'color', value: color, 'aria-label': `Color ${i + 1}` }));
      input.oninput = () => {
        label.style.background = input.value;
        change({ colors: state.colors.map((old, j) => (j === i ? input.value : old)) });
      };
      label.append(input);
      return i ? [' ', label] : [label];
    })
  );
}

function write() {
  for (const update of updates) update();
}

// Taking it along, and bringing your own

let quiet = 0;
function say(/** @type {string} */ text) {
  $('note').textContent = text;
  clearTimeout(quiet);
  quiet = window.setTimeout(() => ($('note').textContent = ''), 4000);
}

async function copy(/** @type {string} */ text, /** @type {string} */ done) {
  try {
    await navigator.clipboard.writeText(text);
    say(done);
  } catch {
    say('Your browser did not allow copying.');
  }
}

$('copy-code').onclick = () => copy(`import { dither } from 'svg-dither';\n\nconst dots = ${code()};\n`, 'Copied. The README on GitHub says how to install it.');
$('copy-svg').onclick = () => copy(dither(pictures[state.picture], options()), 'Copied. Save it as an .svg file.');

async function take(/** @type {File | undefined} */ file) {
  if (!file) return;
  try {
    const svg = await file.text();
    dither(svg); // says what is wrong with it
    pictures.yours = svg;
    use('yours');
    $('stage').scrollIntoView({ block: 'nearest', behavior: 'smooth' });
  } catch (error) {
    say(/** @type {Error} */ (error).message + '.');
  }
}

const file = /** @type {HTMLInputElement} */ ($('file'));
$('open').onclick = () => file.click();
file.onchange = () => take(file.files?.[0]);
addEventListener('dragover', (event) => { event.preventDefault(); $('stage').classList.add('over'); });
addEventListener('dragleave', (event) => { if (!event.relatedTarget) $('stage').classList.remove('over'); });
addEventListener('drop', (event) => { event.preventDefault(); $('stage').classList.remove('over'); take(event.dataTransfer?.files[0]); });

light.onchange = () => { change({ colors: palette(), invert: light.matches }); colors(); explain(); };

// How it works, with the ball: light, pattern, dots

function explain() {
  const cell = 24;
  const pane = (/** @type {string} */ id, /** @type {string} */ alt, /** @type {string} */ svg) => $(id).replaceChildren(make('img', { alt, src: url(svg) }));
  pane('light', 'A gray ball with a light that goes around it', orb);
  pane('pattern', 'A grid of cells over the ball, each dark in the middle and bright in its corners', `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 360 360"><radialGradient id="d"><stop/><stop offset="1" stop-color="#fff"/></radialGradient><pattern id="p" width="${cell}" height="${cell}" patternUnits="userSpaceOnUse"><circle cx="${cell / 2}" cy="${cell / 2}" r="${cell * Math.SQRT1_2}" fill="url(#d)"/></pattern><circle cx="180" cy="180" r="160" fill="url(#p)"/></svg>`);
  pane('result', 'The same ball in dots', dither(orb, { size: cell, soft: 1, colors: [light.matches ? '#101010' : '#f2ff00'] }));
}

write();
colors();
explain();
draw();
