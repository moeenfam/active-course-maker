// The built page, the development server, and mistakes that should stop a build.
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { cpSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { after, describe, test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { buildPage, dev, loadCourse, readCourse } from '../../build/index.js';
import { extraFiles } from '../../build/pages.js';
import { parseCourse } from '../../src/parse.js';
import { esc } from '../../src/text.js';
import { defineCourse } from '../../src/index.js';

const example = fileURLToPath(new URL('../../example', import.meta.url));
const folder = mkdtempSync(path.join(tmpdir(), 'active-course-maker-'));
after(() => rmSync(folder, { recursive: true, force: true }));
/** A copy of the example's lessons, changed by `change`. */
function copy(name, change) {
  const root = path.join(folder, name);
  cpSync(example, root, { recursive: true, filter: (f) => !f.includes('dist') });
  change((file, text) => writeFileSync(path.join(root, file), text));
  return root;
}

describe('the built page', async () => {
  const html = await buildPage(example);
  test('is one file that allows only its own script', () => {
    const script = html.match(/<script>([\s\S]*?)<\/script>/)[1];
    const policy = html.match(/Content-Security-Policy" content="([^"]*)"/)[1];
    assert.ok(policy.includes(`script-src 'sha256-${createHash('sha256').update(script).digest('base64')}'`));
    assert.match(policy, /^default-src 'none'; /);
    assert.doesNotMatch(policy, /connect-src|worker-src/);
    assert.equal(html.match(/<script[^>]* src=|<link(?! rel="icon")|@import|url\(/), null);
  });
  test('uses the colours of the course', () => assert.ok(html.indexOf('--on-accent: #2b2000;') > html.indexOf('--on-accent: #04122b;')));
  test('is the same every time', async () => assert.ok(html === await buildPage(example)));
});

test('a link to the course has a title, a text and a picture', async () => {
  const root = copy('share', (write) => write('course.config.js', readFileSync(path.join(example, 'course.config.js'), 'utf8')
    .replace('../src/index.js', new URL('../../src/index.js', import.meta.url).href)
    .replace("id: 'patterns-example',", "id: 'patterns-example', share: { url: 'https://me.example/patterns/', text: 'Find \"text\"' },")));
  const without = await buildPage(root);
  assert.match(without, /property="og:title" content="Learn patterns"/);
  assert.doesNotMatch(without, /og:image|canonical/);
  mkdirSync(path.join(root, 'public'), { recursive: true });
  writeFileSync(path.join(root, 'public/share.png'), '');
  const html = await buildPage(root);
  assert.match(html, /property="og:image" content="https:\/\/me\.example\/patterns\/share\.png"/);
  assert.match(html, /og:image:alt" content="Learn patterns\. Find &quot;text&quot;"/);
  assert.doesNotMatch(await buildPage(example), /property="og:/);
});

describe('the pages for search engines', async () => {
  const toy = fileURLToPath(new URL('../course', import.meta.url));
  const { settings, course } = await loadCourse(toy);
  const files = extraFiles(toy, settings, course);
  const start = await buildPage(toy);
  test('are made for every chapter, and only if the course wants them', async () => {
    assert.deepEqual([...files.keys()], [...course.chapters.map((c) => `${c.slug}/index.html`), 'sitemap.xml']);
    const other = await loadCourse(example);
    assert.equal(extraFiles(example, other.settings, other.course).size, 0);
    assert.doesNotMatch(await buildPage(example), /ld\+json|canonical/);
  });
  test('have the text and tasks of the lessons, but no solutions and no script', () => {
    for (const chapter of course.chapters) {
      const page = files.get(`${chapter.slug}/index.html`);
      for (const l of chapter.lessons) assert.ok(page.includes(`href="../#/learn/${l.id}"`), l.id);
      for (const l of chapter.lessons) assert.ok(!page.includes(esc(l.solution.trim())) && !(l.hint && page.includes(esc(l.hint))), `${l.id}: the page gives the answer away`);
      assert.doesNotMatch(page, /<script|undefined|\[object/);
      assert.equal(page.match(/<h1>/g).length, 1);
      assert.match(page, /<p>The end<\/p>/);
      assert.ok(page.indexOf('h1 { color: red; }') > page.indexOf('--on-accent: #04122b;'));
    }
  });
  test('say in the search results what the course wants, or else the title of the chapter', () => {
    const page = files.get('download/index.html');
    assert.match(page, /<title>Downloads in Toy \| Toy<\/title>\n<meta name="description" content="How &quot;Toy&quot; gets files\.">/);
    assert.match(page, /<link rel="canonical" href="https:\/\/toy\.example\/toy\/download\/">/);
    assert.ok(files.get('über/index.html').includes(`<title>${course.chapters[0].title} | Toy</title>`));
  });
  test('are linked from the start page, the sitemap and each other', () => {
    assert.match(files.get('sitemap.xml'), /<loc>https:\/\/toy\.example\/toy\/%C3%BCber\/<\/loc>/);
    assert.match(files.get('download/index.html'), /<a href="\.\.\/%C3%BCber\/">← /);
    assert.match(start, /<noscript>[^\n]*<a href="%C3%BCber\/">/);
    const facts = JSON.parse(start.match(/<script type="application\/ld\+json">(.*?)<\/script>/)[1]);
    assert.deepEqual([facts['@type'], facts.isAccessibleForFree, facts.hasPart.length], ['Course', true, 2]);
  });
  test('also work for a chapter with only a quiz and signs in its title, and with a short name', () => {
    const text = '# Pointers: `*a*` & more\n\n## Quiz\n? Yes?\n(x) Yes\n( ) No\n';
    const small = parseCourse({ files: [{ file: '01-one.md', text }, { file: '02-two.md', text }], sources: {}, puzzles: {} });
    const page = extraFiles(toy, { ...settings, description: 'About the course', pages: { ...settings.pages, name: 'Short', search: {} } }, small).get('two/index.html');
    assert.match(page, /<title>Pointers: \*a\* &amp; more \| Short<\/title>\n<meta name="description" content="About the course">/);
    assert.match(page, /← Pointers: \*a\* &amp; more<\/a>/);
    assert.match(page, /This chapter is a quiz/);
    assert.doesNotMatch(page, /<p><\/p>/);
  });
  test('a file in public/ with the name of a page is reported', () => {
    const root = path.join(folder, 'clash');
    mkdirSync(path.join(root, 'public'), { recursive: true });
    writeFileSync(path.join(root, 'public/download'), '');
    assert.throws(() => extraFiles(root, settings, course), /public\/download has the same name/);
  });
  test('a mistake in the settings is reported', () => {
    const wrong = { ...settings, pages: { ...settings.pages, search: { downlaod: [] } } };
    assert.throws(() => extraFiles(toy, wrong, course), /"pages\.search" has the chapter "downlaod"/);
    assert.throws(() => defineCourse({ id: 'x', name: 'X', languages: {}, check: () => {}, pages: {} }), /"pages" needs the setting "share"/);
  });
  test('are there while developing too', async () => {
    const server = await dev(toy, { port: 0, logLevel: 'silent' });
    try {
      const get = async (url) => { const r = await fetch(`http://localhost:${server.httpServer.address().port}/${url}`); return [r.status, r.ok && await r.text()]; };
      assert.deepEqual(await get('%C3%BCber/'), [200, files.get('über/index.html')]);
      assert.deepEqual(await get('sitemap.xml'), [200, files.get('sitemap.xml')]);
      assert.equal((await get('missing/'))[0], 404);
    } finally { await server.close(); }
  });
});

describe('mistakes', () => {
  const languages = { txt: {} };
  const settings = defineCourse({ id: 'x', name: 'X', languages, check: () => {} });
  test('a setting is missing', () => assert.throws(() => defineCourse({ id: 'x', name: 'X', languages }), /need "check"/));
  test('a shared address is not complete', () => {
    for (const share of [{ url: 'https://a.example/x', text: 'a' }, { url: '/x/', text: 'a' }, { url: 'https://a.example/' }]) assert.throws(() => defineCourse({ id: 'x', name: 'X', languages, check: () => {}, share }), /"share" needs/);
  });
  test('a puzzle is in a language that the course does not have', () => {
    assert.throws(() => readCourse(example, { ...settings, languages: { js: {} } }), /patterns\/anchors: the settings have no language "txt"/);
  });
  test('a lesson has no task', () => {
    const root = copy('no-task', (write) => write('course/01-patterns.md', readFileSync(path.join(example, 'course/01-patterns.md'), 'utf8').replace(/### Task\n.*\n/, '')));
    writeFileSync(path.join(root, 'course.config.js'), readFileSync(path.join(example, 'course.config.js'), 'utf8').replace('../src/index.js', new URL('../../src/index.js', import.meta.url).href));
    return assert.rejects(buildPage(root), /patterns\/digits: the lesson is incomplete\. Missing or empty: "### Task"/);
  });
});

test('the development server serves the page and its code', async () => {
  const server = await dev(example, { port: 0, logLevel: 'silent' });
  try {
    const { port } = server.httpServer.address();
    const get = async (url) => (await fetch(`http://localhost:${port}${url}`)).text();
    const html = await get('/');
    assert.match(html, /id="course-data">\{"files"/);
    assert.match(html, /html:root \{[^}]*--accent: #ffcf4d;/); // stronger than the `:root` of the default colours, which comes later here
    assert.match(html, /connect-src 'self' ws:;/); // so a service that `security` leaves out is missed here, not after publishing
    const entry = html.match(/src="(\/@id\/[^"]+)"/)[1];
    assert.match(await get(entry), /startCourse\(settings\)/);
  } finally { await server.close(); }
});
