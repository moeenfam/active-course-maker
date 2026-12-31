// The settings of a course, with everything a course may leave out filled in. README.md describes each one.
import { esc } from './text.js';

const TEXTS = {
  ready: '', // next to the buttons, before anything was run
  running: 'Running…',
  checking: 'Checking…',
  idle: 'Press Check to test your code against the task.',
  idlePlayground: 'Press Run to run your code.',
  passed: 'Lesson complete.',
  failed: 'Could not run', // when `run` or `check` throws an error
  noscript: 'This interactive course needs JavaScript.',
};

/** For a course without its own icon. Browsers would otherwise ask for a favicon.ico that isn't there. */
const icon = (color) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 32 32"><rect width="32" height="32" rx="7" fill="${esc(color)}"/><path d="M12 9l-7 7 7 7M20 9l7 7-7 7" fill="none" stroke="#fff" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"/></svg>\n`;

export function defineCourse(settings) {
  for (const needed of ['id', 'name', 'languages', 'check']) if (!settings[needed]) throw new Error(`The course settings need "${needed}"`);
  const { share, playground, languages, pages } = settings;
  if (playground && !settings.run) throw new Error('"playground" needs the setting "run"');
  if (playground && !Object.hasOwn(languages, playground.language)) throw new Error(`"playground" has the language "${playground.language}", which is not one of the "languages"`);
  if (share && !(/^https:\/\/.+\/$/.test(share.url) && share.text)) throw new Error('"share" needs a "text", and a "url" that starts with https:// and ends with /');
  if (pages && !share) throw new Error('"pages" needs the setting "share", for the address of the course');
  return {
    title: settings.name,
    description: '',
    theme: {},
    logo: '',
    favicon: icon(settings.theme?.accent ?? '#5b9dff'),
    highlight: esc,
    project: null,
    playground: null,
    counter: null,
    share: null,
    ...settings,
    pages: pages ? { name: settings.name, search: {}, intro: '', footer: '', css: '', facts: {}, ...pages } : null,
    storageKey: `${settings.id}-progress`,
    home: { heading: esc(settings.name), intro: () => '', underButtons: '', sections: () => '', sourcesTitle: 'Read more', sourcesIntro: '', note: () => '', ...settings.home },
    bar: { brand: esc(settings.name), extra: '', ...settings.bar },
    texts: { ...TEXTS, ...settings.texts },
    security: { connect: [], script: [], worker: [], ...settings.security },
  };
}
