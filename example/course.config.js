// A tiny course that uses few settings: the learner writes a pattern, and it is tried on some words.
import { defineCourse } from '../src/index.js'; // in your own project: from 'active-course-maker'

function check({ lesson, code }) {
  let pattern;
  try { pattern = new RegExp(code.trim()); } catch (e) {
    return { passed: false, checks: [{ label: 'The pattern is complete', ok: false, detail: e.message, line: 1 }] };
  }
  const checks = lesson.words.map(({ word, fits }) => ({ label: `\`${word}\` ${fits ? 'fits' : "doesn't fit"}`, ok: pattern.test(word) === fits }));
  return { passed: checks.every((c) => c.ok), checks };
}

/** A button for each sign that is hard to remember. */
function signs({ insert }) {
  const bar = document.createElement('div');
  for (const sign of ['\\d', '^', '$', '+']) {
    const button = document.createElement('button');
    button.type = 'button';
    button.textContent = sign;
    button.addEventListener('click', () => insert(sign));
    bar.append(button);
  }
  return bar;
}

export default defineCourse({
  id: 'patterns-example',
  name: 'Learn patterns',
  description: 'A tiny example course about regular expressions.',
  theme: { accent: '#ffcf4d', accentHover: '#ffdb7a', onAccent: '#2b2000' },
  languages: { txt: { file: 'pattern', label: 'Pattern' } },
  home: { intro: (course) => `${course.lessons.length} short puzzles about finding text with patterns.` },
  // Each puzzle has a words.txt, with + or - in front of every word.
  addToLesson: (lesson, { words }) => ({ words: words.trim().split('\n').map((l) => ({ fits: l[0] === '+', word: l.slice(2) })) }),
  check,
  editorToolbar: signs,
});
