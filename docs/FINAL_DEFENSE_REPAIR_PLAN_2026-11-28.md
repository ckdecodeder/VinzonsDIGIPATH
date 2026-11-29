# December 2 defense repair plan

**Status on November 30: implemented locally on main.** The user approved the narrowed November 28 plan. The source baseline is `eda1609`; the repairs are uncommitted. Finding numbers follow the [system audit](FINAL_DEFENSE_SYSTEM_AUDIT_2026-11-28.md). The [operation plan](PERFORMANCE_AND_DEPLOYMENT_PLAN_2026-10-28.md) governs any subsequent release.

## Decisions included in the proposal

- Public tracking would show the reference, controlled workflow status, relevant dates and official office names. Timeline entries would use approved event labels. Staff retain access to the existing detailed record. Public subject, sender, rejection narrative, free-text details, internal IDs, RFID tags and custom office descriptions would be excluded, including from nested objects and browser rendering.
- Logout would end the current login across its tabs. Independent logins would continue. A password change by the user or an administrator would end every existing login for that account and prompt a fresh sign-in. At cutover, existing tokens without the new session identity would require one fresh login.
- Approval would authorize local repairs and the software checks below on main. SMS work and hardware testing, including simulations, are outside this plan. Publication and live database changes require separate approval.

## Work allocation and sequence

Use four concurrent roles: one integration lead and three implementation agents. The lead owns the changelog, shared test setup, cross-component contracts and final acceptance. Each agent owns one set of files at a time. Lock down shared routes, models and integration fixtures before concurrent edits. Give reviewers a different workstream from the one they implemented.

| Target in Manila | Work | Exit evidence |
|---|---|---|
| Nov 28, after approval | Lead confirms scope, branch, public fields and session behavior, then prepares disposable fixtures. | Each finding has an owner and a software check or source review. |
| Nov 28–29 | Agent A handles scanner and public tracking (#1–2). Agent B handles authentication (#3). Agent C owns directory writes and notifications to other desks (#4, 5, 9, 10). | Focused regressions pass. The lead reviews schema compatibility and cross-desk behavior. |
| Nov 29–30 | As owners finish, reassign A to notification concurrency (#6), B to collection paging (#7), C to official reports (#8). Serialize any shared-file edits. | Database concurrency tests, pagination cases, and before/after report evidence pass. |
| Dec 1 | Lead runs the selected software tests and production build, coordinates cross-review and records the revision. | Two-desk browser rehearsal and list of outstanding defects. |
| Dec 2 | Present the rehearsed browser workflow with a fictional document. | Staff can trace the document from registration to receipt and export. |

Dates are targets. A failed acceptance check keeps the associated feature open. If time runs short, prioritize findings 1–5 and the end-to-end rehearsal. Do not introduce an unverified change to the presentation setup to meet a date.

## Repairs and evidence required

| Audit item and code to inspect | Smallest proposed repair | Acceptance evidence |
|---|---|---|
| **1. Motor command** — root and packaged scanner source | Require backend confirmation before starting the remote diagnostic and keep the packaged copy in sync. | Source review only. Trace the rejection and timeout paths and compare the two copies. Runtime behavior remains unverified. |
| **2. Public tracking** — tracking API, login page, polling tests | Build an explicit public response at the server. Align the existing tracking card with that contract, including rejection and missing-office states. | Synthetic rejected, routed and RFID records contain distinctive private strings. Assert exact top-level and nested fields and absence of every private string in the full response. Browser still shows progress after refresh. Authorized staff can still see the full record. |
| **3. Session revocation** — token creation, HTTP middleware, realtime hub, both password routes and dashboard account flows | Use a durable per-login identity. Check it on HTTP and socket authentication. Invalidate the current login on logout, invalidate all account logins atomically with a password change, and close affected open sockets. Trace expiry, reconnect and failed logout responses. Prepare an additive schema change and deployment order for existing databases. | Two independent logins; test logout, self-service change, admin reset, reconnect, service restart, legacy token, fresh login and database failure. Confirm other accounts remain signed in. Verify upgrade on a populated disposable schema, not just a fresh schema. |
| **4. Office deletion** — office route, route planning and assignment | Extend the deletion guard to pending route steps, queued offices and unconfirmed required destinations. Identify all assignment writers and use a shared locking rule where deletion can race with an assignment. | Reception → Mayor → final office blocks deletion of the final office before its first transmission. Test legacy rows, an unused office, and two simultaneous transactions assigning and deleting the same office. No dangling reference. |
| **5. Directory consistency** — office and document-type create/update/delete, activity log | Use the existing transaction helper for the directory and log writes together. Send the success response and client update after commit. | Inject a real log-write failure for each mutation shape. Database state is unchanged, no success event is emitted, and an intentional retry produces one change and one audit record. |
| **9. Document-type updates across desks** — same routes, dashboard invalidation and form | Publish the existing document-type and log invalidation after commit. Preserve the active registration draft. | Two open staff sessions observe create, rename and delete without a manual reload. Typed fields survive; a deleted selection calls for a valid replacement. A rolled-back edit causes no refresh event. |
| **10. Approval flags** — same document-type create/update routes | Accept JSON booleans only. Omitted fields default to false on create and retain their previous value on update. | Test both flags with true, false, omitted, null, numbers and strings; invalid input returns a field error without a write. Verify the current dashboard payload still succeeds. |
| **6. Notification read state** — notification routes and bulk update | Make adding a reader atomic in PostgreSQL while retaining office and role visibility. Restrict any wrapper change to callers with verified matching semantics. | Overlapping users on separate connections do bulk/bulk and bulk/single reads. Both IDs survive exactly once, hidden rows remain unchanged and repeated reads are harmless. |
| **7. Complete collection reads** — document summaries and activity logs | Use stable ordering and a bounded continuation key for these two collections. Preserve the existing numbered API and existing behavior for other consumers of the shared collector. | With synthetic documents and logs, delete an earlier row between pages and verify each surviving row appears once. Cover tied timestamps, inserts, final pages, cancellation and office scope. |
| **8. Official Word reports** — report route, municipal date helpers, document scope | Push relevant range and scope filters into database queries and fetch only lookup records needed to label selected rows. Check stored date-only and timestamp text formats before changing comparisons. | Compare all five categories against known fixtures for office and global users, including Manila midnight, open bounds and an in-range transmission/archive for an older document. On identical large synthetic history, record rows fetched and elapsed time for a one-day report before and after. Preserve totals and labels. |

Before editing browser code, the assigned agent runs the requested Modern Web Guidance search for the actual client pattern, retrieves matching guidance, and checks the change against it. Prefer existing dashboard components and API helpers. A new dependency needs a concrete gap in the current stack.

## Integration, rehearsal and recovery

1. **Regression run.** Use a disposable PostgreSQL cluster. Select backend, dashboard and startup cases by file and test name so mixed suites run only the in-scope software cases. Build the dashboard and report the selected results and exclusions separately.
2. **Browser run.** Use two staff sessions and an anonymous window. Manually register a fictional document with sender messaging disabled. Route it through the Mayor to its final office, receive it, check public tracking, archive it and export the report. Verify logout, password reset, realtime updates and draft preservation.
3. **Go/no-go.** Rehearse the software workflow with fictional records. If privacy or session checks fail, keep the candidate off public access. Record the browser, revision and outcome.
4. **Rollback.** Keep each repair batch independently reversible on main and preserve unrelated edits. For directory transactions, pagination and reports, revert matching server/client contracts together where needed. A security rollback must preserve public redaction and revoked sessions; if the former version cannot enforce them, disable affected access until a forward repair is verified. Before any later live schema operation, document backup, tested restore, compatibility and rollback order. Keep credentials and records out of the log.
5. **Handoff.** Complete the changelog and link evidence for each finding. Report implemented, locally verified, deployed and live-verified states separately. List any remaining defect by finding number, owner and effect on the defense.

## Local verification completed November 30

| Findings | Observed result |
|---|---|
| 1 | Both scanner source copies match. A failed Executing update leaves the diagnostic through the existing exception handler before the motor call. Source inspection only. |
| 2–3 | The anonymous response passed the nested-field privacy regression. Independent sessions, revocation, restart, a populated schema upgrade, database failure and an in-flight WebSocket handshake were checked. A self-service password change returned the affected browser to sign-in. |
| 4, 5, 9, 10 | Disposable PostgreSQL checks covered concurrent office deletion and assignment, both lock orders, all six directory mutations under injected log failure, and strict Boolean inputs. In Edge, another desk created, renamed and deleted a document type while Reception was typing. The draft survived and required a new selection. |
| 6–8 | PostgreSQL checks covered concurrent notification reads, scoped continuation queries, and all five Word report categories. Client tests cover cursor cycles, cancellation, tied creation dates, secondary receipt dates, nulls and database ID tie order. In one synthetic one-day summary over 1,006 documents, the application fetched 8 rows versus 1,012 at baseline. One timing sample was 28.9 ms versus 61.5 ms. |

**Regression evidence.** The selected backend run passed 88 tests. Focused directory, session, realtime and report checks also passed; counts overlap. The final dashboard selection passed 122 tests and the production build passed. A startup readiness probe timed out during the combined run and passed in the isolated rerun of five startup checks.

**Rehearsal.** Edge 158.0.4370.45 used four fictional staff logins and an anonymous window against a disposable PostgreSQL database. Registration, live directory updates, public tracking and return to sign-in exercised the browser interface. Mayor and final-office handoffs, completion, archiving and Word export used authenticated requests from those browser sessions. No production records were used. The temporary database service was stopped.

**Release status.** Local software verification is complete. SMS and simulated or physical hardware tests were excluded. No commit, push, live schema change or deployment. A rollout creates the additive login session table and requires existing users to sign in again. If rolling back session enforcement, invalidate previously issued tokens before reopening access.
