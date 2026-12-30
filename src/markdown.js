// The small part of Markdown that lessons use, rendered to HTML.
import { esc } from './text.js';

export function inline(text) {
  // Code goes out first and comes back last, so that nothing in it is taken for Markdown, and it may stand in bold text or a link.
  const code = [];
  return esc(text.replaceAll('\0', '').replace(/`([^`]+)`/g, (_, c) => `\0${code.push(c) - 1}\0`))
    .replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>')
    .replace(/\*([^*\s][^*]*)\*/g, '<em>$1</em>')
    .replace(/\[([^\]]+)\]\((https:\/\/[^)\s]+)\)/g, '<a href="$2" target="_blank" rel="noreferrer">$1</a>')
    .replace(/\0(\d+)\0/g, (_, i) => `<code>${esc(code[i])}</code>`);
}

const BLOCK = /^(```|[-*] |#+ )/; // what starts something new, even without an empty line before it

/** `highlight(code, language)` gives the HTML of a code block. The language is what follows the ```. */
export function markdown(text, highlight) {
  const out = [];
  const lines = text.split('\n');
  for (let i = 0; i < lines.length;) {
    const line = lines[i];
    if (line.startsWith('```')) {
      const code = [];
      for (i++; i < lines.length && !lines[i].startsWith('```'); i++) code.push(lines[i]);
      i++;
      const body = code.join('\n');
      out.push(`<pre class="code" tabindex="0"><code>${line.startsWith('```text') ? esc(body) : highlight(body, line.slice(3).trim())}</code></pre>`);
    } else if (/^([-*]|1\.) /.test(line)) {
      const [tag, item] = line.startsWith('1') ? ['ol', /^\d+\. /] : ['ul', /^[-*] /];
      const items = [];
      for (; i < lines.length; i++) {
        if (item.test(lines[i])) items.push(lines[i].replace(item, ''));
        else if (!lines[i].trim() && item.test(lines[i + 1] ?? '')) continue; // an empty line between two items
        else if (!lines[i].trim() || BLOCK.test(lines[i])) break;
        else items[items.length - 1] += ` ${lines[i].trim()}`;
      }
      out.push(`<${tag}>${items.map((t) => `<li>${inline(t)}</li>`).join('')}</${tag}>`);
    } else if (/^#+ /.test(line)) {
      out.push(`<h3>${inline(line.replace(/^#+ /, ''))}</h3>`);
      i++;
    } else if (!line.trim()) {
      i++;
    } else {
      const para = [];
      for (; i < lines.length && lines[i].trim() && !BLOCK.test(lines[i]); i++) para.push(lines[i]);
      out.push(`<p>${inline(para.join(' '))}</p>`);
    }
  }
  return out.join('\n');
}
