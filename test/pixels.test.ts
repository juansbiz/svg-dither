// Lets three browsers paint the result and measures what they painted.
// The expected shares come from geometry, not from the library.
import assert from 'node:assert/strict';
import { after, before, describe, test } from 'node:test';
import { type Browser, chromium, firefox, type Page, webkit } from 'playwright';
import { dither, type Options } from '../src/index.ts';

const SIDE = 192;
const flat = (fill: string) =>
  `<svg xmlns="http://www.w3.org/2000/svg" width="${SIDE}" height="${SIDE}"><rect width="${SIDE}" height="${SIDE}" fill="${fill}"/></svg>`;
const gray = (level: number) => `rgb(${Array(3).fill(Math.round(level * 255))})`;

const near = (actual: number, expected: number, tolerance = 0.02) =>
  assert.ok(Math.abs(actual - expected) <= tolerance, `${actual.toFixed(3)} instead of ${expected.toFixed(3)}`);

for (const engine of [chromium, firefox, webkit]) {
  describe(engine.name(), () => {
    let browser: Browser;
    let page: Page;
    before(async () => {
      browser = await engine.launch();
      page = await browser.newPage({ viewport: { width: SIDE, height: SIDE } });
    });
    after(() => browser?.close());

    async function show(svg: string, options: Options, css = '') {
      const source = Buffer.from(dither(svg, options)).toString('base64');
      await page.setContent(`<body style="margin:0;background:#000"><img style="display:block;${css}" src="data:image/svg+xml;base64,${source}">`);
      await page.evaluate(() => document.images[0].decode());
    }

    /** The average red, green and blue of the result on black, each 0 to 1. */
    async function paint(svg: string, options: Options, css?: string) {
      await show(svg, options, css);
      const png = (await page.screenshot()).toString('base64');
      return page.evaluate(async (source) => {
        const image = new Image();
        image.src = `data:image/png;base64,${source}`;
        await image.decode();
        const canvas = Object.assign(document.createElement('canvas'), { width: image.width, height: image.height });
        const context = canvas.getContext('2d')!;
        context.drawImage(image, 0, 0);
        const { data } = context.getImageData(0, 0, image.width, image.height);
        const sum = [0, 0, 0];
        for (let i = 0; i < data.length; i++) if (i % 4 < 3) sum[i % 4] += data[i];
        return sum.map((value) => value / 255 / (data.length / 4));
      }, png);
    }

    test('black stays empty, white is filled to the border', async () => {
      for (const pattern of ['dot', 'bayer'] as const) {
        near((await paint(flat('#000'), { colors: ['#fff'], pattern }))[0], 0, 0.002);
        near((await paint(flat('#fff'), { colors: ['#fff'], pattern }))[0], 1, 0.002);
      }
    });

    test('no dots light up at the edge when the size is no whole number of pixels', async () => {
      // Clear in the middle and black around it, like a cut out photo.
      const photo = flat('none').replace('/></svg>', '/><circle cx="96" cy="96" r="60" fill="#000" style="mix-blend-mode:multiply"/></svg>');
      for (const width of [120.6, 133.3, 151.5, 177.7])
        for (const place of ['', 'margin-left:.4px', 'margin-left:-20px'])
          near((await paint(photo, { colors: ['#fff'], size: 6 }, `width:${width}px;height:auto;${place}`))[0], 0, 0.00002);
    });

    test('bayer turns on as many squares of 16 as the picture is bright', async () => {
      for (let squares = 1; squares < 16; squares++)
        near((await paint(flat(gray(squares / 16)), { colors: ['#fff'], pattern: 'bayer', size: 4 }))[0], squares / 16, 0.005);
    });

    // Sharp edges here, so that the area is the one from the textbook.
    test('a dot reaches half way to the corner in half the light', async () => {
      // Its radius is half of size * sqrt(1/2), so it covers pi / 8 of its cell.
      near((await paint(flat(gray(0.5)), { colors: ['#fff'], size: 12, soft: 0.2 }))[0], Math.PI / 8);
    });

    test('colors share the light between them', async () => {
      // At three quarters of the light, red has filled its half and green is half way through its own.
      const [red, green] = await paint(flat(gray(0.75)), { colors: ['#f00', '#0f0'], size: 12, soft: 0.2 });
      near(green, Math.PI / 8);
      near(red, 1 - Math.PI / 8);
    });

    test('invert draws the dark parts and leaves empty ones empty', async () => {
      near((await paint(flat('#000'), { colors: ['#fff'], invert: true }))[0], 1, 0.002);
      near((await paint(flat('#fff'), { colors: ['#fff'], invert: true }))[0], 0, 0.002);
      near((await paint(flat('none'), { colors: ['#fff'], invert: true }))[0], 0, 0.002);
    });

    test('styles inside the picture leave the dots alone', async () => {
      const style = '<style>rect,circle{fill:#fff;stroke:#fff;opacity:.5}stop{stop-color:#fff}</style>';
      const styled = flat('#000').replace('<rect', `${style}<rect style="fill:#808080;stroke:none;opacity:1"`);
      for (const pattern of ['dot', 'bayer'] as const) {
        const options: Options = { colors: ['#fff'], pattern, size: 12, soft: 0.2 };
        near((await paint(styled, options))[0], pattern === 'dot' ? Math.PI / 8 : 0.5);
      }
    });

    test('a background fills what the dots leave free, also when the picture starts elsewhere', async () => {
      const moved = `<svg xmlns="http://www.w3.org/2000/svg" width="${SIDE}" height="${SIDE}" viewBox="-96 40 ${SIDE} ${SIDE}"><rect x="-96" y="40" width="${SIDE}" height="${SIDE}" fill="${gray(0.5)}"/></svg>`;
      const [red, green] = await paint(moved, { colors: ['#f00'], background: '#0f0', pattern: 'bayer', size: 4 });
      near(red, 0.5, 0.005);
      near(green, 0.5, 0.005);
    });

    test('what moves keeps moving inside an <img>', async () => {
      const moving = flat('#fff').replace('/></svg>', `><animate attributeName="x" values="0;${SIDE}" dur="2s" repeatCount="indefinite"/></rect></svg>`);
      await show(moving, { colors: ['#fff'] });
      const first = await page.screenshot();
      await page.waitForTimeout(500);
      assert.notDeepEqual(await page.screenshot(), first);
    });
  });
}
