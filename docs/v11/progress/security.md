# V11 security stream: progress (F-008 to F-014)

Branch: `worktree-agent-a12124a6cc66ba6ef`, based on `feature/v11-global-enterprise-upgrade` at `b8674ac` (includes `f29a1ef`).

## Test stand

- A separate PostgreSQL 18 cluster runs in the worktree's `.runtime/pgsec` on port 55492. It has its own `faiza_sec`, `faiza_sec_test` and `faiza_sec_restore` databases, so the shared `faiza_distribution_*` databases of other streams are not touched.
- The API test port is now configurable. `FAIZA_TEST_API_PORT` sets it, with 5081 as the default (`tests/support/environment.mjs`, used by `v81-harness.mjs`, `integration.mjs` and `v1012.mjs`). This stream uses API 5092 and Vite 5192.
- Common command (the variables are given in each record below):
  `FAIZA_TEST_API_PORT=5092 FAIZA_TEST_WEB_PORT=5192 FAIZA_TEST_DB="Host=127.0.0.1;Port=55492;Database=faiza_sec;Username=faiza_app;Password=…" node tests/security/v11.mjs [--only=…]`
- Baseline before any change: `dotnet build backend/FaizaDistribution.sln --nologo -v q` exited 0 with 0 warnings and 0 errors. `dotnet test … --no-build` exited 0 with 218 of 218 tests passing.

## F-008: authentication by default. Status: VERIFIED_RUNTIME

- Code: `f29a1ef` (fallback policy `RequireAuthenticatedUser`, `AllowAnonymous` on the public endpoints). This stream made no code change for F-008.
- New suite: `tests/security/v11.mjs`, sections `f008` and `spa`.
  - The allowlist contains 12 operations: health ×3, time, login, refresh, forgot/reset-password ×3, Apple ×3. Every entry exists in OpenAPI, so there are no stale exemptions.
  - Anonymous sweep over every OpenAPI operation: all **268** protected operations returned 401. The public ones answered as follows: health/time/apple-status 200, login 401 (empty credentials), refresh 401 (no cookie), reset 400, Apple start/callback 302. forgot-password returned 503 `mail_not_configured`, which is documented.
  - The same sweep with a JWT signed by a foreign key and with an unsigned `alg=none` JWT: all 268 operations returned 401.
  - Raw paths `/api/users/../audit`, `/api/%2e%2e/audit`, `/api/users/%2e%2e/audit` and `/api//users` returned 401/404/400. Unmapped `/api/*` paths are closed by the fallback policy (401).
  - With a session, `/auth/me` and `/users` returned 200. An avatar requested without a session returned 401.
  - SPA check through Vite (5192 proxied to the API on 5092): `index.html`, the application module and client routes returned 200 without a token. `/api/time` returned 200 and `/api/users` returned 401 through the proxy. An avatar uploaded and downloaded through the proxy with a token returned 200 `image/*`, and 401 without a token.
  - The SPA is served by Vite/nginx, not by the API (`frontend/nginx.conf`: `location /api/` proxy, `try_files … /index.html`), so static files cannot be affected by the API fallback policy.
- Test tightening: `tests/v1012.mjs` no longer exempts `POST /api/auth/logout` from its anonymous sweep (logout is `[Authorize]`).
- Commands:
  - `node tests/security/v11.mjs --only=f008,spa` exited 0 with **6/6 passed**.
- Residual risk: the sweep relies on OpenAPI. No endpoint in the codebase uses `ExcludeFromDescription` (checked with grep), so OpenAPI lists every endpoint. The OpenAPI document itself is published only in Development/Test.
