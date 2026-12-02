import { tasklist } from '@mdit/plugin-tasklist';
import MarkdownIt from 'markdown-it';

import { highlightCode } from './highlight-code';

const md = new MarkdownIt({ html: false, linkify: true });

/** disabled：只读展示；class 对齐现有 preview CSS */
md.use(tasklist, {
  disabled: true,
  label: false,
  containerClass: 'contains-task-list',
  itemClass: 'task-list-item',
  checkboxClass: 'task-list-item-checkbox',
});

md.options.highlight = (code, language): string => {
  const highlighted = highlightCode(code, language);
  const langClass = language ? ` language-${md.utils.escapeHtml(language)}` : '';
  const body = highlighted ?? md.utils.escapeHtml(code);
  return `<pre><code class="hljs${langClass}">${body}</code></pre>`;
};

/** 将 Markdown 原文转为 HTML */
export function renderMarkdown(source: string): string {
  return md.render(source);
}
