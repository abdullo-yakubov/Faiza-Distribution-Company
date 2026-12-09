// Аудит локализации: ключи t('...') в frontend/src против словарей en и tg.
// Запуск: node scripts/i18n-audit.mjs [--json]
import fs from 'node:fs';
import path from 'node:path';
import {pathToFileURL} from 'node:url';

const root = path.resolve(import.meta.dirname, '..', 'frontend', 'src');
const files = fs.readdirSync(root, {recursive: true}).map(String).filter(f => /\.jsx?$/.test(f) && !f.startsWith('i18n'));
const unescape = s => s.replace(/\\(['"\\n])/g, (_, c) => (c === 'n' ? '\n' : c));
const used = new Map();
const dynamic = [];
for (const file of files) {
  const code = fs.readFileSync(path.join(root, file), 'utf8');
  for (const m of code.matchAll(/\bt\(\s*'((?:[^'\\]|\\.)*)'\s*[,)]/g)) used.set(unescape(m[1]), file);
  for (const m of code.matchAll(/\bt\(\s*"((?:[^"\\]|\\.)*)"\s*[,)]/g)) used.set(unescape(m[1]), file);
  for (const m of code.matchAll(/\bt\(\s*(`[^`]*`|[A-Za-z_$][\w$.\[\]]*)\s*\)/g)) dynamic.push(`${file}: t(${m[1]})`);
}
const load = async f => Object.values(await import(pathToFileURL(path.join(root, 'i18n', f)).href))[0];
const en = await load('en.js');
const tg = await load('tg.js');
const missing = lang => [...used.keys()].filter(k => !lang[k]);
const unused = lang => Object.keys(lang).filter(k => !used.has(k));
const result = {
  files: files.length, usedKeys: used.size, dynamicCalls: dynamic.length,
  missingEn: missing(en), missingTg: missing(tg), unusedEn: unused(en), unusedTg: unused(tg),
  cyrillicInEn: Object.entries(en).filter(([, v]) => /[А-Яа-яЁё]/.test(v)).map(([k]) => k)
};
if (process.argv.includes('--json')) console.log(JSON.stringify({...result, dynamic}, null, 1));
else {
  console.log(`files=${result.files} usedKeys=${result.usedKeys} dynamicCalls=${result.dynamicCalls}`);
  for (const k of ['missingEn', 'missingTg', 'unusedEn', 'unusedTg', 'cyrillicInEn']) {
    console.log(`${k}: ${result[k].length}`);
    for (const key of result[k].slice(0, 40)) console.log('  - ' + key);
  }
  console.log('dynamic t() calls (not checkable statically):');
  for (const d of dynamic.slice(0, 40)) console.log('  ' + d);
}
process.exitCode = result.missingEn.length || result.missingTg.length ? 1 : 0;
