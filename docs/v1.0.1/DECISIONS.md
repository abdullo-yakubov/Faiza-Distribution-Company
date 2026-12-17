# V1.0.1 decisions

- D1. Canonical `ceo` is stored as the existing `director`. No data rename.
- D2. New roles `cfo`, `treasurer`, `procurement_specialist`, `driver` are added by the idempotent role seed. No user receives them automatically.
- D3. `PermissionRegistry` is authoritative for V1.0.1 endpoints. Older endpoints keep their role attributes.
- D4. `cfo` implies `auditor` (read), approves like `director`.
- D5. `treasurer` posts already approved payment requests only; cannot approve or reject. Sees all branches, but not all cashboxes.
- D6. `FinancialDutyPolicy` is unchanged: an administrator combined only with cfo/treasurer stays blocked from financial writes when duties are separated.
- D7. A user who is only a `driver` is limited to own trips and personal pages.
- D8. Only a super administrator can add roles to their own account. New blocking duty conflicts are rejected with 409.
- D9. Procurement specialist reads suppliers but does not edit the partner directory (it also holds customers).
- D10. Purchase request approval fails closed: it needs a configured `authority` limit (personal replaces role limits). No real company amounts are seeded.
- D11. Delegation covers only `read`/`approve`/`reject`, up to 90 days, never wider than the delegator's scope. It applies to V1.0.1 endpoints; older financial approvals stay role-based.
- D12. The organization chart is company-wide for anyone with `organization.read`.
- D13. Branch scope is derived from assigned cashboxes; `admin`, `director`, `cfo`, `treasurer` see all branches.
- D14. No margin or gross profit indicators: the system holds no reliable cost data.
- D15. Tailwind 4 without Preflight, `tw:` prefix, cascade layers. TypeScript, shadcn/ui, TanStack and Zod are not added.
- D16. The module menu comes from the server (`ModuleSections`); the frontend table is only a fallback.
- D17. Spec status colours are darkened in the light theme to meet WCAG AA as text.
