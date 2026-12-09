// F-014: secret scan of the whole git history (every commit reachable from any ref) without rewriting it.
// Fallback for environments without gitleaks; CI runs gitleaks as well. Matched values are NEVER printed:
// a finding shows the rule, commit, path, line number and a fingerprint (sha256 prefix of the value).
//
//   node scripts/security/scan-secrets.mjs                # whole history (git log --all -p), exit 1 on unreviewed findings
//   node scripts/security/scan-secrets.mjs --tree         # only files of the current HEAD tree
//   node scripts/security/scan-secrets.mjs --json=<file>  # also write the redacted findings as JSON
//
// Reviewed findings (test fixtures, documented placeholders) are listed by fingerprint in
// scripts/security/secret-scan-allowlist.json with a reason. Adding an entry is a review decision; a real
// leaked credential must be ROTATED (the history keeps it), not allowlisted.
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import readline from 'node:readline';
import {spawn} from 'node:child_process';
import {fileURLToPath} from 'node:url';

export const RULES = [
  {id: 'private-key', re: /-----BEGIN (?:RSA |EC |OPENSSH |DSA |PGP |ENCRYPTED )?PRIVATE KEY(?: BLOCK)?-----/},
  {id: 'aws-access-key', re: /\b(?:AKIA|ASIA)[0-9A-Z]{16}\b/},
  {id: 'github-token', re: /\b(?:gh[pousr]_[A-Za-z0-9]{36,}|github_pat_[A-Za-z0-9_]{60,})\b/},
  {id: 'slack-token', re: /\bxox[abprs]-[A-Za-z0-9-]{10,}\b/},
  {id: 'google-api-key', re: /\bAIza[0-9A-Za-z_-]{35}\b/},
  {id: 'openai-anthropic-key', re: /\bsk-(?:ant-|proj-)?[A-Za-z0-9_-]{32,}\b/},
  {id: 'telegram-bot-token', re: /\b\d{8,10}:AA[0-9A-Za-z_-]{33}\b/},
  {id: 'jwt', re: /\beyJ[A-Za-z0-9_-]{10,}\.eyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}/},
  {id: 'url-credentials', re: /\b[a-z][a-z0-9+.-]*:\/\/[^\s:/@'"]+:([^\s@'"]{6,})@/i, group: 1},
  // Assignments of passwords/keys/tokens (connection strings, env files, JSON/YAML, C#/JS literals).
  {id: 'credential-assignment', re: /(?:password|passwd|pwd|secret|api[_-]?key|access[_-]?key|token|jwt__key|encryptionkey)["']?\s*[:=]\s*(["'`]?)([^\s"';,`]{8,})/i, group: 2, quote: 1},
];

// Values that are obviously not credentials: placeholders, variable references, code expressions, CI dummies.
const PLACEHOLDER = /^(?:\$|\{|<|%|\[|\(|@|process\.env|env\.|configuration|options\.|builder\.|config\[|settings\.|null|undefined|true|false|string|required|changeme|change[-_]|replace[-_]|example|placeholder|your[-_]|xxx|\*{3,}|\.{3})|ci-only|example|dummy|sample|test[-_]?(?:password|secret|key|token)|redacted|\$\{|\)\s*$|=>|\(\)|\.Value$/i;

const BINARY = /\.(?:png|jpe?g|gif|ico|webp|woff2?|ttf|otf|eot|pdf|zip|gz|dump|enc|dll|exe|pdb|nupkg|snk|pfx|p12)$/i;
const SKIP_PATH = /(?:^|\/)(?:package-lock\.json|packages\.lock\.json|yarn\.lock|pnpm-lock\.yaml)$|(?:^|\/)scripts\/security\/(?:scan-secrets\.mjs|secret-scan-allowlist\.json)$/;

export const fingerprint = value => crypto.createHash('sha256').update(value).digest('hex').slice(0, 16);

/** Shannon entropy in bits per character; random secrets are usually above 3.5. */
export function entropy(value) {
  const counts = {};
  for (const ch of value) counts[ch] = (counts[ch] || 0) + 1;
  return Object.values(counts).reduce((sum, n) => sum - (n / value.length) * Math.log2(n / value.length), 0);
}

/** Findings for one line: [{rule, fingerprint}] — the value itself is not returned. */
export function scanLine(line) {
  const found = [];
  for (const rule of RULES) {
    const match = rule.re.exec(line);
    if (!match) continue;
    const value = rule.group ? match[rule.group] : match[0];
    if (rule.group) {
      // Unquoted values that are code (calls, member access, operators) are expressions, not literals.
      if (rule.quote && !match[rule.quote] && /[()[\]{}?+|&!<>]|^[A-Za-z_$][\w$]*\.[A-Za-z_$]/.test(value)) continue;
      if (PLACEHOLDER.test(value) || /^[A-Za-z_][A-Za-z_.]*\(?$/.test(value) || entropy(value) < 3) continue;
      if (/^[a-z]+(?:[A-Z][a-z]+)+$/.test(value)) continue;   // camelCase identifiers (passwordHash, tokenValue)
      if (/^\.?[\w.-]*\/[\w./-]+$/.test(value)) continue;      // file paths (".runtime/local.json")
    }
    found.push({rule: rule.id, fingerprint: fingerprint(value)});
  }
  return found;
}

function loadAllowlist(file) {
  if (!fs.existsSync(file)) return new Map();
  return new Map(JSON.parse(fs.readFileSync(file, 'utf8')).entries.map(entry => [entry.fingerprint, entry]));
}

async function scanGit(argv, onLine) {
  const child = spawn('git', argv, {stdio: ['ignore', 'pipe', 'inherit']});
  const lines = readline.createInterface({input: child.stdout, crlfDelay: Infinity});
  for await (const line of lines) onLine(line);
  const code = await new Promise(resolve => child.on('close', resolve));
  if (code !== 0) throw new Error('git exited with ' + code);
}

async function main() {
  const options = Object.fromEntries(process.argv.slice(2).map(a => /^--([^=]+)(?:=(.*))?$/.exec(a)).filter(Boolean).map(m => [m[1], m[2] ?? true]));
  const here = path.dirname(fileURLToPath(import.meta.url));
  const allowlist = loadAllowlist(path.join(here, 'secret-scan-allowlist.json'));
  const findings = new Map();       // fingerprint|rule|path → finding (first commit where it appears)
  let commit = 'HEAD', file = '', lineNo = 0, scannedLines = 0, commits = 0;
  const add = (rule, fp) => {
    const key = `${fp}|${rule}|${file}`;
    if (!findings.has(key)) findings.set(key, {rule, fingerprint: fp, commit: commit.slice(0, 10), path: file, line: lineNo});
  };

  if (options.tree) {
    await scanGit(['grep', '-I', '-n', '--no-color', '-e', '.', 'HEAD'], raw => {
      const match = /^HEAD:([^:]+):(\d+):(.*)$/.exec(raw);
      if (!match) return;
      [, file, lineNo] = match; lineNo = Number(lineNo);
      if (BINARY.test(file) || SKIP_PATH.test(file)) return;
      scannedLines++;
      for (const f of scanLine(match[3])) add(f.rule, f.fingerprint);
    });
  } else {
    // Added lines of every commit on every ref: a secret that was later deleted is still in history.
    await scanGit(['log', '--all', '-p', '--no-color', '--no-ext-diff', '--unified=0', '--format=@@commit %H'], raw => {
      if (raw.startsWith('@@commit ')) { commit = raw.slice(9); commits++; return; }
      if (raw.startsWith('+++ ')) { file = raw.slice(4).replace(/^b\//, ''); return; }
      if (raw.startsWith('@@ ')) { lineNo = Number(/\+(\d+)/.exec(raw)?.[1] || 0); return; }
      if (!raw.startsWith('+')) return;
      if (!BINARY.test(file) && !SKIP_PATH.test(file)) {
        scannedLines++;
        for (const f of scanLine(raw.slice(1))) add(f.rule, f.fingerprint);
      }
      lineNo++;
    });
  }

  const all = [...findings.values()];
  const open = all.filter(f => !allowlist.has(f.fingerprint));
  const summary = {
    mode: options.tree ? 'HEAD tree' : 'full history (--all)', commits: options.tree ? undefined : commits, scannedLines,
    findings: all.length, allowlisted: all.length - open.length, unreviewed: open.length,
    byRule: open.reduce((acc, f) => ({...acc, [f.rule]: (acc[f.rule] || 0) + 1}), {}),
  };
  console.log(JSON.stringify(summary, null, 2));
  for (const f of open) console.log(`UNREVIEWED ${f.rule} ${f.commit} ${f.path}:${f.line} fp=${f.fingerprint}`);
  if (options.json) fs.writeFileSync(options.json, JSON.stringify({summary, findings: open}, null, 2) + '\n');
  if (open.length) process.exitCode = 1;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) await main();
