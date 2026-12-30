// Runs a course in the browser: reads it from the page, draws the screen named in the address, saves progress.
import './style.css';
import { parseCourse } from './parse.js';
import { gradeQuiz } from './quiz.js';
import { EMPTY, makeStore } from './state.js';
import { createViews } from './views.js';
import { startIde } from './ide.js';
import { startQuiz } from './quiz-page.js';
import { packProgress, readProgress } from './transfer.js';
import { imageUrl, isCounted } from './counter.js';

/** Call this once, with the settings that `defineCourse` made. */
export function startCourse(settings) {
  const KEY = settings.storageKey;
  const course = parseCourse(JSON.parse(document.getElementById('course-data').textContent), settings.addToLesson);
  const { homeView, lessonView, quizView, playgroundView, errorView } = createViews(settings);
  const counting = isCounted(location.hostname, settings.counter);

  function readSaved() {
    try {
      const s = JSON.parse(localStorage.getItem(KEY)) ?? {};
      const drafts = Object.fromEntries(Object.entries(s.drafts ?? {}).filter(([, code]) => typeof code === 'string'));
      return { done: { ...s.done }, drafts, last: typeof s.last === 'string' ? s.last : null };
    } catch { return structuredClone(EMPTY); }
  }
  const lessonOf = (id) => course.byId.get(id);
  let store = makeStore(readSaved(), write);
  function write(state) { localStorage.setItem(KEY, JSON.stringify(state)); }
  // Another tab may have moved on, so start from what is saved now.
  const fresh = () => { store = makeStore(readSaved(), write); return store; };
  const quietly = (fn) => { try { fn(); } catch { /* storage is full or switched off */ } };

  /** Counts a visit or an event. If it is blocked or fails, nothing else notices. */
  function count(event) {
    if (counting) Object.assign(new Image(), { referrerPolicy: 'no-referrer', src: imageUrl(event, Date.now(), settings.counter) });
  }

  /** Saves a change to a step, and counts its chapter if that started or finished it. */
  function record(id, change) {
    const [slug] = id.split('/');
    const steps = course.steps.filter((s) => s.id.startsWith(`${slug}/`)); // none for the playground page
    const look = () => ({
      started: steps.some((s) => store.isDone(s.id) || store.draft(s.id) !== null),
      finished: steps.length > 0 && steps.every((s) => store.isDone(s.id)),
    });
    fresh();
    const before = look();
    change(store);
    const after = look();
    for (const what of ['started', 'finished']) if (after[what] && !before[what]) count(`chapter-${what}/${slug}`);
  }
  const finish = (id) => quietly(() => record(id, (s) => s.finish(id)));

  /** Waits for the course's own code, and counts the times it could not run or check anything. Some browsers also stop a request when the page is left. */
  let leaving = false;
  addEventListener('pagehide', () => { leaving = true; });
  addEventListener('pageshow', () => { leaving = false; });
  const running = (work) => Promise.resolve().then(work).catch((e) => { if (!leaving && settings.counter?.failure) count(settings.counter.failure); throw e; });

  const api = {
    run: ({ lesson, code, tell }) => running(() => settings.run({ lesson: lessonOf(lesson) ?? null, code, tell })),
    async check({ lesson, code, tell }) {
      // Save before waiting: by the time the answer arrives, the learner may have newer code.
      quietly(() => record(lesson, (s) => s.saveDraft(lesson, code)));
      const result = await running(() => settings.check({ lesson: lessonOf(lesson), code, tell }));
      if (result.passed) finish(lesson);
      return result;
    },
    draft({ lesson, code }) { record(lesson, (s) => s.saveDraft(lesson, code)); return { saved: true }; },
    reset({ lesson }) {
      const starter = lesson === 'playground' ? settings.playground.starter : lessonOf(lesson).starter;
      // Saved rather than deleted, or the chapter would count as started again.
      quietly(() => record(lesson, (s) => s.saveDraft(lesson, starter)));
      return { code: starter };
    },
    solution: ({ lesson }) => ({ code: lessonOf(lesson).solution }),
    quiz({ chapter, answers }) {
      const result = gradeQuiz(course.chapters.find((c) => c.slug === chapter), answers);
      if (result.passed) finish(`${chapter}/quiz`);
      return result;
    },
    explain: ({ code }) => ({ html: settings.explain(code) }),
  };
  const post = async (name, body) => api[name](body);

  const plural = (n, word) => `${n} ${word}${n === 1 ? '' : 's'}`;

  function download() {
    const link = document.createElement('a');
    link.href = URL.createObjectURL(new Blob([packProgress(fresh().all, settings)], { type: 'application/json' }));
    link.download = `${KEY}-${new Date().toLocaleDateString('sv')}.json`; // Swedish dates read 2026-12-25
    link.click();
    setTimeout(() => URL.revokeObjectURL(link.href), 60_000);
  }

  /** Uses a progress file, after asking if there is already progress here. */
  async function upload(file) {
    const tell = (text) => { document.getElementById('moved').textContent = text; };
    const dialog = document.getElementById('upload-dialog');
    const text = await file.text().catch(() => null);
    if (!dialog.isConnected) return; // the learner has left the page, so nothing should change
    let found;
    try {
      if (text === null) throw new Error('Could not read this file. Try choosing it again.');
      found = readProgress(text, course, settings);
    } catch (e) { tell(e.message); return; }
    const add = () => {
      try { fresh().merge(found); } catch { tell('Could not save the progress. This browser may be out of space, or not allow saving.'); return; }
      count('progress-restored');
      show();
      document.getElementById('upload').focus();
      const done = course.steps.filter((s) => store.isDone(s.id)).length;
      // Screen readers only notice a change to text that was already on the page.
      const status = document.getElementById('moved');
      setTimeout(() => { status.textContent = `Progress added. You have now finished ${done} of ${plural(course.steps.length, 'step')}.`; }, 100);
    };
    // Look at what is saved now: another tab may have added progress since this page was drawn.
    if (fresh().isEmpty) { add(); return; }
    const replaced = Object.entries(found.drafts).filter(([id, code]) => (fresh().draft(id) ?? code) !== code).length;
    const date = found.saved ? `, saved on ${found.saved.toLocaleDateString('en-GB', { dateStyle: 'long' })}` : '';
    document.getElementById('upload-about').textContent = `This file has ${plural(Object.keys(found.done).length, 'finished step')}${date}. Everything you have finished here stays finished.${
      replaced ? ` The file has different code in ${plural(replaced, 'place')}, and it will replace the code you have here.` : ''}`;
    document.getElementById('upload-yes').onclick = () => { dialog.close(); add(); };
    dialog.showModal();
  }

  /** The home page's buttons for moving progress to another browser, and for erasing it. */
  function startHome() {
    const input = document.getElementById('upload-file');
    document.getElementById('download')?.addEventListener('click', download);
    document.getElementById('upload').addEventListener('click', () => input.click());
    input.addEventListener('change', async () => {
      const [file] = input.files;
      if (file) await upload(file);
      input.value = ''; // so that the same file can be chosen again
    });
    document.getElementById('move-in')?.addEventListener('click', () => {
      document.getElementById('your-progress').scrollIntoView();
      document.getElementById('upload').focus({ preventScroll: true });
    });
    const dialog = document.getElementById('forget-dialog');
    document.getElementById('forget')?.addEventListener('click', () => dialog.showModal());
    document.getElementById('forget-yes')?.addEventListener('click', () => {
      dialog.close();
      quietly(() => localStorage.removeItem(KEY));
      show();
    });
  }

  /** What follows the # in the address. Browsers write letters such as ü there as %C3%BC. */
  function address() {
    const hash = location.hash.slice(1);
    try { return decodeURIComponent(hash); } catch { return hash; }
  }

  let stop = null;
  let first = true;
  function show() {
    stop?.();
    stop = null;
    fresh();
    const [route, anchor] = (address() || '/').split('#');
    const parts = route.split('/').filter(Boolean);
    const chapter = course.chapters.find((c) => c.slug === parts[1]);
    const lesson = parts[0] === 'learn' && parts.length === 3 ? lessonOf(`${parts[1]}/${parts[2]}`) : undefined;
    const context = { course, store, counted: counting };
    let view;
    let start;
    if (!parts.length) { view = homeView(context); start = startHome; }
    else if (route === '/playground' && settings.playground) { view = playgroundView(context); start = startIde; }
    else if (parts[0] === 'learn' && parts.length === 3 && parts[2] === 'quiz' && chapter?.quiz.length) { view = quizView({ ...context, chapter }); start = startQuiz; }
    else if (lesson) { view = lessonView({ ...context, lesson }); start = startIde; }
    else view = errorView('Page not found');
    if (parts[0] === 'learn' && start) quietly(() => store.visit(`${parts[1]}/${parts[2]}`));
    document.title = view.title;
    document.body.className = view.cls;
    document.body.innerHTML = view.body;
    scrollTo(0, 0);
    if (anchor) (document.getElementById(`chapter-${anchor}`) ?? document.getElementById(anchor))?.scrollIntoView();
    if (start) stop = start({ post, settings, current: lesson });
    // A page load would tell screen readers where they are, so a drawn page has to as well.
    if (!first && !anchor) {
      const title = document.querySelector('h1');
      title.tabIndex = -1;
      title.focus({ preventScroll: true });
    }
    first = false;
    // Last, and on its own, so that a mistake in it can't stop the page.
    try { if (lesson) settings.onLesson?.({ lesson, count: (event) => { if (!leaving) count(event); } }); } catch (e) { reportError(e); }
  }
  // The list of lessons closes like any menu: with a press anywhere else, or with Escape.
  const openMenu = () => document.querySelector('.menu[open]');
  addEventListener('pointerdown', (e) => {
    const menu = openMenu();
    if (menu && !menu.contains(e.target)) menu.open = false;
  });
  addEventListener('keydown', (e) => {
    const menu = openMenu();
    if (e.key !== 'Escape' || !menu) return;
    if (menu.contains(document.activeElement)) menu.querySelector('summary').focus();
    menu.open = false;
  });
  addEventListener('hashchange', show);
  show();
  // One visit per page load, after everything else, so a slow counter can't hold up the page.
  // Browsers may also load a page before anyone asks for it. That only counts once it is shown.
  addEventListener('load', () => {
    if (document.prerendering) document.addEventListener('prerenderingchange', () => count(), { once: true });
    else count();
  });
}
