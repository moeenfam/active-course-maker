// The command, the way an author uses it: building, looking at the result, and mistakes.
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { after, describe, test } from 'node:test';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { setTimeout as sleep } from 'node:timers/promises';
import { build, dev, preview } from '../../build/index.js';

const kit = fileURLToPath(new URL('../..', import.meta.url));
const folder = mkdtempSync(path.join(tmpdir(), 'active-course-maker-'));
after(() => rmSync(folder, { recursive: true, force: true }));
const command = (...args) => {
  const { status, stdout, stderr } = spawnSync(process.execPath, [path.join(kit, 'bin/active-course-maker.js'), ...args], { encoding: 'utf8' });
  return { status, stdout, stderr };
};
/** A copy of the example in its own folder. `change(write)` may change its files first. */
function copy(name, change = () => {}) {
  const root = path.join(folder, name);
  cpSync(path.join(kit, 'example'), root, { recursive: true, filter: (f) => path.basename(f) !== 'dist' });
  const write = (file, edit) => {
    const at = path.join(root, file);
    mkdirSync(path.dirname(at), { recursive: true });
    writeFileSync(at, typeof edit === 'function' ? edit(readFileSync(at, 'utf8')) : edit);
  };
  write('course.config.js', (text) => text.replace('../src/index.js', pathToFileURL(path.join(kit, 'src/index.js')).href));
  change(write);
  return root;
}

test('builds a folder that is ready to publish', () => {
  const root = copy('good', (write) => write('public/data/a.txt', 'a'));
  const { status, stdout, stderr } = command('build', root);
  assert.deepEqual([status, stderr], [0, '']);
  assert.match(stdout, /index\.html: \d+ KB/);
  assert.ok(!readFileSync(path.join(root, 'dist/index.html'), 'utf8').includes(path.basename(folder)), 'the page does not name the folders of this computer');
  for (const file of ['index.html', 'favicon.svg', '.nojekyll', 'data/a.txt']) assert.ok(existsSync(path.join(root, 'dist', file)), file);
});
test('files from Windows make the same course', async () => {
  const text = 'course/01-patterns.md';
  const page = async (root) => readFileSync((await build(root)).file, 'utf8');
  const windows = copy('windows', (write) => write(text, (t) => `\uFEFF${t.replaceAll('\n', '\r\n')}`));
  assert.ok(await page(windows) === await page(copy('other')));
});
test('preview answers like a web host', async () => {
  const root = copy('preview');
  assert.throws(() => preview(root), /Build the course first/);
  await build(root);
  const server = await preview(root, { port: 0, logLevel: 'silent' });
  try {
    const { port } = server.httpServer.address();
    const get = async (name) => (await fetch(`http://localhost:${port}/${name}`)).status;
    assert.deepEqual([await get(''), await get('favicon.svg'), await get('missing.wasm')], [200, 200, 404]);
  } finally { await server.close(); }
});

test('while developing, a new style.css and a corrected mistake reach the page', async () => {
  const root = copy('developing');
  const file = (name) => path.join(root, name);
  const good = readFileSync(file('course.config.js'), 'utf8');
  rmSync(file('style.css'), { force: true });
  writeFileSync(file('course.config.js'), 'export default {');
  const server = await dev(root, { port: 0, logLevel: 'silent' });
  try {
    let reloads = 0;
    const send = server.ws.send.bind(server.ws);
    server.ws.send = (...args) => { if (args[0]?.type === 'full-reload') reloads++; return send(...args); };
    const { port } = server.httpServer.address();
    const get = async (name) => { const r = await fetch(`http://localhost:${port}/${name}`); return { status: r.status, text: await r.text() }; };
    const reloaded = async (change) => {
      const before = reloads;
      change();
      for (let i = 0; i < 100 && reloads === before; i++) await sleep(50);
      assert.ok(reloads > before, 'the page reloads');
    };
    assert.equal((await get('')).status, 500);
    await reloaded(() => writeFileSync(file('course.config.js'), good));
    const page = await get('');
    assert.equal(page.status, 200);
    const entry = page.text.match(/src="\/(@id\/[^"]+)"/)[1];
    assert.doesNotMatch((await get(entry)).text, /style\.css/);
    await reloaded(() => writeFileSync(file('style.css'), 'body { color: red; }'));
    assert.match((await get(entry)).text, /style\.css/);
    await reloaded(() => rmSync(file('style.css')));
    await reloaded(() => writeFileSync(file('course/01-patterns.md'), readFileSync(file('course/01-patterns.md'), 'utf8').replace('# Patterns', '# Changed')));
    assert.match((await get('')).text, /# Changed/);
    assert.doesNotMatch((await get(entry)).text, /style\.css/);
  } finally { await server.close(); }
});

describe('a mistake is explained in one line', () => {
  const lesson = 'course/01-patterns.md';
  const cases = [
    ['nothing here', /There is no course\.config\.js in/, null],
    ['a wrong export', /has to end with "export default defineCourse/, (write) => write('course.config.js', 'export default {};')],
    ['no title', /course\/01-patterns\.md: the file has to start with "# "/, (write) => write(lesson, (t) => t.replace('# Patterns', 'Patterns'))],
    ['a second title', /"# Two" is a second title/, (write) => write(lesson, (t) => t.replace('## Recap', '# Two\n## Recap'))],
    ['an unknown section', /patterns\/digits: there is no section "### Hints"/, (write) => write(lesson, (t) => t.replace('### Hint', '### Hints'))],
    ['no name for a lesson', /"## Any digit" has to look like/, (write) => write(lesson, (t) => t.replace('digits | Any digit', 'Any digit'))],
    ['a name used twice', /the name "digits" is used twice/, (write) => write(lesson, (t) => t.replace('## anchors', '## digits'))],
    ['a name with a space', /the name "any digit" has to start with a letter or a number, and may only have/, (write) => { write('puzzles/patterns/any digit/starter.txt', 'a'); write('puzzles/patterns/any digit/solution.txt', 'b'); write('puzzles/patterns/any digit/words.txt', '+ a'); write(lesson, (t) => t.replace('## digits', '## any digit')); }],
    ['an empty starter', /Missing or empty: puzzles\/patterns\/digits\/starter/, (write) => write('puzzles/patterns/digits/starter.txt', '')],
    ['a rule without a message', /has to look like "pattern => message"/, (write) => write(lesson, (t) => t.replace('### Hint', '### Require\nabc\n\n### Hint'))],
    ['two right answers', /needs one right answer, with \(x\), and has 2/, (write) => write(lesson, (t) => t.replace('( ) The end', '(x) The end'))],
    ['a quiz without questions', /the quiz has no questions/, (write) => write(lesson, (t) => t.replace(/\? What[\s\S]*$/, ''))],
    ['an open code block', /has no ``` at its end/, (write) => write(lesson, (t) => `${t}\n\`\`\`text\nabc`)],
    ['a puzzle without a lesson', /No lesson in course\/ uses puzzles\/patterns\/extra/, (write) => write('puzzles/patterns/extra/starter.txt', 'a')],
    ['a sentence before the title', /has to start with "# "/, (write) => write(lesson, (t) => `Hello\n${t}`)],
    ['the same section twice', /there are two sections called "Hint"/, (write) => write(lesson, (t) => t.replace('### Hint', '### Hint\nOne\n\n### Hint'))],
    ['a pattern that is wrong', /digits: "\( => Open" under "### Require": Invalid regular expression/, (write) => write(lesson, (t) => t.replace('### Hint', '### Require\n( => Open\n\n### Hint'))],
    ['a syntax error in the settings', /course\.config\.js, or a file it imports, has a mistake/, (write) => write('course.config.js', 'export default {')],
    ['links that are not JSON', /course\/sources\.json: /, (write) => write('course/sources.json', '{')],
    ['links for an unknown chapter', /course\/sources\.json: there is no chapter "pattern"/, (write) => write('course/sources.json', '{ "chapters": { "pattern": [] } }')],
    ['a part that starts nowhere', /course\/sources\.json: there is no chapter "x"/, (write) => write('course/sources.json', '{ "parts": [{ "first": "x", "title": "X" }] }')],
    ['links of the wrong shape', /"patterns" has to look like \[\["title", "url"\]\]/, (write) => write('course/sources.json', '{ "chapters": { "patterns": [{ "title": "a", "url": "https://a.example" }] } }')],
    ['a stray file', /puzzles\/notes\.md has to be a folder/, (write) => write('puzzles/notes.md', 'a')],
  ];
  for (const [name, message, change] of cases) {
    test(name, () => {
      const root = change ? copy(name, change) : path.join(folder, name);
      const { status, stderr } = command('build', root);
      assert.equal(status, 1);
      assert.match(stderr, message);
      assert.equal(stderr.trim().split('\n').length, 1, stderr);
    });
  }
  test('an unknown command', () => {
    const { status, stderr } = command('bulid');
    assert.equal(status, 1);
    assert.match(stderr, /Use: active-course-maker dev \| build \| preview \| picture/);
  });
});
