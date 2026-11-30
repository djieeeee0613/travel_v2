// 把 icons/lucide/*.svg 合併成一個 icons/sprite.svg（<symbol id="i-檔名">）。
// 新增圖示：到 https://lucide.dev 找名稱 → 下載 SVG 放進 icons/lucide/ → 執行
//   node tools/build-icons.mjs
import { readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const dir = join(root, 'icons', 'lucide');
const files = readdirSync(dir).filter((f) => f.endsWith('.svg')).sort();

const symbols = files.map((f) => {
  const src = readFileSync(join(dir, f), 'utf8');
  const inner = src.replace(/<!--[\s\S]*?-->/g, '').match(/<svg[^>]*>([\s\S]*?)<\/svg>/)?.[1];
  if (!inner) throw new Error(`讀不到 ${f}`);
  const body = inner.split('\n').map((l) => l.trim()).filter(Boolean).join('');
  return `<symbol id="i-${f.slice(0, -4)}" viewBox="0 0 24 24">${body}</symbol>`;
});

const version = readFileSync(join(dir, files[0]), 'utf8').match(/lucide-static v([\d.]+)/)?.[1] || '';
const out = `<svg xmlns="http://www.w3.org/2000/svg">
<!-- Lucide Icons v${version} (ISC License) https://lucide.dev — 授權見 icons/lucide/LICENSE -->
${symbols.join('\n')}
</svg>
`;
writeFileSync(join(root, 'icons', 'sprite.svg'), out);
console.log(`icons/sprite.svg：${symbols.length} 個圖示`);
