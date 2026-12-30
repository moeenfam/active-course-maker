// The picture that social media and chats show with a link to the course: its name, a short text and its logo.
import { mkdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { launch } from '../testing/index.js';
import { esc } from '../src/text.js';
import { PICTURE, loadCourse } from './course.js';

const STYLE = `
body { margin: 0; }
.share { box-sizing: border-box; width: 1200px; height: 630px; padding: 60px 64px 60px 76px; display: grid; grid-template-columns: minmax(0, 1fr) 430px; gap: 44px; align-items: center; background: var(--hero); color: #fff; font-family: var(--font); }
.share p { margin: 0; max-width: none; }
.share .name { font-size: 34px; font-weight: 700; color: var(--accent); margin-bottom: 18px; }
.share h1 { margin: 0; font-size: 78px; font-weight: 800; line-height: 1.05; text-wrap: balance; }
.share .about { margin-top: 28px; font-size: 34px; line-height: 1.35; text-wrap: balance; }
.share .address { margin-top: 40px; font-size: 25px; opacity: .85; }
.share .logo { display: block; width: 430px; height: auto; max-height: 500px; max-width: none; margin: 0; }`;

/** Draws the picture with Chrome and saves it in public/, from where every build takes it along. */
export async function drawPicture(root) {
  const { settings } = await loadCourse(root);
  const { share } = settings;
  if (!share) throw new Error('The course settings need "share" for a picture');
  const heading = share.heading ?? settings.home.heading;
  const html = `<style>${STYLE}</style><div class="share"><div>${heading.startsWith(esc(settings.name)) ? '' : `<p class="name">${esc(settings.name)}</p>`}<h1>${heading}</h1>
<p class="about">${esc(share.text)}</p><p class="address">${esc(share.url.replace(/^https:\/\/|\/$/g, ''))}</p></div>${settings.logo}</div>`;
  const chrome = await launch({ root, settings });
  try {
    const page = await chrome.open({ width: 1200, height: 630 });
    await page.evaluate(async (content) => { document.body.className = ''; document.body.innerHTML = content; await document.fonts.ready; }, html);
    const file = path.join(root, 'public', PICTURE);
    mkdirSync(path.dirname(file), { recursive: true });
    writeFileSync(file, await page.screenshot());
    await page.close();
    return file;
  } finally { await chrome.close(); }
}
