import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const root = path.resolve(import.meta.dirname, '..');
const items = new Map();
for (const project of ['frontend', 'tests/e2e']) {
  const lock = JSON.parse(fs.readFileSync(path.join(root, project, 'package-lock.json'), 'utf8'));
  for (const [location, pkg] of Object.entries(lock.packages || {})) {
    if (!location || !pkg.version) continue;
    const name = location.split('node_modules/').at(-1);
    items.set(`npm:${name}@${pkg.version}`, [name, pkg.version, pkg.license || 'UNVERIFIED', 'npm']);
  }
}
for (const area of ['backend/src', 'backend/tests']) for (const project of fs.readdirSync(path.join(root, area))) {
  const file = path.join(root, area, project, 'packages.lock.json');
  if (!fs.existsSync(file)) continue;
  const lock = JSON.parse(fs.readFileSync(file, 'utf8'));
  for (const group of Object.values(lock.dependencies || {})) for (const [name, pkg] of Object.entries(group)) {
    if (!pkg.resolved) continue;
    const version = pkg.resolved;
    const nuspec = path.join(os.homedir(), '.nuget/packages', name.toLowerCase(), version.toLowerCase(), `${name.toLowerCase()}.nuspec`);
    const xml = fs.existsSync(nuspec) ? fs.readFileSync(nuspec, 'utf8') : '';
    const license = xml.match(/<license(?:\s+[^>]*)?>([^<]+)<\/license>/i)?.[1] || 'UNVERIFIED';
    items.set(`nuget:${name}@${version}`, [name, version, license, 'NuGet']);
  }
}
const rows = [...items.values()].sort((a, b) => a[3].localeCompare(b[3]) || a[0].localeCompare(b[0]));
const safe = value => String(value).replaceAll('|', '\\|');
const text = [
  '# Third-party licenses', '',
  `Generated ${new Date().toISOString().slice(0, 10)} from project lockfiles and cached NuGet package metadata.`, '',
  'UNVERIFIED means a package did not declare a license in the available metadata. This inventory does not establish deployment rights; retain bundled third-party notices.', '',
  'QuestPDF 2026.2.4 is source-available. It is used under the Community license: on 2026-12-10 the owner confirmed that this is an educational project not used by a company. Check the [official guide](https://www.questpdf.com/license/guide.html) again before commercial use.', '',
  '| Package | Version | Declared license | Ecosystem |', '|---|---|---|---|',
  ...rows.map(row => '| ' + row.map(safe).join(' | ') + ' |'), '',
].join('\n');
fs.writeFileSync(path.join(root, 'docs/v11/THIRD_PARTY_LICENSES.md'), text);
console.log(`${rows.length} dependency versions; ${rows.filter(row => row[2] === 'UNVERIFIED').length} without a declared license`);
