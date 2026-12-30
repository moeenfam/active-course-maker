// The built page, the development server, and mistakes that should stop a build.
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { cpSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { after, describe, test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { buildPage, dev, readCourse } from '../../build/index.js';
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
  assert.doesNotMatch(without, /og:image/);
  mkdirSync(path.join(root, 'public'), { recursive: true });
  writeFileSync(path.join(root, 'public/share.png'), '');
  const html = await buildPage(root);
  assert.match(html, /property="og:image" content="https:\/\/me\.example\/patterns\/share\.png"/);
  assert.match(html, /og:image:alt" content="Learn patterns\. Find &quot;text&quot;"/);
  assert.doesNotMatch(await buildPage(example), /property="og:/);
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
