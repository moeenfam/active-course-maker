// Every screen of the site. A view is { title, cls, body }; app.js puts it into the page.
import { inline, markdown as render } from './markdown.js';
import { esc } from './text.js';

const tick = '<svg class="tick" viewBox="0 0 20 20" aria-hidden="true"><path d="M4 10.5l4 4 8-9"/></svg>';
/** Ticks the current step in the menu, for a page that is already drawn. */
export const tickCurrent = () => { const at = document.querySelector('.menu [aria-current] .mark'); if (at) at.outerHTML = mark(true); };
const mark = (done) => `<span class="mark${done ? ' done' : ''}">${done ? `${tick}<span class="sr">Done</span>` : ''}</span>`;

const outside = (url, title) => `<a href="${esc(url)}" target="_blank" rel="noreferrer">${esc(title)}</a>`;
const readMore = (chapter) => (chapter.sources.length
  ? `<section class="more"><h2>Read more</h2><ul>${chapter.sources.map(([t, u]) => `<li>${outside(u, t)}</li>`).join('')}</ul></section>` : '');

/** The views of one course, made from its settings. */
export function createViews(settings) {
  const { home, bar, texts, highlight, project, playground } = settings;
  const markdown = (text) => render(text, highlight);
  const recap = (chapter, title) => (chapter.recap ? `<section class="recap"><h2>${title}</h2>${markdown(chapter.recap)}</section>` : '');

  function homeView({ course, store, counted = false }) {
    const note = home.note({ counted });
    const total = course.steps.length;
    const done = course.steps.filter((s) => store.isDone(s.id)).length;
    const last = course.steps.find((s) => s.id === store.last);
    const next = last && !store.isDone(last.id) ? last : course.steps.find((s) => !store.isDone(s.id));
    const started = done > 0 || last;
    const target = next ?? course.steps[0];
    return {
      title: settings.title, cls: 'home', body: `
<header class="hero"><div class="wrap">
  <div>
    <h1>${home.heading}</h1>
    <p>${home.intro(course)}</p>
    <p class="actions"><a class="button" href="#${target.url}">${next ? (started ? 'Continue' : 'Start the course') : 'Review from the start'}</a>${playground ? '\n    <a class="button quiet" href="#/playground">Open the playground</a>' : ''}</p>
    ${started ? `<p class="where">${next ? `Next: ${esc(target.title)}` : 'You have finished the whole course.'}</p>
    <div class="meter"><progress max="${total}" value="${done}" aria-label="Course progress"></progress><span>${done} of ${total} steps done</span></div>` : ''}
    ${home.underButtons}${store.isEmpty ? '<p class="where"><button type="button" class="text" id="move-in">Continue from another browser</button></p>' : ''}
  </div>
  ${settings.logo}
</div></header>
<main class="wrap chapters">
${course.chapters.map((c) => {
    const steps = course.steps.filter((s) => s.id.startsWith(`${c.slug}/`));
    const n = steps.filter((s) => store.isDone(s.id)).length;
    const part = c.part ? `<header class="part"><h2>${esc(c.part.title)}</h2><p>${esc(c.part.about)}</p></header>\n` : '';
    return `${part}<section class="chapter" id="chapter-${c.slug}">
  <div class="about"><span class="num" aria-hidden="true">${c.number}</span><div><h2>${esc(c.title)}</h2><p>${inline(c.summary)}</p><p class="count">${n} of ${steps.length} done</p></div></div>
  <ol>${steps.map((s) => `<li><a href="#${s.url}">${mark(store.isDone(s.id))}<span>${esc(s.id.endsWith('/quiz') ? 'Quiz' : s.title)}</span></a></li>`).join('')}</ol>
</section>`;
  }).join('\n')}
${settings.pages ? `<section class="sources" id="read"><h2>Only want to read?</h2>
<p>Each chapter is also a normal page, without the editor.</p>
<ul>${course.chapters.map((c) => `<li><a href="${encodeURIComponent(c.slug)}/">${c.number}. ${esc(c.title)}</a></li>`).join('')}</ul></section>
` : ''}${home.sections(course)}${course.sources.length ? `<section class="sources" id="sources"><h2>${home.sourcesTitle}</h2>
<p>${home.sourcesIntro}</p>
<ul>${course.sources.map((r) => `<li>${outside(r.url, r.title)}${r.about ? `<p>${esc(r.about)}</p>` : ''}</li>`).join('')}</ul></section>
` : ''}<section class="sources" id="your-progress"><h2>Your progress</h2>
<p>${store.isEmpty ? 'Already started in another browser? Download your progress there, then upload the file here.' : 'Your finished steps and code are saved only in this browser. To continue in another one, download your progress here, then upload the file there.'}</p>
<p class="actions">${store.isEmpty ? '' : '<button type="button" class="button ghost" id="download">Download progress</button>'}
<button type="button" class="button ghost" id="upload">Upload progress</button>
${store.isEmpty ? '' : '<button type="button" class="button ghost" id="forget">Reset progress</button>'}</p>
<input type="file" id="upload-file" accept=".json,application/json" aria-label="Progress file" hidden>
<p id="moved" role="status"></p></section>
<dialog id="upload-dialog" aria-labelledby="upload-title" aria-describedby="upload-about"><form method="dialog"><h2 id="upload-title">Add this progress?</h2><button class="text">Cancel</button></form>
<p id="upload-about"></p>
<p class="actions"><button type="button" class="button" id="upload-yes">Add progress</button></p></dialog>
${store.isEmpty ? '' : `<dialog id="forget-dialog" aria-labelledby="forget-title" aria-describedby="forget-about"><form method="dialog"><h2 id="forget-title">Reset all progress?</h2><button class="text">Cancel</button></form>
<p id="forget-about">This erases your ${done} finished ${done === 1 ? 'step' : 'steps'} and all the code you have written here. It can't be undone.</p>
<p><button type="button" class="button" id="forget-yes">Erase my progress</button></p></dialog>`}
${note ? `<p class="site-note">${note}</p>` : ''}
</main>`,
    };
  }

  function topBar({ course, store, chapter, current }) {
    const steps = course.steps.filter((s) => s.id.startsWith(`${chapter.slug}/`));
    return `<header class="bar">
  <a class="brand" href="#/">${bar.brand}</a>${bar.extra}
  <details class="menu"><summary>${chapter.number}.${steps.findIndex((s) => s.id === current) + 1}: ${esc(chapter.title)}</summary>
    <nav aria-label="Lessons in this chapter"><ol>${steps.map((s) => `<li><a href="#${s.url}"${s.id === current ? ' aria-current="page"' : ''}>${mark(store.isDone(s.id))}<span>${esc(s.id.endsWith('/quiz') ? 'Quiz' : s.title)}</span></a></li>`).join('')}</ol>
    <a class="all" href="#/#${chapter.slug}">All chapters</a></nav>
  </details>
  ${playground ? '<a class="play" href="#/playground">Playground</a>' : ''}
</header>`;
  }

  function footer(course, id, done) {
    const i = course.steps.findIndex((s) => s.id === id);
    const [prev, next] = [course.steps[i - 1], course.steps[i + 1]];
    return `<footer class="foot">
  ${prev ? `<a class="button ghost" href="#${prev.url}">Back</a>` : '<span></span>'}
  <span class="step">Step ${i + 1} of ${course.steps.length}</span>
  <a class="button ${done ? '' : 'ghost'}" id="next" href="${next ? `#${next.url}` : '#/'}">${next ? 'Next' : 'Finish'}</a>
</footer>`;
  }

  /** The playground may always have more files. A lesson has them if it starts with more than one. */
  const hasFiles = (lesson) => Boolean(project) && (!lesson || project.split(lesson.starter).size > 1);

  const ide = ({ code, lesson }) => {
    const several = hasFiles(lesson);
    const id = lesson ? lesson.language : playground.language;
    const language = settings.languages[id];
    const main = several ? project.split(code).get(project.main) : code;
    const lines = main.split('\n').length;
    return `<section class="ide" aria-label="Code editor">
  <div class="tools"><span class="file" id="file">${esc(language.file)}</span><span id="saved" role="status"></span>
    <button type="button" class="text" id="reset">Reset</button>
    ${lesson ? '<button type="button" class="text" id="solution">Solution</button>' : ''}</div>
  <div class="desk">
  ${several ? `<nav class="files" aria-label="Files"><p>${esc(project.folder)}</p><ul id="files"></ul>
    <div class="file-actions"><button type="button" class="text" id="new-file">New file</button>
    <button type="button" class="text" id="rename-file">Rename</button>
    <button type="button" class="text" id="delete-file">Delete</button></div></nav>` : ''}
  <div class="editor" id="editor" data-lesson="${lesson ? esc(lesson.id) : 'playground'}"${several ? ` data-project="${esc(code)}"` : ''}>
    <pre class="gutter" id="gutter" aria-hidden="true">${Array.from({ length: lines }, (_, i) => `<span>${i + 1}</span>`).join('')}</pre>
    <div class="layers"><pre id="paint" aria-hidden="true">${highlight(main, id)}\n</pre><textarea id="code" spellcheck="false" autocapitalize="off" autocomplete="off" autocorrect="off" wrap="off" aria-label="${esc(language.label)}" aria-describedby="keys">\n${esc(main)}</textarea></div>
  </div>
  </div>
  <p class="sr" id="keys">Tab indents. Press Escape and then Tab to leave the editor.</p>
  <div class="runbar">
    ${settings.run ? `<button type="button" class="button ${lesson ? 'ghost' : ''}" id="run" title="Command or Control + Enter">Run</button>` : ''}
    ${lesson ? `<button type="button" class="button" id="check" title="Command or Control + ${settings.run ? 'Shift + ' : ''}Enter">Check</button>` : ''}
    <span id="status" role="status">${esc(texts.ready)}</span>
  </div>
  <div class="result" id="result" tabindex="0" aria-label="Result"><p class="idle">${lesson ? texts.idle : texts.idlePlayground}</p></div>
</section>
<dialog id="dialog" aria-labelledby="dialog-title"><form method="dialog"><h2 id="dialog-title"></h2><button class="text">Close</button></form><div id="dialog-body"></div><p id="dialog-actions"></p></dialog>`;
  };

  function lessonView({ course, store, lesson }) {
    const code = store.draft(lesson.id) ?? lesson.starter;
    const oneOfMany = hasFiles(lesson) && project.split(code).size === 1;
    const done = store.isDone(lesson.id);
    return {
      title: `${lesson.title} | ${settings.name}`, cls: 'work', body: `
${topBar({ course, store, chapter: lesson.chapter, current: lesson.id })}
<main class="split">
  <article class="read" tabindex="0" aria-label="Lesson">
    <h1>${esc(lesson.title)}</h1>
    ${markdown(lesson.prose)}
    <section class="task"><h2>Your task</h2>${oneOfMany ? '<p class="aside">All your code here is in one file, which also works. To get the separate files, press Reset. It replaces your code.</p>' : ''}${markdown(lesson.task)}
    ${lesson.output !== null ? `<details open><summary>Expected output</summary><pre class="code" tabindex="0"><code>${esc(lesson.output)}</code></pre></details>` : ''}
    ${lesson.hint ? `<details><summary>Show a hint</summary>${markdown(lesson.hint)}</details>` : ''}</section>
    ${!lesson.chapter.quiz.length && lesson === lesson.chapter.lessons.at(-1) ? recap(lesson.chapter, 'Where to go next') : ''}
    ${readMore(lesson.chapter)}
  </article>
  ${ide({ code, lesson })}
</main>
${footer(course, lesson.id, done)}`,
    };
  }

  function quizView({ course, store, chapter }) {
    const id = `${chapter.slug}/quiz`;
    return {
      title: `${chapter.title} quiz | ${settings.name}`, cls: 'quiz', body: `
${topBar({ course, store, chapter, current: id })}
<main class="narrow">
  <h1>Quiz: ${esc(chapter.title)}</h1>
  ${recap(chapter, 'What you learned')}
  <form id="quiz" data-chapter="${chapter.slug}">
  ${chapter.quiz.map((q, i) => `<fieldset data-q="${i}"><legend>${markdown(q.text)}</legend>
    ${q.options.map((o, j) => `<label><input type="radio" name="q${i}" value="${j}" required><span>${inline(o)}</span></label>`).join('')}
    <div class="why" role="status"></div></fieldset>`).join('')}
  <p class="actions"><button class="button">Check answers</button> <span id="score" role="status"></span></p>
  </form>
  ${readMore(chapter)}
</main>
${footer(course, id, store.isDone(id))}`,
    };
  }

  function playgroundView({ store }) {
    return {
      title: `Playground | ${settings.name}`, cls: 'work solo', body: `
<header class="bar"><a class="brand" href="#/">${bar.brand}</a><h1>Playground</h1></header>
<main class="split">${ide({ code: store.draft('playground') ?? playground.starter, lesson: null })}</main>`,
    };
  }

  const errorView = (message) => ({
    title: `${message} | ${settings.name}`, cls: 'quiz',
    body: `<header class="bar"><a class="brand" href="#/">${bar.brand}</a></header><main class="narrow"><h1>${esc(message)}</h1><p><a href="#/">Go to the course overview</a></p></main>`,
  });

  return { homeView, lessonView, quizView, playgroundView, errorView };
}
