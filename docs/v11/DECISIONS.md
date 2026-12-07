# V11 decisions

## Confirmed from the V11 prompt

- Target: V11.0.0, consolidating requirements from previous intermediate releases.
- Communication language: Russian; source and identifiers remain English.
- Existing repository, Git history, migrations, financial/audit data, and working changes must be preserved.
- Synthetic and isolated data are required for destructive test scenarios.
- A requirement closes only with evidence or a documented blocker.
- No unsupported claim of accounting, legal, production, or compliance readiness.

## Baseline decisions

- The pre-existing migration-file diff is not rewritten or reverted by V11 work.
- Frontend dependencies missing in the worktree were restored with `npm ci`.
- The baseline backend, unit, frontend test, and frontend build checks pass.
- PostgreSQL API suites remain isolated and sequential.
- External or owner actions are not assumed complete.

## Pending owner decisions

- QuestPDF licensing terms and any required attribution or commercial agreement.
- LICENSE selection and root SECURITY.md policy.
- GitHub branch protection and Release publication authorization.
- External accounting/legal professional validation.
- Tajik linguistic QA with a qualified reviewer.
- RPO/RTO targets and production backup/off-host infrastructure.
- Real Ollama model and hardware availability.
