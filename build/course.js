// Reads a course from disk: the text of the lessons from course/, and their code from puzzles/<chapter>/<lesson>/.
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { parseCourse } from '../src/parse.js';

export const CONFIG = 'course.config.js';
export const PICTURE = 'share.png'; // in public/

export async function loadSettings(root) {
  const file = path.resolve(root, CONFIG);
  if (!existsSync(file)) throw new Error(`There is no ${CONFIG} in ${path.resolve(root)}`);
  const { default: settings } = await import(pathToFileURL(file).href).catch((e) => {
    if (!(e instanceof SyntaxError)) throw e;
    throw new Error(`${CONFIG}, or a file it imports, has a mistake: ${e.message}. "node --check ${CONFIG}" shows where`); // Node leaves the place out
  });
  if (!settings?.storageKey) throw new Error(`${CONFIG} has to end with "export default defineCourse({ ... })"`);
  return settings;
}

/** The text of every file of a course. The ending of a starter says which of the `languages` it is. */
export function readCourse(root, settings) {
  // Editors on Windows may add a mark at the start and end lines with \r\n. The lessons should not depend on that.
  const read = (...f) => readFileSync(path.join(root, ...f), 'utf8').replace(/^\uFEFF/, '').replaceAll('\r\n', '\n');
  const list = (...dir) => {
    const folder = path.join(root, ...dir);
    if (!existsSync(folder) || !statSync(folder).isDirectory()) throw new Error(`${dir.join('/')} has to be a folder`);
    return readdirSync(folder).filter((f) => !f.startsWith('.')).sort();
  };
  const plain = (name) => name.normalize('NFC'); // some disks store a letter such as ü in two parts
  const puzzles = {};
  for (const chapter of list('puzzles')) {
    for (const lesson of list('puzzles', chapter)) {
      const id = plain(`${chapter}/${lesson}`);
      const puzzle = puzzles[id] = {};
      for (const file of list('puzzles', chapter, lesson)) {
        const parts = ['puzzles', chapter, lesson, file];
        const name = file.replace(/\.[^.]*$/, '');
        const several = statSync(path.join(root, ...parts)).isDirectory(); // a puzzle with several files has a folder for them
        if (several && !settings.project) throw new Error(`puzzles/${id}/${file} is a folder, but this course has no "project" setting`);
        puzzle[name] = several ? settings.project.join(new Map(list(...parts).map((f) => [f, read(...parts, f)]))) : read(...parts);
        if (name === 'starter') puzzle.language = path.extname(several ? settings.project.main : file).slice(1);
      }
      if (puzzle.starter && !settings.languages[puzzle.language]) throw new Error(`puzzles/${id}: the settings have no language "${puzzle.language}"`);
    }
  }
  const json = (file) => { try { return JSON.parse(read(file)); } catch (e) { throw new Error(`${file}: ${e.message}`); } };
  return {
    files: list('course').filter((f) => f.endsWith('.md')).map((file) => ({ file: plain(file), text: plain(read('course', file)) })),
    sources: existsSync(path.join(root, 'course/sources.json')) ? json('course/sources.json') : {},
    puzzles,
  };
}

/** Everything about a course: its settings, the text of its files, and the lessons made from them. */
export async function loadCourse(root) {
  const settings = await loadSettings(root);
  const source = readCourse(root, settings);
  return { settings, source, course: parseCourse(source, settings.addToLesson) };
}
