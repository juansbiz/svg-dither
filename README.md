<picture>
  <source media="(prefers-color-scheme: dark)" srcset="pictures/liquid-dark.svg">
  <img alt="Liquid folds of light, drawn in moving dots" src="pictures/liquid-light.svg" width="100%">
</picture>

# svg-dither

**[Play with it](https://juansbiz.github.io/svg-dither/)**

Turns any SVG into dots. What moves in the picture keeps moving, and the dots follow.

The picture above is a 3 KB SVG in an `<img>`. There is no canvas, no script and no video in it, which is why it also runs in a GitHub README.

## Use it

On the command line, without installing anything:

```sh
npx https://github.com/juansbiz/svg-dither/releases/latest/download/svg-dither.tgz picture.svg -o dots.svg
```

In a project:

```sh
npm install https://github.com/juansbiz/svg-dither/releases/latest/download/svg-dither.tgz
```

```ts
import { dither } from 'svg-dither';

const dots = dither(svg, { colors: ['#4a4d00', '#f2ff00', '#ffffc4'], size: 6 });
```

It takes the SVG as text and returns a new SVG as text, in Node or in the browser. No dependencies.

| Option | Default | |
|---|---|---|
| `colors` | `['#f2ff00']` | Hex colors, from the faintest tone to the strongest |
| `size` | 100 along the longer side | How far apart the dots are, in the units of the picture |
| `pattern` | `'dot'` | `'dot'` for round dots that grow, `'bayer'` for the square pattern of old screens |
| `invert` | `false` | Draw the dark parts instead of the bright ones, for light backgrounds |
| `soft` | a tenth of `size` | How wide the edge of a round dot is |
| `background` | none | A color behind the dots |
| `id` | `'dither'` | Start of the ids this adds. Change it when two results stand in one HTML page |

<p>
  <img alt="A ball in round dots" src="pictures/orb-dot.svg" width="32%">
  <img alt="The same ball in the Bayer pattern" src="pictures/orb-bayer.svg" width="32%">
  <img alt="The same ball in three shades of yellow" src="pictures/orb-tones.svg" width="32%">
</p>

One [ball](examples/orb.svg) with a light that goes around it: `dot`, `bayer`, and `dot` with three colors.

## How it works

Dithering asks one question for every pixel: is the picture brighter here than the pattern? Usually a script or a shader answers it. An SVG filter can do it too, because `feColorMatrix` adds and subtracts color channels.

1. **The light.** A first color matrix writes the brightness of the picture into the red channel.
2. **The pattern.** A small tile is repeated over it with `mix-blend-mode: screen`. It only has green, so both survive in one image. Its green says how much light a spot needs. In a round dot that is nothing in the middle and everything in the corners, so the dot grows with the light.
3. **The question.** One more matrix per color computes `alpha = gain × light − step × (pattern + i)`. Where that is above zero, the pixel turns on. The colors share the light: `i` counts them, so each one starts where the one before it is full. `gain` decides how sharp the edge of a dot is.

The browser answers it again for every frame, so an animated picture needs nothing extra. All of it is in [`src/index.ts`](src/index.ts).

## Good to know

- WebKit rounds dark values so coarsely that the faintest dots got lost. The tests caught that. Light and pattern now start at 96 of 255 instead of at zero.
- Safari paints SVG filters at one pixel per point, so dots look a little coarser on an iPhone than in Chrome.
- Large animated pictures cost work, because the browser filters every frame. For a banner that is fine. For a full screen, try it on a phone first.
- The ids and styles inside your picture stay as they are. In an `<img>` that never matters. If you put two pictures inline into one page, they must not share ids, dithered or not.
- It doesn't clean anything. Treat an SVG from a stranger like HTML from a stranger, or show it in an `<img>`, where scripts never run.
- Give your picture a `prefers-reduced-motion` rule. It keeps working in the result.
- Text in an `<img>` can't load web fonts. Turn it into paths first.

## Tests

`npm test` lets Chromium, Firefox and WebKit paint the results and measures how much of the area is covered. In half the light, a round dot has to cover π/8 of its cell.

## License

[MIT](LICENSE)
