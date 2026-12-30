// Turns a course into one HTML file for any web host, or serves it while you work on it.
import { createHash } from 'node:crypto';
import { cpSync, existsSync, mkdirSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { build as viteBuild, createServer, preview as vitePreview } from 'vite';
import { counterUrl } from '../src/counter.js';
import { parseCourse } from '../src/parse.js';
import { esc } from '../src/text.js';
import { CONFIG, PICTURE, loadCourse, readCourse } from './course.js';

export { loadCourse, readCourse };

const APP = fileURLToPath(new URL('../src/app.js', import.meta.url));
const KIT = fileURLToPath(new URL('..', import.meta.url));
const ENTRY = 'virtual:course';

/** The code that starts a course: this library, the course's settings and, if it has one, its style.css. */
function entry(root) {
  const from = (file) => JSON.stringify(path.resolve(root, file));
  return {
    name: 'active-course-maker',
    resolveId: (id) => (id === ENTRY ? `\0${ENTRY}` : null),
    load: (id) => (id === `\0${ENTRY}` ? [
      `import { startCourse } from ${JSON.stringify(APP)};`,
      `import settings from ${from(CONFIG)};`,
      existsSync(path.join(root, 'style.css')) ? `import ${from('style.css')};` : '',
      'startCourse(settings);',
    ].join('\n') : null),
  };
}

const kebab = (name) => name.replace(/[A-Z]/g, (c) => `-${c.toLowerCase()}`);
// `html:root` wins over the default colours in `:root`, also while developing, when Vite adds those later.
const themeCss = (theme) => `html:root {\n${Object.entries(theme).map(([name, value]) => `  --${kebab(name)}: ${value};\n`).join('')}}\n`;

/** What social media and chats show with a link to the course. They need full addresses. */
function shareTags(root, { share, title }, description) {
  if (!share) return '';
  const tags = [['og:type', 'website'], ['og:url', share.url], ['og:title', title], ['og:description', description]];
  if (existsSync(path.join(root, 'public', PICTURE))) {
    tags.push(['og:image', new URL(PICTURE, share.url).href], ['og:image:width', 1200], ['og:image:height', 630], ['og:image:alt', `${title}. ${share.text}`]);
  }
  return `${tags.map(([name, value]) => `\n<meta property="${name}" content="${esc(value)}">`).join('')}\n<meta name="twitter:card" content="summary_large_image">`;
}

function page({ root, settings, source, course, policy, css, scripts }) {
  const description = typeof settings.description === 'function' ? settings.description(course) : settings.description;
  const data = JSON.stringify(source).replaceAll('<', '\\u003c');
  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">${policy ? `\n<meta http-equiv="Content-Security-Policy" content="${policy}">` : ''}
<title>${esc(settings.title)}</title>
<meta name="description" content="${esc(description)}">${shareTags(root, settings, description)}
<link rel="icon" type="image/svg+xml" href="favicon.svg">
<style>
${css}${themeCss(settings.theme)}</style>
</head>
<body>
<noscript><p style="padding:24px">${settings.texts.noscript}</p></noscript>
<script type="application/json" id="course-data">${data}</script>
${scripts}
</body>
</html>
`;
}

/** The finished page, as text. */
export async function buildPage(root) {
  const { settings, source, course } = await loadCourse(root); // also stops the build if a lesson is incomplete
  const { output } = await viteBuild({
    root, configFile: false, logLevel: 'warn', publicDir: false, plugins: [entry(root)],
    build: {
      write: false, minify: false, cssCodeSplit: false, modulePreload: false, target: 'es2024',
      assetsInlineLimit: () => true, // images and fonts of style.css go into the page
      rolldownOptions: {
        input: ENTRY, output: { format: 'iife', codeSplitting: false }, checks: { emptyImportMeta: false },
        cwd: realpathSync(root), // the page names the files its code comes from, and that should not start with the folders of this computer
      },
    },
  });
  const scripts = output.filter((f) => f.type === 'chunk');
  if (scripts.length !== 1) throw new Error('The page has to fit in one script');
  const script = scripts[0].code;
  if (/<\/script|<!--/i.test(script)) throw new Error('The script contains text that would end it early');
  const loose = output.filter((f) => f.type === 'asset' && !f.fileName.endsWith('.css'));
  if (loose.length) throw new Error(`These files can't be put into the page: ${loose.map((f) => f.fileName).join(', ')}. Put them in public/ instead`);
  const css = output.filter((f) => f.fileName.endsWith('.css')).map((f) => f.source).join('\n').replace(/\/\*\$vite\$:\d+\*\/\s*$/, ''); // a mark that Vite leaves behind
  const { security } = settings;
  const only = (name, list) => (list.length ? `${name} ${list.join(' ')}; ` : '');
  const policy = `default-src 'none'; ${only('script-src', [`'sha256-${createHash('sha256').update(script).digest('base64')}'`, ...security.script])}${only('worker-src', security.worker)
  }style-src 'unsafe-inline'; img-src ${["'self'", (css + script).includes('data:image/') && 'data:', counterUrl(settings.counter)].filter(Boolean).join(' ')}; ${css.includes('data:font/') ? 'font-src data:; ' : ''}${only('connect-src', security.connect)}base-uri 'none'; form-action 'none'`;
  return page({ root, settings, source, course, policy, css, scripts: `<script>${script}</script>` });
}

/** Writes the page to dist/, with the icon and everything in public/. */
export async function build(root) {
  const html = await buildPage(root);
  const { settings } = await loadCourse(root);
  const dist = path.join(root, 'dist');
  rmSync(dist, { recursive: true, force: true });
  mkdirSync(dist, { recursive: true });
  if (existsSync(path.join(root, 'public'))) cpSync(path.join(root, 'public'), dist, { recursive: true });
  writeFileSync(path.join(dist, 'favicon.svg'), settings.favicon);
  writeFileSync(path.join(dist, '.nojekyll'), ''); // tells GitHub Pages to publish the files as they are
  writeFileSync(path.join(dist, 'index.html'), html);
  return { file: path.join(dist, 'index.html'), size: Buffer.byteLength(html) };
}

/** Like the rules of the finished page, but with room for Vite. A service that `security` leaves out is refused here too. */
const devPolicy = ({ security, counter }) => ["default-src 'none'", `script-src 'self' ${security.script.join(' ')}`, `worker-src 'self' ${security.worker.join(' ')}`,
  "style-src 'self' 'unsafe-inline'", `img-src 'self' data: ${counterUrl(counter) ?? ''}`, "font-src 'self' data:", `connect-src 'self' ws: ${security.connect.join(' ')}`, "base-uri 'none'", "form-action 'none'"].map((s) => s.trim()).join('; ');

/** Serves the course while you work on it. The page reloads after every change. */
export async function dev(folder, { port = 5173, logLevel = 'info' } = {}) {
  const root = realpathSync(folder); // changed files are reported with their real place, also in a linked folder
  const server = await createServer({
    root, configFile: false, logLevel, appType: 'custom',
    server: { port, fs: { allow: [root, KIT] } },
    plugins: [entry(root), {
      name: 'active-course-maker-page',
      configureServer({ watcher, ws, middlewares, moduleGraph, ssrLoadModule }) {
        let failed = false; // the browser shows an error, which any change may have solved
        watcher.on('all', (event, file) => {
          const name = path.relative(root, file);
          const style = name === 'style.css' && event !== 'change'; // added or deleted, so the entry has to be written again
          const start = moduleGraph.getModuleById(`\0${ENTRY}`);
          if (style && start) moduleGraph.invalidateModule(start);
          if (failed || style || /^(course|puzzles)[\\/]/.test(name)) ws.send({ type: 'full-reload' });
        });
        middlewares.use(async (req, res, next) => {
          const url = req.url.split('?')[0];
          if (url !== '/' && url !== '/index.html' && url !== '/favicon.svg') return next();
          try {
            const { default: settings } = await ssrLoadModule(`/${CONFIG}`);
            res.setHeader('Cache-Control', 'no-store');
            if (url === '/favicon.svg') {
              res.setHeader('Content-Type', 'image/svg+xml');
              return res.end(settings.favicon);
            }
            failed = false;
            const source = readCourse(root, settings);
            const course = parseCourse(source, settings.addToLesson); // shows a mistake in a lesson here, not as an empty page
            res.setHeader('Content-Type', 'text/html; charset=utf-8');
            return res.end(page({
              root, settings, source, course, css: '', policy: devPolicy(settings),
              scripts: `<script type="module" src="/@vite/client"></script>\n<script type="module" src="/@id/__x00__${ENTRY}"></script>`,
            }));
          } catch (e) { failed = true; return next(e); }
        });
      },
    }],
  });
  await server.listen();
  return server;
}

/** Serves the finished page from dist/, as a web host would. */
export function preview(root, { port = 4173, logLevel = 'info' } = {}) {
  if (!existsSync(path.join(root, 'dist/index.html'))) throw new Error('There is no dist/index.html yet. Build the course first');
  return vitePreview({ root, configFile: false, logLevel, appType: 'mpa', preview: { port } }); // `mpa`: a missing file is an error, as on a web host
}
