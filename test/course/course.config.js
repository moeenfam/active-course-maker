// A course for the tests that uses every setting. Its language has two words: `print` shows a text, and `boom` breaks.
import { defineCourse, esc } from '../../src/index.js';

const MARK = /^--- (\w+\.toy)$/;
const project = {
  main: 'main.toy',
  folder: 'src',
  example: 'more.toy',
  split(text) {
    const files = new Map([['main.toy', []]]);
    let lines = files.get('main.toy');
    for (const line of text.split('\n')) {
      const [, name] = line.match(MARK) ?? [];
      if (name) files.set(name, lines = []); else lines.push(line);
    }
    return new Map([...files].map(([name, list]) => [name, list.join('\n')]));
  },
  join: (files) => [...files].map(([name, text]) => (name === 'main.toy' ? text : `--- ${name}\n${text}`)).join('\n'),
  used: (text) => new Set(['main.toy', ...[...text.matchAll(/^use (\w+)/gm)].map((m) => `${m[1]}.toy`)]),
  checkName(typed, { files, current }) {
    const name = `${typed.trim().replace(/\.toy$/, '')}.toy`;
    if (typed === 'quote"') return { name: 'quote".toy', problem: '' };
    return { name, problem: files.has(name) && name !== current ? 'There is already such a file.' : '' };
  },
};

function run({ code, tell }) {
  tell('Working…');
  if (code.includes('boom')) throw new Error('The runner is away.');
  const lines = code.split('\n');
  const wrong = lines.findIndex((l) => l === 'oops');
  if (wrong >= 0) return { stage: 'compile', diagnostics: [{ level: 'error', line: wrong + 1, code: 'E"><img id=inj src=x>', rendered: 'What is <oops>?' }] };
  return { stage: 'run', stderr: null, stdout: lines.filter((l) => l.startsWith('print ')).map((l) => l.slice(6)).join('\n') }; // as little as a course may answer
}

export default defineCourse({
  id: 'toy',
  name: 'Toy',
  languages: { toy: { file: 'main.toy', label: 'Toy code', comment: '#', indent: 2 } },
  highlight: (code) => esc(code).replace(/^print/gm, '<span class="t-keyword">print</span>'),
  share: { url: 'https://toy.example/toy/', text: 'A toy' },
  pages: { search: { download: ['Downloads in Toy', 'How "Toy" gets files.'] }, footer: '<p>The end</p>', css: 'h1 { color: red; }', facts: { isAccessibleForFree: true } },
  project,
  playground: { language: 'toy', starter: 'print play\n' },
  run,
  check({ lesson, code, tell }) {
    const result = run({ code, tell });
    const ok = result.stdout === lesson.output;
    return { passed: ok, checks: [{ label: 'Prints the text', ok, expected: lesson.output, actual: result.stdout }], run: result };
  },
  explain: (code) => `<p>About ${esc(code)}</p>`,
  onLesson() { if (globalThis.broken) throw new Error('A mistake in onLesson'); },
  counter: { code: 'toy-site', host: 'toy.example', path: '/toy', failure: 'runner-away' },
});
