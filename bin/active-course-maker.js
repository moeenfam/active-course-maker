#!/usr/bin/env node
import path from 'node:path';

const [command, folder = '.'] = process.argv.slice(2);
const root = path.resolve(folder);
const show = (file) => path.relative(process.cwd(), file);

const commands = {
  async dev({ dev }) { (await dev(root)).printUrls(); },
  async build({ build }) {
    const { file, size } = await build(root);
    console.log(`${show(file)}: ${Math.round(size / 1024)} KB`);
  },
  async preview({ preview }) { (await preview(root)).printUrls(); },
  async picture() {
    const { drawPicture } = await import('../build/picture.js');
    console.log(show(await drawPicture(root)));
  },
};

if (!Object.hasOwn(commands, command ?? '')) {
  console.error('Use: active-course-maker dev | build | preview | picture [folder]');
  process.exitCode = 1;
} else {
  try { await commands[command](await import('../build/index.js')); } catch (e) {
    // A mistake in a lesson or a setting needs only its message. For one in the course's own code, the place helps.
    console.error(e.constructor === Error && !e.code ? `Error: ${e.message}` : e);
    process.exitCode = 1;
  }
}
