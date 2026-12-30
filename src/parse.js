// Parses the lesson files. The format is documented in README.md.
// Every mistake that would leave something out of the course stops the build, and says where it is.

/** Split on heading lines, ignoring anything inside ``` fences. */
function split(text, prefix) {
  const parts = [{ head: null, body: [] }];
  let fenced = false;
  for (const line of text.split('\n')) {
    if (line.startsWith('```')) fenced = !fenced;
    if (!fenced && line.startsWith(prefix)) parts.push({ head: line.slice(prefix.length).trim(), body: [] });
    else parts.at(-1).body.push(line);
  }
  if (fenced) throw new Error('a code block has no ``` at its end');
  return parts.map((p) => ({ head: p.head, body: p.body.join('\n').trim() }));
}
const unfence = (s) => s.replace(/^```\w*\n/, '').replace(/\n?```$/, '');

/** Names are part of an address and of a learner's saved progress, so they have to be simple. */
function checkSlug(slug, taken) {
  if (!/^[\p{L}\p{N}][\p{L}\p{M}\p{N}_-]*$/u.test(slug)) throw new Error(`the name "${slug}" has to start with a letter or a number, and may only have letters, numbers, - and _`);
  if (taken.has(slug)) throw new Error(`the name "${slug}" is used twice`);
  taken.add(slug);
}

/** Sections by their name in small letters. A second one with the same name would never be shown. */
function byName(sections) {
  const found = new Map();
  for (const { head, body } of sections) {
    if (found.has(head.toLowerCase())) throw new Error(`there are two sections called "${head}"`);
    found.set(head.toLowerCase(), body);
  }
  return found;
}

function parseQuiz(body) {
  const quiz = [];
  let q; // the question that is being read
  let fenced = false;
  for (const line of body.split('\n')) {
    const code = fenced || line.startsWith('```'); // nothing in a code block is an answer or a new question
    if (line.startsWith('```')) fenced = !fenced;
    const option = !code && line.match(/^\(( |x)\) (.*)$/);
    if (!code && line.startsWith('? ')) quiz.push(q = { text: line.slice(2), options: [], answer: -1, why: '', right: 0 });
    else if (!q) { if (line.trim()) throw new Error(`"${line}" comes before the first question of the quiz. Questions start with "? "`); }
    else if (option) {
      if (option[1] === 'x') { q.answer = q.options.length; q.right++; }
      q.options.push(option[2]);
    } else if (!code && line.startsWith('= ')) q.why += (q.why && ' ') + line.slice(2);
    else if (!code && /^\([xX ]?\)/.test(line)) throw new Error(`"${line}" has to look like "(x) right answer" or "( ) wrong answer"`);
    else if (!q.options.length) q.text += `\n${line}`;
    else if (!line.trim()) continue;
    else if (q.why && !code) q.why += ` ${line.trim()}`;
    else throw new Error(`"${line}" comes after an answer. An answer is one line, and "= " starts the explanation`);
  }
  if (!quiz.length) throw new Error('the quiz has no questions. Each starts with "? "');
  return quiz.map(({ right, ...question }) => {
    const text = question.text.trim();
    if (right !== 1) throw new Error(`the quiz question "${text.split('\n')[0]}" needs one right answer, with (x), and has ${right || 'no answer'}`);
    return { ...question, text };
  });
}

/** `### Require`: one "pattern => message" per line. The pattern may contain => too. */
function parseRule(line) {
  const at = line.lastIndexOf(' => ');
  if (at < 1) throw new Error(`"${line}" under "### Require" has to look like "pattern => message"`);
  const pattern = line.slice(0, at);
  const forbid = pattern.startsWith('!');
  let regex;
  try { regex = new RegExp(forbid ? pattern.slice(1) : pattern); } catch (e) { throw new Error(`"${line}" under "### Require": ${e.message}`); }
  return { pattern, forbid, regex, message: line.slice(at + 4) };
}

const SECTIONS = ['task', 'output', 'require', 'hint'];

function parseLesson(head, body, chapter, puzzles, addToLesson) {
  const [, slug, title] = head.match(/^([^|]*?)\s*\|\s*(.+)$/) ?? []; // the title may have a | too
  if (!slug) throw new Error(`"## ${head}" has to look like "## name | Title"`);
  const id = `${chapter.slug}/${slug}`;
  try {
    const [prose, ...sections] = split(body, '### ');
    for (const { head: name } of sections) if (!SECTIONS.includes(name.toLowerCase())) throw new Error(`there is no section "### ${name}", only Task, Output, Require and Hint`);
    const found = byName(sections);
    const get = (name) => found.get(name) ?? null;
    const { language, starter, solution, ...files } = puzzles[id] ?? {};
    const missing = [!get('task') && '"### Task"', !starter && `puzzles/${id}/starter`, !solution && `puzzles/${id}/solution`].filter(Boolean);
    if (missing.length) throw new Error(`the lesson is incomplete. Missing or empty: ${missing.join(', ')}`);
    const lesson = {
      id, slug, title, chapter, prose: prose.body,
      task: get('task'),
      language, starter, solution,
      output: get('output') === null ? null : unfence(get('output')),
      hint: get('hint') ?? '',
      require: (get('require') ?? '').split('\n').filter(Boolean).map(parseRule),
    };
    return Object.assign(lesson, addToLesson?.(lesson, files));
  } catch (e) { throw Object.assign(e, { message: `${id}: ${e.message}` }); }
}

function parseChapter({ file, text }, i, { chapters: links = {}, parts: groups = [] }, puzzles, addToLesson, taken) {
  const [before, top, second] = split(text, '# ');
  if (!top || before.body) throw new Error('the file has to start with "# " and the title of the chapter');
  if (second) throw new Error(`"# ${second.head}" is a second title. A file is one chapter, and its lessons start with "## "`);
  const slug = file.replace(/^\d+-|\.md$/g, '');
  checkSlug(slug, taken);
  const [intro, ...parts] = split(top.body, '## ');
  const chapter = { number: i + 1, slug, title: top.head, summary: intro.body, quiz: [] };
  chapter.sources = Object.hasOwn(links, slug) ? links[slug] : [];
  chapter.part = groups.find((p) => p.first === slug) ?? null; // set on the first chapter of a part
  const isLesson = (p) => !['Quiz', 'Recap'].includes(p.head);
  const extra = byName(parts.filter((p) => !isLesson(p)));
  chapter.lessons = parts.filter(isLesson).map((p) => parseLesson(p.head, p.body, chapter, puzzles, addToLesson));
  const names = new Set(['quiz']); // the address of the chapter's own quiz
  for (const l of chapter.lessons) checkSlug(l.slug, names);
  chapter.recap = extra.get('recap') ?? '';
  if (extra.has('quiz')) chapter.quiz = parseQuiz(extra.get('quiz'));
  if (!chapter.lessons.length && !extra.has('quiz')) throw new Error('the chapter has no lessons. Each starts with "## name | Title"');
  return chapter;
}

/** course/sources.json. A wrong name would hide its links, and a wrong shape would break the pages that show them. */
function checkSources({ general = [], chapters: links = {}, parts = [] }, chapters) {
  const known = (slug) => { if (!chapters.some((c) => c.slug === slug)) throw new Error(`course/sources.json: there is no chapter "${slug}"`); };
  const need = (ok, name, shape) => { if (!ok) throw new Error(`course/sources.json: "${name}" has to look like ${shape}`); };
  const text = (...values) => values.every((v) => v && typeof v === 'string');
  need(Array.isArray(general) && general.every((s) => text(s?.title, s?.url)), 'general', '[{ "title": "…", "url": "…" }]');
  for (const [slug, list] of Object.entries(links)) {
    known(slug);
    need(Array.isArray(list) && list.every((s) => Array.isArray(s) && s.length === 2 && text(...s)), slug, '[["title", "url"]]');
  }
  need(Array.isArray(parts) && parts.every((p) => text(p?.first, p?.title)), 'parts', '[{ "first": "chapter", "title": "…" }]');
  for (const { first } of parts) known(first);
}

/**
 * `files` is a list of { file, text } in course order.
 * `puzzles` maps a lesson id to { language, starter, solution } and the text of any other files in its folder.
 * `addToLesson(lesson, files)` may turn those other files into more fields of the lesson, or refuse it with an error.
 */
export function parseCourse({ files, sources, puzzles }, addToLesson) {
  if (!files.length) throw new Error('The folder course/ has no chapters, such as 01-intro.md');
  const taken = new Set();
  const chapters = files.map((f, i) => {
    try { return parseChapter(f, i, sources, puzzles, addToLesson, taken); } catch (e) { throw Object.assign(e, { message: `course/${f.file}: ${e.message}` }); }
  });
  const lessons = chapters.flatMap((c) => c.lessons);
  checkSources(sources, chapters);
  const lost = Object.keys(puzzles).filter((id) => !lessons.some((l) => l.id === id));
  if (lost.length) throw new Error(`No lesson in course/ uses puzzles/${lost.join(', puzzles/')}`);
  // One linear path through the course: lessons, then each chapter's quiz.
  const steps = chapters.flatMap((c) => [
    ...c.lessons.map((l) => ({ id: l.id, url: `/learn/${l.id}`, title: l.title })),
    ...(c.quiz.length ? [{ id: `${c.slug}/quiz`, url: `/learn/${c.slug}/quiz`, title: `${c.title} quiz` }] : []),
  ]);
  return { sources: sources.general ?? [], chapters, lessons, steps, byId: new Map(lessons.map((l) => [l.id, l])) };
}
