// Контраст основных токенов (WCAG 2.2): читает :root и [data-theme=dark] из frontend/src/styles/tokens.css.
// Запуск: node scripts/contrast-audit.mjs
import fs from 'node:fs';
import path from 'node:path';

const css = fs.readFileSync(path.resolve(import.meta.dirname, '..', 'frontend', 'src', 'styles', 'tokens.css'), 'utf8');
const block = re => Object.fromEntries([...css.match(re)[1].matchAll(/(--[\w-]+)\s*:\s*([^;]+);/g)].map(m => [m[1], m[2].trim()]));
const light = block(/:root\s*\{([\s\S]*?)\n\}/);
const dark = {...light, ...block(/\[data-theme=dark\]\s*\{([\s\S]*?)\n\}/)};
const resolve = (v, map) => { const m = v.match(/^var\((--[\w-]+)\)$/); return m ? resolve(map[m[1]], map) : v; };
const lin = c => { c /= 255; return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4; };
const rgb = h => { h = h.replace('#', ''); if (h.length === 3) h = [...h].map(x => x + x).join(''); return [0, 2, 4].map(i => parseInt(h.slice(i, i + 2), 16)); };
const L = h => { const [r, g, b] = rgb(h); return 0.2126 * lin(r) + 0.7152 * lin(g) + 0.0722 * lin(b); };
const ratio = (a, b) => { const [x, y] = [L(a), L(b)].sort((p, q) => q - p); return (x + 0.05) / (y + 0.05); };
// [передний план, фон, назначение, порог]
const pairs = [
  ['--text', '--bg', 'основной текст на фоне', 4.5], ['--text', '--panel', 'текст на панели', 4.5],
  ['--muted', '--bg', 'второстепенный текст на фоне', 4.5], ['--muted', '--panel', 'второстепенный текст на панели', 4.5],
  ['--subtle', '--bg', 'приглушённый текст на фоне', 4.5], ['--subtle', '--panel', 'приглушённый текст на панели', 4.5], ['--subtle', '--surface-2', 'приглушённый текст на surface-2', 4.5],
  ['--on-primary', '--primary', 'текст кнопки primary', 4.5], ['--on-primary', '--primary-hover', 'текст кнопки primary:hover', 4.5],
  ['--green', '--panel', 'ссылки/text-btn на панели', 4.5], ['--income', '--panel', 'приход на панели', 4.5], ['--expense', '--panel', 'расход на панели', 4.5],
  ['--danger', '--panel', 'ошибка на панели', 4.5], ['--warning', '--panel', 'предупреждение на панели', 4.5], ['--info', '--panel', 'информация на панели', 4.5],
  ['--red-700', '--red-100', 'текст danger-кнопки/бейджа', 4.5], ['--yellow-700', '--yellow-100', 'бейдж warning', 4.5], ['--blue-700', '--blue-100', 'бейдж info', 4.5], ['--amber-700', '--amber-100', 'бейдж расхода', 4.5],
  ['--focus', '--panel', 'индикатор фокуса (нетекстовый, 3:1)', 3], ['--focus', '--bg', 'индикатор фокуса на фоне (3:1)', 3],
  ['--border-strong', '--panel', 'граница поля ввода (нетекстовый, 3:1)', 3], ['--border', '--panel', 'граница поля ввода (декоративная)', 3]
];
const rows = [];
for (const [themeName, map] of [['light', light], ['dark', dark]]) {
  for (const [fg, bg, what, min] of pairs) {
    const a = resolve(map[fg] ?? '', map), b = resolve(map[bg] ?? '', map);
    if (!/^#[0-9a-f]{3,6}$/i.test(a) || !/^#[0-9a-f]{3,6}$/i.test(b)) continue;
    const r = ratio(a, b);
    rows.push({theme: themeName, fg, bg, a, b, what, min, r: r.toFixed(2), ok: r >= min});
  }
}
if (process.argv.includes('--md')) {
  console.log('| Тема | Пара (текст / фон) | Значения | Назначение | Контраст | Порог | Итог |\n|---|---|---|---|---|---|---|');
  for (const x of rows) console.log(`| ${x.theme} | ${x.fg} / ${x.bg} | ${x.a} / ${x.b} | ${x.what} | ${x.r}:1 | ${x.min}:1 | ${x.ok ? 'OK' : 'НИЖЕ ПОРОГА'} |`);
} else for (const x of rows) console.log(`${x.ok ? 'ok  ' : 'FAIL'} ${x.theme.padEnd(5)} ${x.fg} on ${x.bg} ${x.a}/${x.b} ${x.r} (min ${x.min}) ${x.what}`);
