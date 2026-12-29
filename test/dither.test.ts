import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { dither } from '../src/index.ts';

const square = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24"><rect width="24" height="24"/></svg>';

test('keeps the picture as it was, animations and all', () => {
  const orb = readFileSync(new URL('../examples/orb.svg', import.meta.url), 'utf8');
  const inside = orb.slice(orb.indexOf('>') + 1, orb.lastIndexOf('</svg>'));
  assert.ok(dither(orb).includes(inside));
});

test('takes over the size of the picture', () => {
  const root = (svg: string) => /^<svg[^>]*>/.exec(dither(svg))?.[0] ?? '';
  assert.match(root(square), /viewBox="0 0 24 24"/);
  assert.doesNotMatch(root(square), /width=/);
  assert.match(root('<svg width="40px" height="20"/>'), /width="40" height="20" viewBox="0 0 40 20"/);
  assert.match(root('<svg width="100%" viewBox="-5,-5 10 10"/>'), /viewBox="-5 -5 10 10"/);
  assert.match(root('<svg width="200" height="50" viewBox="0 0 9 9" preserveAspectRatio="none"/>'), /preserveAspectRatio="none"/);
});

test('reads files the way drawing programs write them', () => {
  const file = `<?xml version="1.0" encoding="UTF-8"?>
<!-- <svg> by a program -->
<!DOCTYPE svg PUBLIC "-//W3C//DTD SVG 1.1//EN" "http://www.w3.org/Graphics/SVG/1.1/DTD/svg11.dtd">
<svg viewBox='0 0 8 8' font-family='"Inter"' fill="red"><path d="M0 0h8v8z"/></svg>
`;
  const result = dither(file);
  assert.match(result, /font-family="&quot;Inter&quot;" fill="red"/);
  assert.doesNotMatch(result, /DOCTYPE|by a program/);
  assert.ok(dither('<!DOCTYPE svg [<!-- nothing -->]><svg viewBox="0 0 8 8"></svg><!-- the end -->'));
});

test('a small icon gets as many dots as a large banner', () => {
  const cell = (svg: string) => Number(/<pattern [^>]*width="([\d.]+)"/.exec(dither(svg))?.[1]);
  assert.equal(cell('<svg viewBox="0 0 24 12"/>'), 0.24);
  assert.equal(cell('<svg viewBox="0 0 900 1200"/>'), 12);
});

test('the ids it adds can be told apart', () => {
  const ids = (svg: string) => [...svg.matchAll(/ id="([^"]+)"/g)].map((match) => match[1]);
  const both = [...ids(dither(square, { id: 'a' })), ...ids(dither(square, { id: 'b' }))];
  assert.equal(new Set(both).size, both.length);
  assert.throws(() => dither(dither(square)), /already has the id "dither"/);
  assert.ok(dither(dither(square), { id: 'twice' }));
});

test('says what is wrong', () => {
  assert.throws(() => dither('<p>hello</p>'), /not an SVG/);
  assert.throws(() => dither('<svg><path/></svg>'), /viewBox/);
  assert.throws(() => dither('<svg viewBox="0 0 9 9"><path/>'), /not complete/);
  assert.throws(() => dither('<svg viewBox="0 0 9 9"/></g></svg><script>alert(1)</script>'), /not complete/);
  assert.throws(() => dither('<svg viewBox="0 0 0 10"/>'), /viewBox/);
  assert.throws(() => dither(square, { colors: ['yellow'] }), /#rrggbb/);
  assert.throws(() => dither(square, { colors: [] }), /at least one/);
  assert.throws(() => dither(square, { size: 0 }), /"size"/);
  assert.throws(() => dither(square, { soft: NaN }), /"soft"/);
  assert.throws(() => dither(square, { id: 'a"b' }), /"id"/);
  assert.throws(() => dither(square, { background: '"/><script>' }), /#rrggbb/);
});

test('the command line gives the same result', () => {
  const cli = (...args: string[]) =>
    spawnSync(process.execPath, [fileURLToPath(new URL('../src/cli.ts', import.meta.url)), ...args], { input: square, encoding: 'utf8' });
  const { stdout } = cli('-', '-c', '#f00, #0f0', '-s', '4', '--invert');
  assert.equal(stdout, dither(square, { colors: ['#f00', '#0f0'], size: 4, invert: true }));
  assert.equal(cli().stdout, '');
  const wrong = cli('-', '-s', 'big');
  assert.equal(wrong.status, 1);
  assert.equal(wrong.stderr, 'svg-dither: "size" has to be a number above 0, not NaN\n');
});
