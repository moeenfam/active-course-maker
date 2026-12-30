// A course with every setting, in a real Chrome: what protects a learner's work, and everything the example doesn't have.
import assert from 'node:assert/strict';
import { readFileSync, writeFileSync } from 'node:fs';
import { after, before, describe, test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { loadCourse } from '../../build/index.js';
import { launch } from '../../testing/index.js';

const root = fileURLToPath(new URL('../course', import.meta.url));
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
const saved = (page) => page.until(() => document.getElementById('saved').textContent === 'Saved');
const file = (page) => page.text('#files [aria-current]');

describe('a learner keeps', () => {
  on('code after a reload', () => at('über/hallo'), async (page) => {
    await page.write('print mine');
    await saved(page);
    await page.reload();
    assert.equal(await page.code(), 'print mine');
  });
  on('code when they leave at once', () => at('über/hallo'), async (page) => {
    await page.write('print quick');
    await page.visit('#/learn/download/last');
    await page.visit('#/learn/über/hallo');
    assert.equal(await page.code(), 'print quick');
  });
  on('what another tab finished', () => at('über/hallo'), async (page) => {
    await page.evaluate(() => localStorage.setItem('toy-progress', JSON.stringify({ done: { 'download/last': '2026-01-01' }, drafts: {}, last: null })));
    await page.write('print hi');
    await page.go('#check');
    assert.deepEqual(await page.evaluate(() => Object.keys(JSON.parse(localStorage.getItem('toy-progress')).done).sort()), ['download/last', 'über/hallo']);
  });
  on('progress in a file, which adds to what is in another browser', () => at('über/hallo'), async (page) => {
    await page.write('print hi');
    await page.go('#check');
    await page.visit('#/');
    const path = await page.download('#download');
    assert.deepEqual(Object.keys(JSON.parse(readFileSync(path, 'utf8')).done), ['über/hallo']);
    const other = await chrome.open({ url: at('download/last') });
    await other.write('print end');
    await other.go('#check');
    await other.visit('#/');
    await other.choose('#upload', path);
    await other.click('#upload-yes');
    await other.until(() => /finished 2 of 4/.test(document.getElementById('moved').textContent));
    await other.visit('#/learn/über/hallo');
    assert.equal(await other.code(), 'print hi');
    await other.visit('#/');
    writeFileSync(path, '{"app":"other","version":1}');
    await other.choose('#upload', path);
    await other.until(() => /isn't a Toy progress file/.test(document.getElementById('moved').textContent));
    assert.match(await other.text('.meter'), /2 of 4/);
    assert.deepEqual(await other.close(), []);
  });
  on('nothing after Reset progress', () => at('über/hallo'), async (page) => {
    await page.write('print hi');
    await page.go('#check');
    await page.visit('#/');
    await page.click('#forget');
    await page.click('#forget-yes');
    await page.until(() => !document.querySelector('.meter'));
    await page.reload(at('über/hallo'));
    assert.equal(await page.code(), course.byId.get('über/hallo').starter);
  });
});

describe('the editor', () => {
  on('puts back the starter, and shows a solution to use', () => at('über/hallo'), async (page) => {
    await page.write('print mine');
    await page.click('#reset');
    await page.click('#dialog-actions button');
    await page.until(() => document.getElementById('code').value === 'print hello\n');
    await page.click('#solution');
    assert.match(await page.text('#dialog'), /One possible solution[\s\S]*print hi/);
    await page.click('#dialog-actions button');
    await page.go('#check');
    assert.equal(await page.text('#status'), 'Passed');
  });
  on('can be left with the keyboard in both directions', () => at('über/hallo'), async (page) => {
    const focused = () => page.evaluate(() => document.activeElement.id);
    await page.write('  a');
    await page.press('Shift', 'Shift+Tab');
    assert.equal(await page.code(), 'a');
    await page.write('  a');
    await page.press('Escape', 'Shift', 'Shift+Tab');
    assert.notEqual(await focused(), 'code');
    assert.equal(await page.code(), '  a');
    await page.evaluate(() => document.getElementById('code').focus());
    await page.press('Escape', 'Tab');
    assert.notEqual(await focused(), 'code');
  });
  on('closes brackets, and types over them on every keyboard', () => at('über/hallo'), async (page) => {
    const key = (init) => page.evaluate((e) => !document.getElementById('code').dispatchEvent(new KeyboardEvent('keydown', { ...e, bubbles: true, cancelable: true })), init);
    await page.write('');
    await page.type('([');
    assert.equal(await page.code(), '([])');
    assert.equal(await key({ key: ']', altKey: true }), true, 'a German Mac types ] with Option');
    await page.type(')');
    assert.equal(await page.code(), '([])');
    await page.write('(');
    await page.write('');
    await page.type('(');
    await page.press('Backspace');
    assert.equal(await page.code(), '');
    await page.write('hello world');
    for (const held of [{ altKey: true }, { ctrlKey: true }, { metaKey: true }]) assert.equal(await key({ key: 'Backspace', ...held }), false, 'deleting a word is left to the browser');
    await key({ key: 'Backspace' });
    assert.equal(await page.code(), 'hello world', 'no pair, so the browser does it');
  });
});

describe('several files', () => {
  on('can be opened, added, renamed and deleted, and are saved together', () => at('über/files'), async (page) => {
    assert.match(await page.text('.files'), /main\.toy[\s\S]*more\.toy/);
    await page.click('[data-file="more.toy"]');
    assert.equal(await page.code(), '# empty\n');
    await page.click('#new-file');
    await page.type('more');
    await page.press('Enter');
    assert.equal(await page.text('#name-problem'), 'There is already such a file.');
    await page.type('2');
    await page.press('Enter');
    await page.until(() => document.querySelector('#files [aria-current]').dataset.file === 'more2.toy');
    await page.write('# new');
    await page.click('#rename-file');
    await page.type('extra');
    await page.press('Enter');
    await page.until(() => document.querySelector('#files [aria-current]').dataset.file === 'extra.toy');
    await saved(page);
    await page.reload();
    await page.click('[data-file="extra.toy"]');
    assert.equal(await page.code(), '# new');
    await page.click('#rename-file');
    await page.type('quote"');
    await page.press('Enter');
    await page.until(() => document.querySelector('#files [aria-current]').dataset.file === 'quote".toy');
    await page.click('[data-file="main.toy"]');
    await page.click(`[data-file='quote".toy']`);
    await page.click('#delete-file');
    await page.click('#dialog-actions button');
    await page.until(() => !document.querySelector(`[data-file='quote".toy']`));
    assert.match(await file(page), /main\.toy/);
    await page.write('use more\nprint both');
    await page.go('#check');
    assert.equal(await page.text('#status'), 'Passed');
  });
});

describe('running code', () => {
  on('shows what a program prints, even if the course answers only that', () => at('über/hallo'), async (page) => {
    await page.write('print <b>x</b>');
    await page.go('#run');
    assert.equal(await page.text('.out'), '<b>x</b>');
    assert.equal(await page.text('#status'), 'Finished');
    await page.go('#check');
    assert.match(await page.text('.compare'), /Expected\s+hi\s+Yours\s+<b>x<\/b>/);
    await page.write('');
    await page.go('#run');
    assert.match(await page.text('#result'), /printed nothing/);
  });
  on('shows errors as text, marks their line and explains them', () => at('über/hallo'), async (page) => {
    await page.write('print a\noops');
    await page.go('#run');
    assert.equal(await page.text('#status'), 'Did not compile');
    assert.equal(await page.text('.gutter .bad'), '2');
    assert.match(await page.text('.diag'), /What is <oops>\?/);
    assert.equal(await page.evaluate(() => document.getElementById('inj')), null);
    await page.click('[data-explain]');
    assert.match(await page.text('#dialog-body'), /About E"><img/);
  });
  on('says when it could not run, and can try again', () => at('über/hallo'), async (page) => {
    await page.write('boom');
    await page.go('#check');
    assert.equal(await page.text('#status'), 'Could not run');
    assert.match(await page.text('#result'), /The runner is away/);
    await page.write('print hi');
    await page.go('#check');
    assert.equal(await page.text('#status'), 'Passed');
  });
  on('works even if the course makes a mistake in onLesson', () => chrome.site, async (page) => {
    await page.evaluate(() => { globalThis.broken = true; });
    await page.visit('#/learn/über/hallo');
    await page.write('print hi');
    await page.go('#check');
    assert.equal(await page.text('#status'), 'Passed');
    assert.match(page.problems.splice(0).join(), /^Error: A mistake in onLesson/); // and the author can see it
  });
  on('has a playground that keeps its code', () => `${chrome.site}#/playground`, async (page) => {
    await page.go('#run');
    assert.equal(await page.text('.out'), 'play');
    await page.write('print again');
    await saved(page);
    await page.reload();
    assert.equal(await page.code(), 'print again');
    await page.click('#reset');
    await page.click('#dialog-actions button');
    await page.until(() => document.getElementById('code').value === 'print play\n');
  });
});

describe('names and texts', () => {
  on('may have letters such as ü, and a broken address only shows an error', () => chrome.site, async (page) => {
    await page.click('.hero .button');
    await page.until(() => document.querySelector('h1').textContent === 'Hallo');
    await page.reload(await page.evaluate(() => location.href));
    assert.equal(await page.text('h1'), 'Hallo');
    await page.evaluate(() => { location.hash = '#/learn/%E0%A4%A'; });
    await page.until(() => document.querySelector('h1').textContent === 'Page not found');
  });
  on("don't get mixed up with the page's own buttons", () => at('über/hallo'), async (page) => {
    await page.write('print hi');
    await page.go('#check');
    await page.visit('#/#download');
    assert.ok(await page.evaluate(() => document.getElementById('chapter-download').getBoundingClientRect().top < innerHeight));
    assert.ok(await page.download('#download'));
  });
  on('show numbered lists, code in bold text, and code blocks after a list', () => at('über/hallo'), async (page) => {
    assert.deepEqual(await page.evaluate(() => [...document.querySelectorAll('.read ol li, .read > pre, .task strong code')].map((e) => e.textContent)), ['Read', 'Write', 'print x', 'hi']);
  });
  on('show an image from style.css, which the page is allowed to load', () => chrome.site, async (page) => {
    assert.match(await page.evaluate(() => getComputedStyle(document.querySelector('.hero')).backgroundImage), /^url\("data:image\/svg/);
    assert.match(await page.text('.chapters'), /Part 1\s+Everything/);
  });
});

test('counts visits, chapters and failures, but only on the published page', async () => {
  const page = await chrome.open({ url: chrome.live });
  await page.visit('#/learn/download/last');
  await page.write('boom');
  await page.go('#check');
  await page.write('print end');
  await page.go('#check');
  await page.visit('#/learn/download/quiz');
  await page.click('label:nth-of-type(1)');
  await page.click('#quiz button');
  await page.until(() => document.getElementById('score').textContent);
  await page.click('label:nth-of-type(2)');
  await page.click('#quiz button');
  await page.until(() => /All correct/.test(document.getElementById('score').textContent));
  assert.ok(await page.evaluate(() => document.querySelector('.menu [aria-current] .mark').classList.contains('done')), 'the menu shows a tick');
  await page.click('label:nth-of-type(1)');
  assert.equal(await page.text('#score'), '');
  assert.deepEqual(page.counted, ['/toy', 'chapter-started/download', 'runner-away', 'chapter-finished/download']);
  assert.deepEqual(await page.close(), []);
});
