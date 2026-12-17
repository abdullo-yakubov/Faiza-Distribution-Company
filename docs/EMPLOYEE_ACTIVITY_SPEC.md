# Employee activity and profile UX

## Goal
Show each employee a year of activity, active application time, completed business actions, and module distribution. Authorized managers can inspect staff within their server-enforced branch scope.

## Counting contract
- A client pulse is sent only after human input while the document is visible and the workplace is unlocked, no more than once per minute. Server time is authoritative. First pulse after a gap starts a new interval; gaps over 90 seconds add no time. Concurrent tabs share one server-side cursor per employee.
- A successful mapped business event in the existing audit trail is an action. A completed operation is a successful transition with an action in the server-side completion list; drafts, background reads and failed requests do not count as completed. The client cannot submit operation totals.
- Days use Asia/Dushanbe. The heatmap color represents completed operations; tooltips show active minutes and actions separately. Historical business events remain visible, while active time starts only after deployment.
- Telemetry has its own tables. Financial audit and business records are neither changed nor deleted by activity retention.

## Access and retention
- Employees see their own aggregates. Director and superadmin see all employees. Branch managers see only staff and activity from branches assigned to them. Other roles cannot read another employee's activity.
- Events are retained for 90 days and daily aggregates for 730 days by default. Both limits are configurable from server configuration. The API discloses the effective values.
- Historical active minutes cannot be reconstructed from earlier sessions and are not invented.

## Acceptance
- Backend, frontend, RBAC, security and regression tests cover valid pulses, idle/locked/background exclusion, completion classification, branch scoping, retention, responsive/keyboard/reduced-motion UI, and three themes.
- No commit, push or release before verification.
