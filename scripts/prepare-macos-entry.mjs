import { readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

// 在 WebKit 首次绘制前执行唯一的入口模块；保持原 URL，懒加载模块仍引用同一实例。
export function prepareEntry(html, readStyle) {
  const scripts = html.match(/<script src="main-[\w-]+\.js" type="module"><\/script>/g);
  if (scripts?.length !== 1 || !html.includes('</head>')) {
    throw new Error('Unexpected Angular entry; check the macOS startup transform.');
  }
  const [entry] = scripts;
  const headEntry = entry.replace('<script ', '<script blocking="render" ');
  return html
    .replace(entry, '')
    .replace('</head>', headEntry + '</head>')
    .replace(/<link rel="stylesheet" href="(styles-[\w-]+\.css)">/, (tag, name) => {
      const css = readStyle(name);
      // 外部样式与入口同目录。遇到 HTML 结束标签则保留原链接。
      return /<\/style/i.test(css) ? tag : `<style>${css}</style>`;
    });
}

if (resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const dist = new URL('../dist/', import.meta.url);
  const file = new URL('index.html', dist);
  const html = prepareEntry(
    readFileSync(file, 'utf8'),
    (name) => readFileSync(new URL(name, dist), 'utf8'),
  );
  writeFileSync(file, html);
}
