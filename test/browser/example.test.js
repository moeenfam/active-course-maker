// The example course in a real Chrome: the parts of the library that a course with few settings uses.
import assert from 'node:assert/strict';
import { after, before, describe, test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { loadCourse } from '../../build/index.js';
import { launch } from '../../testing/index.js';

const root = fileURLToPath(new URL('../../example', import.meta.url));
const { settings, course } = await loadCourse(root);
let chrome;
before(async () => { chrome = await launch({ root, settings }); });
after(() => chrome?.close());
const at = (id) => `${chrome.site}#/learn/${id}`;
/** A test with its own page. It also fails on any page error or unexpected request. */
const on = (name, address, fn) => test(name, async () => {
  const page = await chrome.open({ url: address() });
  try { await fn(page); } finally { assert.deepEqual(await page.close(), []); }
});

describe('a course with few settings', () => {
  on('can be finished', () => chrome.site, async (page) => {
    assert.match(await page.text('h1'), /Learn patterns/);
    await page.click('.actions a');
    for (const lesson of course.lessons) {
      await page.until((title) => document.title.startsWith(title), lesson.title);
      await page.go('#check');
      assert.equal(await page.text('#status'), 'Not there yet');
      await page.write(lesson.solution);
      await page.go('#check');
      assert.equal(await page.text('#status'), 'Passed');
      await page.click('.verdict a');
    }
    await page.until(() => document.getElementById('quiz'));
    await page.click('[data-q="0"] label:nth-of-type(1)');
    await page.click('#quiz button');
    await page.until(() => /All correct/.test(document.getElementById('score').textContent));
    await page.reload();
    assert.match(await page.text('.hero'), /You have finished the whole course/);
  });
  on('shows no Run button, playground or list of files', () => at('patterns/digits'), async (page) => {
    assert.equal(await page.evaluate(() => document.querySelectorAll('#run, .play, .files').length), 0);
    await page.visit('#/playground');
    assert.match(await page.text('h1'), /not found/);
  });
  on('checks with Control and Enter, and marks the line with a mistake', () => at('patterns/digits'), async (page) => {
    await page.write('(');
    await page.press('Control+Enter');
    await page.until(() => document.querySelector('.checks'));
    assert.equal(await page.text('.gutter .bad'), '1');
    await page.click('.checks [data-line]');
    assert.equal(await page.evaluate(() => document.activeElement.id), 'code');
  });
  on('says in the bar which step of the chapter is open', () => at('patterns/digits'), async (page) => {
    assert.equal(await page.text('.menu summary'), '1.1: Patterns');
    await page.visit('#/learn/patterns/anchors');
    assert.equal(await page.text('.menu summary'), '1.2: Patterns');
    await page.visit('#/learn/patterns/quiz');
    assert.equal(await page.text('.menu summary'), '1.3: Patterns');
  });
  test('keeps the name and the chapter apart on a very narrow phone', async () => {
    const page = await chrome.open({ url: at('patterns/digits'), width: 320, height: 600 });
    await page.evaluate(() => { document.querySelector('.menu summary').textContent = '22.3: Working with the borrow checker'; });
    const [brand, menu] = await page.evaluate(() => ['.brand', '.menu'].map((s) => document.querySelector(s).getBoundingClientRect().toJSON()));
    assert.ok(menu.left >= brand.right && menu.right <= 320, JSON.stringify([brand.right, menu.left, menu.right]));
    assert.deepEqual(await page.close(), []);
  });
  test('shows the result of a check on a phone', async () => {
    const page = await chrome.open({ url: at('patterns/digits'), width: 375, height: 700 });
    await page.go('#check');
    const [verdict, foot] = await page.evaluate(() => ['.verdict', '.foot'].map((s) => document.querySelector(s).getBoundingClientRect().toJSON()));
    assert.ok(verdict.top >= 0 && verdict.bottom < foot.top, `${verdict.top} to ${verdict.bottom}, footer at ${foot.top}`);
    assert.deepEqual(await page.close(), []);
  });
  on("puts the course's own buttons above the editor", () => at('patterns/digits'), async (page) => {
    await page.write('');
    await page.click('.toolbar button');
    await page.type('+');
    assert.equal(await page.code(), '\\d+');
    await page.visit('#/learn/patterns/anchors');
    assert.equal(await page.evaluate(() => document.querySelectorAll('.toolbar').length), 1);
  });
});
