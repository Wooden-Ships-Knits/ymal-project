/*
 * Inspired By Your Views - the rules that decide what the row shows.
 *
 * Pure functions only, no browser. The storefront script also fetches and
 * renders, but these are the decisions that can quietly show the wrong thing:
 * which views count, which products are excluded, what order they appear in,
 * and which view each card is credited to.
 *
 * Run:  node --test frontend/storefront/tests/ymal-inspired.test.js
 *
 * Name the file, not the folder: Node 24 treats the argument as a file
 * pattern and does not expand a bare folder path.
 *
 * No dependencies - node:test and node:assert ship with Node.
 */
const test = require('node:test');
const assert = require('node:assert/strict');

const ibyv = require('../assets/ymal-inspired.js');

const letters = (s) => s.split('');

const DAY = 24 * 60 * 60 * 1000;
const NOW = Date.UTC(2026, 11, 14);
const view = (handle, daysAgo) => ({ handle, ts: NOW - daysAgo * DAY });

test.describe('recentSources', () => {
  const pick = (viewed, options) =>
    ibyv.recentSources(viewed, { current: '', now: NOW, maxAgeDays: 30, limit: 5, ...options });

  test.it('ignores views older than the window', () => {
    // The complaint this rule answers: a product opened months ago was still
    // feeding the row.
    assert.deepEqual(pick([view('a', 0), view('b', 29), view('c', 31), view('d', 120)]), ['a', 'b']);
  });

  test.it('keeps a view exactly on the edge of the window', () => {
    assert.deepEqual(pick([view('a', 30)]), ['a']);
  });

  test.it('is empty when every view is old', () => {
    assert.deepEqual(pick([view('a', 45), view('b', 90)]), []);
  });

  test.it('skips the product on this page without using up a place', () => {
    const viewed = letters('abcdef').map((h, i) => view(h, i));
    assert.deepEqual(pick(viewed, { current: 'a' }), letters('bcdef'));
  });

  test.it('takes at most `limit`, newest first', () => {
    const viewed = letters('abcdefg').map((h, i) => view(h, i));
    assert.deepEqual(pick(viewed), letters('abcde'));
  });

  test.it('ignores damaged entries and entries with no time', () => {
    const viewed = [null, {}, { handle: 'a' }, { handle: 'b', ts: 'x' }, { handle: 'c', ts: NaN }, view('d', 1)];
    assert.deepEqual(pick(viewed), ['d']);
    assert.deepEqual(pick(undefined), []);
  });
});

test.describe('plan', () => {
  const plan = (sources, options) =>
    ibyv.plan({ sources, perSource: 4, excluded: new Set(), ...options });
  const handles = (planned) => planned.map((p) => p.handle);

  test.it('takes turns between views, latest view first', () => {
    const planned = plan([letters('abc'), letters('xyz')]);
    assert.deepEqual(handles(planned), letters('axbycz'));
    assert.deepEqual(planned.map((p) => p.source), [0, 1, 0, 1, 0, 1]);
  });

  test.it('puts a product several views recommend first', () => {
    const planned = plan([letters('abm'), letters('xym')]);
    assert.deepEqual(handles(planned), letters('maxby'));
  });

  test.it('credits a shared product to the most recent view', () => {
    const planned = plan([letters('am'), letters('mx')]);
    assert.deepEqual(planned[0], { handle: 'm', source: 0 });
  });

  test.it('takes at most perSource from each view', () => {
    assert.deepEqual(handles(plan([letters('abcdef')])), letters('abcd'));
  });

  test.it('drops excluded products, and the next pick moves up', () => {
    // 'a' is already viewed. 'b' becomes the latest view's best pick and still
    // leads, rather than falling behind every other view's first.
    const planned = plan([letters('abc'), letters('xyz')], { excluded: new Set(['a']) });
    assert.deepEqual(handles(planned), letters('bxcyz'));
  });

  test.it('shows one colorway per style, the one the latest view recommended', () => {
    const styles = { a: 'JERSEY', b: 'CREW', c: 'JERSEY', d: 'CARDIGAN' };
    const planned = plan([letters('ab'), letters('cd')], { styles });
    assert.deepEqual(handles(planned), letters('abd'));
  });

  test.it('counts different colorways of one style as agreement', () => {
    const styles = { b: 'JERSEY', y: 'JERSEY' };
    const planned = plan([letters('ab'), letters('xy')], { styles });
    assert.deepEqual(planned[0], { handle: 'b', source: 0 });
  });

  test.it('gives one view one vote, however many colorways it lists', () => {
    const styles = { b: 'JERSEY', c: 'JERSEY', d: 'JERSEY' };
    assert.deepEqual(handles(plan([letters('abcd')], { styles })), letters('ab'));
  });

  test.it('ignores empty and missing sources, keeping the credit right', () => {
    // A source is empty when that product had nothing eligible, or its fetch
    // failed. The index must still point at the view it came from.
    assert.deepEqual(plan([[], null, letters('a'), undefined]), [{ handle: 'a', source: 2 }]);
  });

  test.it('is the same every time', () => {
    const sources = [letters('abcd'), letters('cefg'), letters('hbij')];
    assert.deepEqual(plan(sources), plan(sources));
  });

  test.it('is empty with no views, or when everything is excluded', () => {
    assert.deepEqual(plan([]), []);
    assert.deepEqual(plan([letters('ab')], { excluded: new Set(['a', 'b']) }), []);
  });

  test.it('does not mutate its input', () => {
    const sources = [letters('abc'), letters('cb')];
    plan(sources, { excluded: new Set(['a']) });
    assert.deepEqual(sources, [letters('abc'), letters('cb')]);
  });
});

test.describe('reasonText', () => {
  test.it('joins the label and the product name', () => {
    assert.equal(ibyv.reasonText('Because you viewed', 'PERFECT TEE COTTON'), 'Because you viewed PERFECT TEE COTTON');
  });

  test.it('is empty without a label or a title, so no line is drawn', () => {
    assert.equal(ibyv.reasonText('', 'PERFECT TEE'), '');
    assert.equal(ibyv.reasonText('Because you viewed', ''), '');
    assert.equal(ibyv.reasonText(undefined, undefined), '');
  });

  test.it('leaves the *SALE* marker out of the name', () => {
    assert.equal(ibyv.reasonText('Because you viewed', '*SALE* SUZY V'), 'Because you viewed SUZY V');
  });
});
