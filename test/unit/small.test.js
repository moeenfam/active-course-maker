// The smaller modules: Markdown, quizzes, saved progress and the lesson format.
import assert from 'node:assert/strict';
import { describe, test } from 'node:test';
import { defineCourse } from '../../src/index.js';
import { inline, markdown } from '../../src/markdown.js';
import { parseCourse } from '../../src/parse.js';
import { gradeQuiz } from '../../src/quiz.js';
import { EMPTY, makeStore } from '../../src/state.js';
import { esc } from '../../src/text.js';

const highlight = (code, language) => `[${language}] ${esc(code)}`;

test('escapes HTML', () => assert.equal(esc(`<a href="x">'&`), '&lt;a href=&quot;x&quot;&gt;&#39;&amp;'));

describe('markdown', () => {
  test('inline styles', () => {
    assert.equal(inline('**a** *b* `c<d`'), '<strong>a</strong> <em>b</em> <code>c&lt;d</code>');
    assert.match(inline('[Rust](https://rust-lang.org)'), /<a href="https:\/\/rust-lang\.org" target="_blank" rel="noreferrer">Rust<\/a>/);
  });
  test('unsafe links and HTML stay text', () => {
    assert.doesNotMatch(inline('[x](javascript:alert(1)) <img src=x>'), /<a|<img/);
  });
  test('code in bold text and in links, where nothing in the code is Markdown', () => {
    assert.equal(inline('**a `b*c` d** and [`Vec`](https://x.example)'), '<strong>a <code>b*c</code> d</strong> and <a href="https://x.example" target="_blank" rel="noreferrer"><code>Vec</code></a>');
    assert.equal(inline('`**a**` \0`1`0\0'), '<code>**a**</code> <code>1</code>0');
  });
  test('numbered lists, and code right after a list', () => {
    assert.equal(markdown('1. a\n   b\n2. c\n```text\nx\n```', highlight), '<ol><li>a b</li><li>c</li></ol>\n<pre class="code" tabindex="0"><code>x</code></pre>');
    assert.equal(markdown('In\n1. a', highlight), '<p>In 1. a</p>');
    assert.equal(markdown('1. a\n\n2. b\n#### H\ntext\n#### I\n\n2. no', highlight), '<ol><li>a</li><li>b</li></ol>\n<h3>H</h3>\n<p>text</p>\n<h3>I</h3>\n<p>2. no</p>');
  });
  test('blocks', () => {
    assert.equal(markdown('# Title\n\none\ntwo\n- a\n  more\n- b\n\nend', highlight), '<h3>Title</h3>\n<p>one two</p>\n<ul><li>a more</li><li>b</li></ul>\n<p>end</p>');
    assert.match(markdown('```rust\n<b>\n```', highlight), /<code>\[rust\] &lt;b&gt;<\/code>/);
    assert.equal(markdown('```text\nfn <x>\n```', highlight), '<pre class="code" tabindex="0"><code>fn &lt;x&gt;</code></pre>');
  });
});

test('a quiz explains right answers and gives nothing away for wrong ones', () => {
  const chapter = { quiz: [{ answer: 1, why: 'Because `x`' }, { answer: 0, why: 'Second' }] };
  assert.deepEqual(gradeQuiz(chapter, [1, 2]), { passed: false, results: [{ correct: true, why: 'Because <code>x</code>' }, { correct: false, why: '' }] });
  assert.equal(gradeQuiz(chapter, [1, 0]).passed, true);
});

describe('saved progress', () => {
  const open = () => { const saves = []; return { saves, store: makeStore(structuredClone(EMPTY), (s) => saves.push(structuredClone(s))) }; };
  test('starts empty and saves each change', () => {
    const { store, saves } = open();
    assert.equal(store.isEmpty, true);
    store.visit('a/b');
    store.visit('a/b');
    assert.equal(saves.length, 1);
    store.saveDraft('a/b', 'code');
    store.finish('a/b');
    assert.deepEqual([store.isEmpty, store.last, store.draft('a/b'), store.isDone('a/b')], [false, 'a/b', 'code', true]);
  });
  test('finishing twice keeps the first date', () => {
    const { store, saves } = open();
    store.finish('a');
    const first = saves[0].done.a;
    store.finish('a');
    assert.equal(saves[1].done.a, first);
  });
  test('built-in names are not mistaken for progress', () => {
    const { store } = open();
    assert.deepEqual([store.isDone('constructor'), store.draft('toString')], [false, null]);
  });
});

describe('lesson format', () => {
  const sources = { general: [], chapters: {} };
  const code = { 'one/first': { language: 'x', starter: 'a\n', solution: 'b\n', tests: '#[test] fn t() {}\n' } };
  const text = '# One\nSummary\n\n## first | First\nProse\n```text\n## not a lesson\n```\n\n### Task\n- Do it\n\n### Require\n!x+ => No x\ny => Has y\n\n## Recap\n- r\n\n## Quiz\n? Q\nmore\n( ) no\n(x) yes\n= why\n';
  const addToLesson = (lesson, { tests }) => ({ tests: tests?.trimEnd() ?? null });
  const parse = (t = text, puzzles = code) => parseCourse({ files: [{ file: '01-one.md', text: t }], sources, puzzles }, addToLesson);
  test('reads a chapter', () => {
    const { chapters: [c], steps, byId } = parse();
    const l = byId.get('one/first');
    assert.deepEqual([c.title, c.summary, c.slug, c.number, c.recap], ['One', 'Summary', 'one', 1, '- r']);
    assert.deepEqual([l.title, l.starter, l.tests, l.output, l.hint], ['First', 'a\n', '#[test] fn t() {}', null, '']);
    assert.match(l.prose, /## not a lesson/);
    assert.deepEqual(l.require.map((r) => [r.forbid, r.regex.source, r.message]), [[true, 'x+', 'No x'], [false, 'y', 'Has y']]);
    assert.deepEqual(c.quiz, [{ text: 'Q\nmore', options: ['no', 'yes'], answer: 1, why: 'why' }]);
    assert.deepEqual(steps.map((s) => s.url), ['/learn/one/first', '/learn/one/quiz']);
  });
  test('refuses incomplete lessons', () => {
    assert.throws(() => parse(text, {}), /one\/first: the lesson is incomplete\. Missing or empty: puzzles\/one\/first\/starter, puzzles\/one\/first\/solution/);
    const picky = () => { throw new Error('no tests'); };
    assert.throws(() => parseCourse({ files: [{ file: '01-one.md', text }], sources, puzzles: code }, picky), /no tests/);
    assert.throws(() => parse(text.replace('(x)', '( )')), /no answer/);
  });
});

describe('lesson files', () => {
  const base = '# One\n\n## a | A\n\n### Task\n- Do\n';
  const parse = (text, file = '01-one.md') => parseCourse({ files: [{ file, text }], sources: {}, puzzles: { [`${file.slice(3, -3)}/a`]: { language: 'x', starter: 'a', solution: 'b' } } });
  const quiz = (text) => parse(`${base}\n## Quiz\n${text}`).chapters[0].quiz;
  test('a title may have a |, and a chapter any name', () => {
    assert.equal(parse(base.replace('| A', '| The `||` operator')).lessons[0].title, 'The `||` operator');
    assert.deepEqual(parse(base, '01-constructor.md').chapters[0].sources, []);
  });
  test('a pattern may have a =>', () => {
    const [rule] = parse(`${base}\n### Require\n!\\(\\) => \\{ => No arrow function`).lessons[0].require;
    assert.deepEqual([rule.pattern, rule.forbid, rule.message, rule.regex.test('() => {')], ['!\\(\\) => \\{', true, 'No arrow function', true]);
  });
  test('a quiz question may have code that looks like answers, and a long explanation', () => {
    assert.deepEqual(quiz('? What is it?\n```js\n? a\n= b\n(x) c\n```\n( ) no\n(x) yes\n\n= One\nand two.\n\n? Next\n(x) a\n'), [
      { text: 'What is it?\n```js\n? a\n= b\n(x) c\n```', options: ['no', 'yes'], answer: 1, why: 'One and two.' },
      { text: 'Next', options: ['a'], answer: 0, why: '' },
    ]);
  });
  test('nothing in a quiz gets lost or ends up in the wrong place', () => {
    assert.throws(() => quiz('Hello\n? Q\n(x) a'), /"Hello" comes before the first question/);
    assert.throws(() => quiz('? Q\n(x) a\n() b'), /"\(\) b" has to look like/);
    assert.throws(() => quiz('? Q\n(x) a long\nanswer'), /"answer" comes after an answer/);
  });
});

test('a playground needs a way to run code, in a language of the course', () => {
  const settings = { id: 'a', name: 'A', languages: { js: {} }, check() {}, playground: { language: 'js', starter: '' } };
  assert.throws(() => defineCourse(settings), /needs the setting "run"/);
  assert.throws(() => defineCourse({ ...settings, run() {}, playground: { language: 'javascript' } }), /has the language "javascript"/);
  assert.ok(defineCourse({ ...settings, run() {} }));
});
