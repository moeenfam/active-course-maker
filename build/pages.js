// Search engines don't follow the links inside a course, because those only change what stands behind the # in the address.
// With the setting `pages`, each chapter is also a normal web page with its text, and a sitemap lists them all.
import { existsSync, readFileSync, statSync } from 'node:fs';
import path from 'node:path';
import { inline, markdown } from '../src/markdown.js';
import { esc } from '../src/text.js';
import { PICTURE } from './course.js';

const STYLE = readFileSync(new URL('../src/style.css', import.meta.url), 'utf8');
const COLOURS = [STYLE.match(/^:root \{[\s\S]*?\n\}/m)[0], ...STYLE.match(/^\.t-.*$/gm)].join('\n');
const CSS = `
body { margin: 0; background: var(--bg); color: var(--ink); font: 18px/1.6 var(--font); }
header, main, footer { max-width: 44rem; margin: 0 auto; padding: 20px; overflow-wrap: break-word; }
a { color: var(--link); }
h1, h2, h3 { line-height: 1.2; text-wrap: balance; }
h2 { margin-top: 2.2em; padding-top: 1em; border-top: 1px solid var(--line); }
code, pre { font-family: var(--mono); }
:not(pre) > code { padding: .1em .3em; border-radius: 4px; background: var(--tint); font-size: .88em; }
pre { overflow-x: auto; padding: 14px 18px; border-radius: 8px; background: var(--deep); color: var(--code); font-size: 15px; }
.solve { display: inline-block; padding: 8px 18px; border-radius: 8px; background: var(--accent); color: var(--on-accent); font-weight: 700; text-decoration: none; }
nav { display: flex; flex-wrap: wrap; justify-content: space-between; gap: 12px; margin-top: 3em; }
footer { color: var(--soft); font-size: 15px; }
`;

const kebab = (name) => name.replace(/[A-Z]/g, (c) => `-${c.toLowerCase()}`);
// `html:root` wins over the default colours in `:root`, also while developing, when Vite adds those later.
export const themeCss = (theme) => `html:root {\n${Object.entries(theme).map(([name, value]) => `  --${kebab(name)}: ${value};\n`).join('')}}\n`;

export const describe = (settings, course) => (typeof settings.description === 'function' ? settings.description(course) : settings.description);
const address = ({ share }, chapter) => `${share.url}${encodeURIComponent(chapter.slug)}/`;
const SIGNS = { '&amp;': '&', '&lt;': '<', '&gt;': '>', '&quot;': '"', '&#39;': "'" };
/** Markdown as plain text, for the places that can't have HTML. */
const plain = (text) => inline(text).replace(/<[^>]*>/g, '').replace(/&(amp|lt|gt|quot|#39);/g, (sign) => SIGNS[sign]).replace(/\s+/g, ' ').trim();
const picture = (root) => existsSync(path.join(root, 'public', PICTURE));

/** What search results show for a chapter: the texts in `pages.search`, or else its own title and summary. */
function searchTexts(settings, course, chapter) {
  const [title, description] = settings.pages.search[chapter.slug] ?? [];
  return { title: title || plain(chapter.title), description: description || plain(chapter.summary) || describe(settings, course) };
}

/** What social media and chats show with a link and, with `pages`, the address that search engines should use. They need full addresses. */
export function shareTags(root, { share, pages, title: name }, { title, description, type = 'website', url = share?.url }) {
  if (!share) return '';
  const tags = [['og:type', type], ['og:url', url], ['og:title', title], ['og:description', description]];
  if (picture(root)) tags.push(['og:image', new URL(PICTURE, share.url).href], ['og:image:width', 1200], ['og:image:height', 630], ['og:image:alt', `${name}. ${share.text}`]);
  return `${pages ? `\n<link rel="canonical" href="${esc(url)}">` : ''}${tags.map(([key, value]) => `\n<meta property="${key}" content="${esc(value)}">`).join('')}\n<meta name="twitter:card" content="summary_large_image">`;
}

function chapterPage(root, settings, course, chapter) {
  const { pages, highlight } = settings;
  const { title, description } = searchTexts(settings, course, chapter);
  const text = (part) => markdown(part, highlight);
  const near = (c, before, after) => (c ? `<a href="../${encodeURIComponent(c.slug)}/">${before}${esc(plain(c.title))}${after}</a>` : '<span></span>');
  const first = course.steps.find((s) => s.id.startsWith(`${chapter.slug}/`));
  const full = `${title} | ${pages.name}`;
  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; img-src 'self'; base-uri 'none'; form-action 'none'">
<title>${esc(full)}</title>
<meta name="description" content="${esc(description)}">${shareTags(root, settings, { title: full, description, type: 'article', url: address(settings, chapter) })}
<link rel="icon" type="image/svg+xml" href="../favicon.svg">
<style>
${COLOURS}${CSS}${themeCss(settings.theme)}${pages.css}</style>
</head>
<body>
<header><a href="../">${esc(settings.name)}</a>, chapter ${chapter.number} of ${course.chapters.length}</header>
<main>
<h1>${esc(title)}</h1>
${chapter.summary && `<p>${inline(chapter.summary)}</p>`}
${pages.intro}${chapter.lessons.length ? '' : '\n<p>This chapter is a quiz.</p>'}
<p><a class="solve" href="../#${esc(first.url)}">Solve this chapter in your browser</a></p>
${chapter.lessons.map((l) => `<h2 id="${l.slug}">${esc(l.title)}</h2>
${text(l.prose)}
<h3>Your task</h3>
${text(l.task)}${l.output === null ? '' : `\n<h3>Expected output</h3>\n<pre tabindex="0"><code>${esc(l.output)}</code></pre>`}
<p><a href="../#/learn/${l.id}">Solve “${esc(l.title)}” in your browser</a></p>`).join('\n')}
${chapter.recap ? `<h2>Recap</h2>\n${text(chapter.recap)}` : ''}
<nav aria-label="Chapters">${near(course.chapters[chapter.number - 2], '← ', '')}${near(course.chapters[chapter.number], '', ' →')}</nav>
</main>
<footer>${pages.footer}</footer>
</body>
</html>
`;
}

/** What the start page has for search engines, and for readers without JavaScript. */
export function startPage(root, settings, course) {
  const { pages, share, title } = settings;
  if (!pages) return { facts: '', list: '' };
  const description = describe(settings, course);
  const facts = {
    '@context': 'https://schema.org', '@type': 'Course', name: title, description, url: share.url, inLanguage: 'en',
    ...(picture(root) && { image: new URL(PICTURE, share.url).href }),
    hasPart: course.chapters.map((c) => ({ '@type': 'LearningResource', name: searchTexts(settings, course, c).title, url: address(settings, c) })),
    ...pages.facts,
  };
  return {
    facts: `\n<script type="application/ld+json">${JSON.stringify(facts).replaceAll('<', '\\u003c')}</script>`,
    list: `<h1>${esc(title)}</h1><p>${esc(description)}</p><ul>${course.chapters.map((c) => `<li><a href="${encodeURIComponent(c.slug)}/">${esc(searchTexts(settings, course, c).title)}</a></li>`).join('')}</ul>`,
  };
}

/** The files that `pages` adds to dist/, as a Map of names and texts. */
export function extraFiles(root, settings, course) {
  const files = new Map();
  if (!settings.pages) return files;
  const unknown = Object.keys(settings.pages.search).find((slug) => !course.chapters.some((c) => c.slug === slug));
  if (unknown) throw new Error(`"pages.search" has the chapter "${unknown}", which is not in course/`);
  for (const c of course.chapters) {
    const same = path.join(root, 'public', c.slug);
    if (existsSync(same) && !statSync(same).isDirectory()) throw new Error(`public/${c.slug} has the same name as a page that "pages" makes`);
    files.set(`${c.slug}/index.html`, chapterPage(root, settings, course, c));
  }
  const urls = [settings.share.url, ...course.chapters.map((c) => address(settings, c))];
  files.set('sitemap.xml', `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls.map((url) => `<url><loc>${esc(url)}</loc></url>`).join('\n')}\n</urlset>\n`);
  for (const name of files.keys()) if (existsSync(path.join(root, 'public', name))) throw new Error(`public/${name} has the same name as a page that "pages" makes`);
  return files;
}
