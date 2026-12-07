# FAIZA Distribution Company V11.0.0 - Master Technical Specification

This document is the canonical V11 requirement source. Detailed source text is in `MASTER_PROMPT_V11.md`; implementation traceability is in `REQUIREMENTS_MATRIX.md`.

## Scope

V11 preserves the existing modular monolith and completes financial, ERP, security, performance, integration, operations, and release requirements identified as F-001-F-040.

## Architecture

- Domain: entities and financial invariants.
- Application: use cases, DTO contracts, policies and pure rules.
- Infrastructure: EF Core, PostgreSQL, external adapters, backups and audit.
- API: transport, authorization, composition and ProblemDetails.
- Migrator: production schema updates.
- Frontend: React 19 and Vite, RU/TG/EN localization.

## Financial invariants

- Monetary values use decimal/NUMERIC(18,2) and reject sub-cent values.
- Posted operations are immutable and corrected through reversals.
- A document requires an open cash shift for its date.
- Closed financial periods and later closed shifts block backdated financial posting.
- Period reopening requires a reason and independent operator.
- Inter-cashbox transfers remain atomic and idempotent.

## Authorization

- Authentication is the fallback policy.
- Public exceptions are explicitly marked.
- Branch scope derives from assigned cashboxes.
- ERP roles receive ERP-only access.
- Integration identities require dedicated service scopes.

## Delivery constraints

- No destructive reset, secret publication or unauthorized production claim.
- External accounting/legal/linguistic/infrastructure evidence remains an owner blocker.
- A requirement closes only with implementation evidence or explicit blocker evidence.
