# FAIZA 1.1: contracts between parallel work packages

Decisions here are fixed. If something cannot be implemented as written, implement the closest variant and report it.

## Shared rules
- Edit ONLY files your package owns. Need a change elsewhere: describe it in your report ("Needed from others").
- Write code only: no build, no tests, no servers, no database, no `dotnet ef`, no npm install, no git commands that change state.
- Never touch `Migrations/`, `CashDbModelSnapshot.cs`, `.env`, `.runtime/`, credentials.
- Keep each file's line endings and style. UI strings: `t('...')` literals, with tg and en entries in your own dictionary files.
- Do not weaken: Serializable posting, lock order operation -> cashbox -> shift, immutability triggers, audit, idempotency, branch isolation, server permissions, 2FA.
- No hex colours in new CSS: only `var(--...)` tokens. Tokens guaranteed to exist: --bg --surface --text --muted --border --primary --success --warning --danger, --sp-1..--sp-7 (4 8 12 16 24 32 48 px), --radius-sm --radius-md --radius-lg, --shadow-sm --shadow-md, --fs-xs --fs-sm --fs-md --fs-lg --fs-xl. (Package 7 adds the missing ones as aliases.)

## Integration API (package 1 implements; 2 and 3 consume)
`GET /contract`: existing `version` stays "1.1" (old clients and tests compare it), new field `apiVersion: "1.2"`.

`GET /events`: every v1.1 field stays. `payment` gains `description`, `cashbox {code,name}`, `counterparty {externalId,name,taxCode} | null`, `category {name}`, `reversalOfNumber`, `transfer {id, from:{code,name}|null, to:{code,name}|null} | null` (a side is null when that cashbox is outside the caller's access). `externalId` only for the calling system, else null. An employee JWT has no system: optional query `system`.
`GET /events/{eventId}`: one published event in the same shape (scope events:read); 404 when foreign, unknown or unpublished. Needed to retry a rejected document after the cursor moved on.

`PUT /counterparties/{externalId}` body `{system,name,kind,taxCode}`, scope counterparties:write. 200 `{exchangeId,entityType,entityId,externalId,updated}`; 404 `integration_unknown_counterparty`. Audited with old and new values. A later POST with the NEW data is a replay (200), with other data still 409.

`POST /events/{eventId}/acknowledgement` body `{system,status,externalNumber,error}`, scope `acknowledgements:write`. `status` is `accepted` (externalNumber required, <=100) or `rejected` (error required, <=1000).
Response 200 `{eventId,system,status,externalNumber,error,acknowledgedAt,replayed}`. Same data again: 200 `replayed:true`. rejected -> accepted and rejected -> rejected with another reason: allowed. accepted -> anything different: 409 `acknowledgement_conflict`. Foreign or unknown event: 404. Never changes the cash document.
Table `IntegrationAcknowledgements`: unique (System, EventId). Events themselves are immutable (trigger), so state lives here.

## Staff API for the exchange screen (package 1 implements; 3 consumes)
Bearer JWT; administrator and accountant; read-only; restricted to allowed cashboxes. Filters everywhere: `system, day (yyyy-MM-dd), cashboxId`.
- `GET /api/exchange/summary` -> `{system, systems:[string], state:"ok"|"errors"|"offline"|"not_configured", lastExchangeAt, waiting, accepted, rejected, authFailure:{at,clientName}|null}`. Offline: no successful call of an active client for more than 24 h, or an authFailure newer than the last success.
- `GET /api/exchange/documents?status=waiting|accepted|rejected&page=&pageSize=` -> `{page,pageSize,total,items:[{eventId,sequence,eventType,documentNumber,date,type,amount,cashboxId,cashboxCode,cashboxName,counterpartyName,status,externalNumber,error,acknowledgedAt}]}`
- `GET /api/exchange/documents.csv` same filters, formula-injection guard, 10000 row cap (413).

## Voucher verification (package 8 implements backend, PDF and page; 5 wires the route)
QR content: `<public base URL>/#/verify?q=<operation id>`; nothing else about the document. `GET /api/operations/{id}/verification` -> `{id,documentNumber,date,type,amount,status,cashbox:{code,name},isReversal,reversedByNumber,postedAt}` with the normal cashbox access rules.

## Frontend components
Package 5 wires them (lazy) in App; owners implement exactly these exports and props. Each loads its own data through `services/api.js`.
- `pages/ExchangePage.jsx` `ExchangePage({boxes,currency})`, route page `exchange` (admin, accountant), opened from Settings and Ctrl+K. (package 3)
- `pages/AccountantStart.jsx` `AccountantStart({user,boxes,currency,go,canOpen})`, `go(page, changes?)`. (package 3)
- `pages/CashierStart.jsx` `CashierStart({user,boxes,boxId,currency,revision,onBox,onOperation,onOpenShift,onCloseShift,onDocument,onAll})`; `onOperation('income'|'expense')`. (package 4)
- `components/ShiftDialogs.jsx` `OpenShiftDialog({box,currency,onClose,onDone})`, `CloseShiftDialog({box,currency,onClose,onDone})`; they load and submit themselves. (package 4)
- `components/OperationDialog.jsx` keeps its props. In `kind:'operation'` the payload may contain `postNow:true`; App strips it, creates the draft, and when `!requiresApproval` posts it with `expectedVersion`. (package 4 dialog, package 5 App)
- `components/OperationResult.jsx` `OperationResult({operation,currency,posted,onPrint,onAnother,onClose})`: App opens it after postNow. If posting failed after the draft was created, App keeps the draft, shows the error and opens the draft card; it must not create a second draft. (package 4)
- `pages/VerifyPage.jsx` `VerifyPage({documentId,currency,onOpen})`, route page `verify`, every role allowed to read operations, not in the menu. (package 8)

CSS of the UI packages: `styles/features/<exchange|cashier|shell|verify>.css`, imported by the component that uses it.
Dictionaries (already wired into tg.js and en.js): package 3 `*-v12-exchange.js`, 4 `*-v12-cashier.js`, 5 `*-v12-shell.js`, 6 `*-v12-enterprise.js`, 8 `*-v12-verify.js`.
