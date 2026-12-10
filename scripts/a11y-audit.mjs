// Статический (эвристический) аудит доступности JSX: нет замены axe/браузеру.
// Запуск: node scripts/a11y-audit.mjs
import fs from 'node:fs';
import path from 'node:path';

const root = path.resolve(import.meta.dirname, '..', 'frontend', 'src');
const files = fs.readdirSync(root, {recursive: true}).map(String).filter(f => f.endsWith('.jsx'));
const findings = [];
const line = (code, idx) => code.slice(0, idx).split('\n').length;

// Возвращает конец открывающего тега (учитывает {} в атрибутах).
function tagEnd(code, start) {
  let depth = 0, quote = null;
  for (let i = start; i < code.length; i++) {
    const c = code[i];
    if (quote) { if (c === quote) quote = null; continue; }
    if (depth === 0 && (c === '"' || c === "'")) { quote = c; continue; }
    if (c === '{') depth++;
    else if (c === '}') depth--;
    else if (c === '>' && depth === 0) return i;
  }
  return -1;
}
const hasName = attrs => /\b(aria-label|aria-labelledby|title)\s*=/.test(attrs);
for (const file of files) {
  const code = fs.readFileSync(path.join(root, file), 'utf8');
  for (const m of code.matchAll(/<(img|button|input|select|textarea|a)\b/g)) {
    const tag = m[1], end = tagEnd(code, m.index);
    if (end < 0) continue;
    const attrs = code.slice(m.index, end + 1);
    const where = `${file}:${line(code, m.index)}`;
    if (tag === 'img' && !/\balt\s*=/.test(attrs)) findings.push(['img-no-alt', where]);
    if (tag === 'button' || tag === 'a') {
      if (tag === 'a' && !/\bhref\s*=/.test(attrs)) continue;
      if (attrs.endsWith('/>')) { if (!hasName(attrs)) findings.push([tag + '-no-name', where]); continue; }
      const close = code.indexOf('</' + tag + '>', end);
      const inner = close < 0 ? '' : code.slice(end + 1, close);
      // Имя есть, если внутри есть текст/t()/выражение с текстом либо у тега aria-label/title.
      const text = inner.replace(/<[^>]*>/g, ' ').replace(/\{[^}]*\}/g, m2 => /\bt\(|label|name|text|title|children|\w{4,}/.test(m2) ? ' X ' : ' ').replace(/\s+/g, ' ').trim();
      if (!hasName(attrs) && !text) findings.push([tag + '-no-name', where]);
    }
    if (['input', 'select', 'textarea'].includes(tag)) {
      if (/type\s*=\s*["'](hidden|submit|button)["']/.test(attrs)) continue;
      if (hasName(attrs) || /\bid\s*=/.test(attrs)) continue;
      // вложен ли в <label>: ищем ближайший предыдущий <label без закрытия
      const before = code.slice(Math.max(0, m.index - 600), m.index);
      const open = before.lastIndexOf('<label'), closed = before.lastIndexOf('</label>');
      const nested = open > closed;
      findings.push([nested ? (tag === 'select' ? 'select-in-label (имя включает текст option)' : 'control-in-label (ok)') : 'control-no-label', where]);
    }
  }
}
const groups = {};
for (const [k, w] of findings) (groups[k] ||= []).push(w);
for (const [k, v] of Object.entries(groups)) { console.log(`${k}: ${v.length}`); for (const w of v.slice(0, 60)) console.log('  ' + w); }
if (!findings.length) console.log('no findings');
