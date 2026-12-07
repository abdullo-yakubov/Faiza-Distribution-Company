# V11 audit consolidation

## Source audits

| Source | Audited state | Reported basis |
|---|---|---|
| Audit A | Technical audit 7.5/10 | 218 xUnit and 20 frontend tests reported; external suites and infrastructure not repeated |
| Audit B | Architecture and technical audit | Architectural and operational findings plus hardening recommendations |
| Audit C | Claude independent audit 6.6/10 | Findings reproduced against `c9fc7b7`; environment restrictions recorded |
| Audit D | Cursor audit summary 7.4/10 | Only the supplied summary is guaranteed available |

## Consolidation policy

- Source-specific D-numbers are not cross-audited as identical findings.
- Deduplicate by root cause.
- Separate verified defects, suspected risks, missing features, verification gaps, and owner/environment blockers.
- Map source findings only to reproducible evidence or external blockers.
- Newly discovered defects are added to `DEFECT_REGISTER.md`.

## Normalized outcome

The 46 reported findings normalize to F-001 through F-040:

| Domain | Requirements |
|---|---|
| Financial core and periods | F-001 through F-007 |
| Security and integration | F-008 through F-016 |
| ERP workspaces and workflows | F-017 through F-023 |
| Architecture and performance | F-024 through F-029 |
| Resilience and operations | F-030 through F-035 |
| Diploma, legal, localization, AI, and documentation | F-036 through F-040 |

Each requirement has a single closure record in `REQUIREMENTS_MATRIX.md`. Closure requires implementation evidence, existing-satisfaction evidence, justified non-applicability, or an explicit external blocker.

