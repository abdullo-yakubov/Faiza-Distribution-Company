# V11 security audit

## Verified

- Anonymous access is denied by the default authorization fallback.
- Login, refresh, recovery, Apple status/start/callback and health probes have explicit public allowlist entries.
- CSRF header and foreign-Origin checks pass in the security suite.
- Refresh reuse revokes successor sessions and logout/session reset behavior passes tests.
- Cashbox access and role boundaries pass security and catalog suites.
- Secret scan and `.env.example` controls remain in CI.

## F-010 facts (read from code, 2026-12-09)

### Rate limiting

- ASP.NET Core rate limiter, fixed one-minute window, no queue, partitioned by client IP (`RemoteIpAddress`;
  in Production behind `ForwardedHeaders` with mandatory `KnownProxies`, `ForwardLimit = 1`). Rejection: 429.
- Defaults per minute (`RateLimitPolicies.cs`, override `RateLimits:<policy>`): login 15, password 10, session 120,
  backup 10, search 60, analytics 60, assistant 20, jobs 10, integration 120.
- Login has an additional database lockout (`AuthEndpoints`): 5 failures per login+IP or 10 per login from any IP
  in 15 minutes return 429 `login_locked`; a workstation with a successful login in 30 days is exempt from the
  account-wide counter only (protection against deliberate lockout). Counters exist for unknown logins too.
- Workplace unlock: 5 wrong passwords revoke the session. 2FA codes: 5 failures per 15 minutes.
- Integration clients (F-013) additionally have an individual per-client limit (1-1000/min, default 60),
  checked after the secret is verified; the IP partition is deliberately not split by the unverified client id.
- Limits are per process (in memory); several API replicas multiply them. Recorded as residual risk.

### CSRF

- Access tokens are bearer tokens held in memory; only the refresh cookie is ambient. It is `HttpOnly`,
  `Path=/api/auth`, `SameSite=Strict` in every shipped configuration, `Secure` mandatory in Production.
- Non-GET `/api/auth/*` requests with the refresh cookie require `X-Faiza-Request`; a present `Origin` must be
  a configured frontend origin or the API origin (`RequestMiddleware`).
- Hardened in V11: Production now refuses to start when `RefreshCookie:SameSite` is `None`
  (`RefreshCookieSettings.IsProductionSafe`), so the cookie cannot be made cross-site by configuration.

### Password hashing

- PBKDF2-HMAC-SHA512, 600 000 iterations, 16-byte random salt, 32-byte output, stored as `salt:hash` (Base64),
  compared with `CryptographicOperations.FixedTimeEquals`; unknown logins are verified against a decoy hash
  to equalise timing. Password policy: at least 10 characters with letters and digits, at most 256 on login.
- Matches the OWASP 2023 recommendation for PBKDF2-SHA512 (210 000+). The stored format has no algorithm
  version prefix; any future parameter change needs a versioned format and rehash-on-login (not required now).
- Evidence: `SecurityConfigurationTests` recomputes the stored hash with the stated parameters.

## F-013 integration service accounts

- `IntegrationClient` (table `IntegrationClients`, migration `V11IntegrationClients`) is bound to a separate
  active employee account; roles are re-read from the database on every request.
- Credentials: `Authorization: Integration <clientId>.<secret>`; secret is 256 random bits, stored as SHA-256,
  shown once (`Cache-Control: no-store`), never logged (`data_*` audit uses a field allowlist).
- Six scopes map one-to-one to Integration API routes; unknown routes are closed. A client writes and reads
  only its own `system`. Credentials are rejected outside `/api/integration/v1`.
- Rotation keeps at most two secrets: the previous one stays valid for 1-168 hours (default 24) or until
  `finish-rotation`; deactivation revokes both.
- Audit: `integration_client_created/rotated/rotation_finished/deactivated`, every call
  (`integration_client_call` with scope, status, current/previous secret) and every denial
  (`integration_client_denied`: invalid secret, inactive client or user, scope, system).

## F-016 server-authoritative permissions

- `GET /api/auth/permissions` (authenticated) returns roles from the database, visible sections and action
  abilities including separation of duties. The UI hides navigation and actions from this answer; the local
  role matrix is used only until it arrives. Hiding is not authorization: every route keeps its own checks.

## In progress

- Live API evidence for `tests/v11-security.mjs` (written, not yet run in this iteration).
- Server-authoritative permission parity for every ERP route and action.
- Administrative UI for integration clients (API only so far).

## External blockers

- Independent penetration testing.
- Production credential rotation and key-management evidence.
- Branch protection and GitHub administrator configuration.

## F-014: secret scan of the git history (2026-12-09)

- Tool: `gitleaks` is not installed on the workstation, so the repository scanner
  `scripts/security/scan-secrets.mjs` was used (CI runs both: the scanner as a gate, gitleaks `dir` as a gate and
  gitleaks `git` over history as an informational step until the owner reviews its baseline).
- Scope: every commit reachable from any ref (`git log --all -p`, added lines): 180 commits, 205 281 lines in the last
  run (the count grows while parallel V11 branches commit); plus the HEAD tree (`--tree`, 96 015 lines). History was **not** rewritten.
- Output is redacted by design: a finding shows rule, commit, path, line and a 16-hex sha256 fingerprint; values
  are never printed or stored. Reviewed findings are listed in `scripts/security/secret-scan-allowlist.json`
  (fingerprint + reason only).
- Rules: private keys, AWS/GitHub/Slack/Google/OpenAI-Anthropic/Telegram tokens, JWTs, URL credentials and literal
  password/secret/token/key assignments (placeholders, variable references and code expressions excluded).
- Result: 17 findings in history, all reviewed and allowlisted, **0 unreviewed** (exit code 0); HEAD tree: 13
  findings, all allowlisted, 0 unreviewed. All of them are deliberately wrong passwords for negative tests,
  passwords of synthetic users created in disposable test/e2e databases, a repeated test-only JWT key used by the
  API started by the test suites, or a variable reference. No provider token, private key or production
  credential was found.
- `.env.example` (first added in 7d44676) contains only `change_..._to_...` placeholder texts, not credentials;
  the CI step "Templates carry no credentials" additionally requires empty values for the secret keys.
- Limits: a pattern scanner cannot prove absence of secrets (custom formats, encoded values). If a real
  credential is ever found, rotate it — the history keeps it. Owner action: confirm that no listed placeholder
  or test value was ever reused for a real system.

## F-015: dependency audit (2026-12-09)

| Check | Result |
|---|---|
| `dotnet list backend/FaizaDistribution.sln package --vulnerable --include-transitive` | 7 of 7 projects: no vulnerable packages (nuget.org) |
| `npm audit` (frontend) | found 0 vulnerabilities |
| `npm audit` (tests/e2e) | found 0 vulnerabilities |

Applied (patch level, commit `build(deps): apply safe NuGet patch updates`): Microsoft.AspNetCore.OpenApi
10.0.15→10.0.16, Microsoft.AspNetCore.Authentication.JwtBearer 10.0.3→10.0.16 (pulls Microsoft.IdentityModel 8.19.2),
Npgsql.EntityFrameworkCore.PostgreSQL 10.0.3→10.0.4, Microsoft.EntityFrameworkCore.Design 10.0.3→10.0.15
(aligned with the EF Core 10.0.15 that Npgsql 10.0.4 resolves; 10.0.16 broke the Migrator build with CS1705),
Microsoft.NET.Test.Sdk 17.14.1→17.14.2, xunit.runner.visualstudio 3.1.4→3.1.5. After the update: build 0 errors,
xUnit 236/236 passed, `dotnet restore --locked-mode` succeeds, NuGet audit still clean.

Documented, not applied:

- Major: EF Core / ASP.NET Core / Npgsql 11.x, Microsoft.NET.Test.Sdk 18.x, xunit.runner.visualstudio 4.x — need a
  .NET 11 migration decision and the full API/E2E suites.
- OpenTelemetry 1.21.0 — pulls System.Diagnostics.DiagnosticSource 11; kept at 1.20.x on purpose.
- QuestPDF 2026.2.4 → 2026.9.2 — licence terms must be confirmed by the owner first (F-037).
- npm minor updates without known vulnerabilities (react/react-dom 19.2→19.3, recharts 3.3→3.11, fonts,
  playwright-core 1.56→1.65): require the frontend tests, build and the browser E2E run, which were out of scope
  for this stream; scheduled for a dedicated update with full regression.
