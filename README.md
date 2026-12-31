# Active Course Maker

Builds an interactive coding course from Markdown lessons and puzzles. The library holds the home page, lessons, code
editor, quizzes, saved progress and visitor counting. A course adds its content, its colours and a way to check code.
The result is one HTML file that works on any web host, and a page for each chapter if you want search engines to find
them.

## Start a course

You need [Node.js](https://nodejs.org) 22.12 or newer. Make a folder for the course and install the library in it:

```bash
mkdir my-course
cd my-course
npm init -y
npm pkg set type=module
echo "allow-git=root" > .npmrc
npm install github:moeenfam/active-course-maker
```

The `.npmrc` file lets npm 12 and newer install a package from GitHub.

A course has these files:

```text
my-course/
  course.config.js       the settings
  course/01-intro.md     one Markdown file per chapter, in order
  course/sources.json    links to other resources (optional)
  puzzles/intro/hello/   one folder per lesson: starter, solution, and any files your check needs
  style.css              extra styles (optional)
  public/                files to publish next to the page (optional)
```

This is a whole course with one lesson. Its check only looks for a word; a real one could run the code.

`course.config.js`

```js
import { defineCourse } from 'active-course-maker';

export default defineCourse({
  id: 'my-course',
  name: 'My course',
  languages: { js: { file: 'main.js', label: 'JavaScript', comment: '//' } },
  check: ({ code }) => {
    const ok = code.includes('Hello');
    return { passed: ok, checks: [{ label: 'Says Hello', ok }] };
  },
});
```

`course/01-intro.md`

````markdown
# First steps
Say something with code.

## hello | Say hello
`console.log` prints a text.

### Task
- Print `Hello`
````

`puzzles/intro/hello/starter.js` and `puzzles/intro/hello/solution.js`

```js
console.log('');
```

```js
console.log('Hello');
```

Then start it:

```bash
npx active-course-maker dev
```

`example/` in this repository is another tiny course. Try it with `npm install` and `npm run example`.

| Command | What it does |
| --- | --- |
| `npx active-course-maker dev` | Serves the course while you work on it, and reloads after every change |
| `npx active-course-maker build` | Writes the finished page to `dist/` |
| `npx active-course-maker preview` | Serves `dist/` as a web host would |
| `npx active-course-maker picture` | Draws the picture for social media, see `share` below |

Publish the `dist` folder on any web host, such as GitHub Pages. Try `build` and `preview` first: the finished page has
stricter security rules than the one you see with `dev`.

## Settings

`course.config.js` exports `defineCourse({ ... })`. Only the first four are needed. Settings that take HTML are marked,
and are put into the page as they are.

| Setting | Meaning |
| --- | --- |
| `id` | Progress is saved under this name. Changing it later loses everyone's progress |
| `name` | Name of the course |
| `languages` | By file ending: `{ rs: { file, label, comment, indent } }`. `file` is the name shown above the editor |
| `check({ lesson, code, tell })` | Checks an answer, see below. `tell(text)` shows how far it is |
| `run({ code, lesson, tell })` | Runs code. Without it there is no Run button |
| `addToLesson(lesson, files)` | Turns other files of a puzzle into fields of the lesson, or throws an error to stop the build. `files` has their text by name, without the ending. It runs in the build and in the learner's browser, so it can't use Node |
| `highlight(code, language)` | Gives code as coloured HTML, and has to make `<` and `&` in it safe. `import { esc } from 'active-course-maker'` does that. `language` is the file ending of a puzzle, or the word after ` ``` ` |
| `theme` | Colours, such as `{ accent: '#ff7a55' }`. The top of `src/style.css` lists all of them |
| `logo` (HTML), `favicon` | SVG for the home page and the browser tab |
| `title`, `description` | For search engines. `description` may be a function of the course |
| `share` | `{ url, text, heading }`: what social media and chats show with a link to the course. `url` is its public address, ending in `/`. `active-course-maker picture` draws the picture with Chrome, from the logo, colours, `text` and `heading` (HTML, `home.heading` if left out), and saves it as `public/share.png`. Draw it again after changing any of these, or put your own 1200 × 630 picture there |
| `pages` | Also makes a normal web page for each chapter, so that search engines can find them, see below. It needs `share` |
| `home` | `heading` (HTML), `intro(course)` (HTML), `underButtons` (HTML), `sections(course)` (HTML), `sourcesTitle`, `sourcesIntro`, `note({ counted })` (HTML) |
| `bar` | `brand` and `extra` (HTML) for the bar above a lesson |
| `texts` | Short texts around the editor. `src/settings.js` lists them |
| `editorToolbar({ lesson, insert })` | Returns an element to show above the editor. `insert(text)` types at the cursor |
| `playground` | `{ language, starter }` adds a page with only the editor. It needs `run` |
| `project` | Allows puzzles with several files, see below |
| `onLesson({ lesson, count })` | Called when a lesson opens, for example to start a download. `count(event)` counts something |
| `explain(code)` | HTML that explains an error code of the compiler |
| `counter` | `{ code, host, path, failure }` counts visits with GoatCounter, only on `host`. `failure` is the name under which it counts a `run` or `check` that throws an error |
| `security` | What the page may use besides itself, as in a [Content-Security-Policy](https://developer.mozilla.org/docs/Web/HTTP/Guides/CSP): `{ connect: ['https://api.example.com'], script: [], worker: [] }`. To load files from `public/` with `fetch`, add `"'self'"` to `connect` |

## Pages for search engines

A search engine sees a course as one page. With `pages: {}`, `build` also writes a normal page for each chapter to
`dist/<chapter>/`, with the text and tasks of its lessons but no solutions, and a `sitemap.xml`. The home page links to
them. Every field is optional:

| Field | Meaning |
| --- | --- |
| `search` | `{ chapter: ['Title', 'Description'] }`: what the search results show. Use words that people search for. The title is also the heading of the page. Without it, the title and the summary of the chapter are used |
| `name` | Stands after each title in the search results, such as `Title \| Name`. A short name for a course with a long one |
| `intro`, `footer` (HTML) | Shown on each page, above its lessons and at its end |
| `css` | Extra styles for these pages, which don't use `style.css` but have the colours of `theme` |
| `facts` | More facts about the course for search engines, as in [schema.org](https://schema.org/Course), such as `{ isAccessibleForFree: true }` |

`highlight` then also runs in the build, so it can't use `document`. The `counter` doesn't count visits to these pages.

Search engines find a new site faster if you give them the address of `sitemap.xml`, for example in
[Google Search Console](https://search.google.com/search-console).

## What a check answers

```js
{
  passed: false,
  checks: [{ label: 'Prints 42', ok: false, detail, note, line, flag, expected, actual }],
  run, // optional: what `run` answers, to show the output below the checks
}
```

Only `label` and `ok` are needed. `label` and `note` may use Markdown inside a line, such as `` `code` ``. A failed check
with a `line` marks that line in the editor.

`run` answers `{ stage, stdout, stderr, note, diagnostics, elapsedMs }`. Only `stage` is needed: `'run'`, or `'compile'`
if the code did not compile. Each diagnostic is `{ level, line, file, code, message, rendered }`, where `level` is
`'error'` or `'warning'` and `rendered` is the text to show.

If `run` or `check` throws an error, the learner sees its message.

## Lessons

A file in `course/` is one chapter. Its name without the number, such as `intro` for `01-intro.md`, is the name of the
chapter's folder in `puzzles/`.

````markdown
# Title of the chapter
A short summary for the home page.

## hello | Title of the lesson
The text of the lesson.

### Task
- What to do

### Output
```text
What the program should print
```

### Require
println! => Uses println!
!unsafe => Doesn't use unsafe

### Hint
A hint, hidden until the learner opens it.

## Recap
- What the chapter taught

## Quiz
? What does `^` stand for?
(x) The start of the text
( ) The end of the text
= Shown after a right answer.
````

- Only the task is needed in a lesson. `## Recap` and `## Quiz` are optional.
- `### Output` is shown to the learner, and is `lesson.output` in your `check`.
- `### Require` has one `pattern => message` per line. The pattern is a regular expression, and `!` in front means that it
  must not match. Your `check` gets them as `lesson.require`, a list of `{ regex, forbid, pattern, message }`, and decides
  how to use them.
- In a quiz, an answer is one line. A question may have several lines and code blocks,
  and an explanation may have several lines.
- Names of chapters and lessons may have letters, numbers, `-` and `_`. Progress is saved as `chapter/lesson`, so renaming
  one loses its tick for everyone who finished it.

The text may have paragraphs, headings with `####`, lists with `-` or `1.`, code blocks, `` `code` ``, `**bold**`, `*italics*` and `[links](https://example.com)`, which have to start with `https://`.
There are no images, tables or lists inside lists.

A mistake in these files stops the build with a message that says where it is.

### Links to other resources

`course/sources.json`, in which every part is optional:

```json
{
  "general": [{ "title": "A book", "url": "https://example.com", "about": "Shown at the end of the home page." }],
  "chapters": { "intro": [["A page about this chapter", "https://example.com/intro"]] },
  "parts": [{ "first": "intro", "title": "Part 1", "about": "A heading above this chapter on the home page." }]
}
```

### Puzzles with several files

With the `project` setting, `starter` and `solution` may be folders. The files of a learner are saved as one text, and
your functions decide how that text looks:

| Field | Meaning |
| --- | --- |
| `main` | Name of the file that is always there, such as `main.rs` |
| `folder` | Name shown above the list of files, such as `src` |
| `example` | A file name shown as an example |
| `split(text)` | Gives a `Map` of file names and their code, with `main` first |
| `join(files)` | Turns such a `Map` into one text again |
| `used(text)` | Gives a `Set` of the files that are part of the program |
| `checkName(typed, { files, current })` | Gives `{ name, problem }`: the complete file name, and what is wrong with it, or `''` |

### Images and fonts

An image or font that `style.css` names with a relative address, such as `url(paper.png)`, becomes part of the page. Files
in `public/` are published next to it. The page loads nothing from other
websites, unless `security` allows it.

## Test

`npm test` and the `picture` command need Chrome. If it isn't found, set `CHROME` to the path of the program. A course can
test itself in Chrome too, with `launch` from `active-course-maker/testing`.

GitHub Actions runs the tests on every push to `main` and every pull request.

## Licence

[MIT](LICENSE). A course made with this library can have any licence of its own.
