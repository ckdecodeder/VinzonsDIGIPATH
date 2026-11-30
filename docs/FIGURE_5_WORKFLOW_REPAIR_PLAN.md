# Figure 5 workflow repair plan

**Implemented locally November 30 for the December 2 defense.** The changes are on main, based on `cbe57a1`. The workflow uses the existing document, transmission, receipt, timeline and archive records.

## 1. Register the intended receiving office

Replace the locked Mayor destination on Reception’s Register form with a required selection from the office directory. Label it **Final receiving office** so staff can distinguish it from the first stop. Show the calculated first stop before saving. Check the default form state, submission payload and form reset together. Preserve the selected office if a save fails.

Reuse the server’s existing route builder as the authority. A direct document for Treasury goes from Reception to Treasury. A signature-required document for Treasury goes from Reception to the Mayor first, then to Treasury after signing. If the Mayor is the intended final recipient, create one delivery there. Reject a missing or removed destination on this manual registration path before creating a record. Trace other registration callers before changing shared validation so an unrelated workflow does not acquire a new requirement.

**Done when:** each case has the right final destination and exactly one initial delivery. After the Mayor signs a Treasury-bound document, completion stays blocked until Treasury confirms receipt. A failed save preserves the draft and creates no partial registration.

## 2. Record what was corrected before resubmission

Keep the existing **Resubmit corrected document** action. Open a short form asking **What was corrected?** A required staff note works for both a replaced digital file and a correction made on paper. Keep attachment replacement available through the existing edit flow. A note records staff testimony; it does not independently verify the contents of a paper revision.

Pass the trimmed note from DocumentList through the App handler and document service to the resubmission endpoint. Validate it on the server. Record the note, actor and time in the staff timeline alongside the existing rejection event. Keep the same document ID, tracking number, original intake office and final receiving office. Reuse the current transaction and document-state guard so the audit event and next handoff succeed together. Keep rejection and correction narratives off public tracking.

**Done when:** blank or whitespace-only notes and requests from an unauthorized office leave the record untouched. Double-clicks, concurrent submissions and retries after a lost response leave one resubmission event and at most one new Mayor delivery. A failed handoff leaves the document available for correction. Complete one rejection → return → correction → Mayor review → final receipt run with the same tracking number.

## 3. Agree on what “for information” means

**Recommended interpretation for approval:** an information-only document addressed to the Mayor follows the receiving-office branch. The Mayor is the final recipient and can complete processing after confirmed receipt. Only documents requiring a decision or signature use Figure 5’s Mayor-action diamond. This preserves the existing tested information-only workflow. Clarify the figure or its caption and the staff-facing option, then verify that selecting “for information” cannot bypass a signature requirement imposed by the document type.

If the municipal workflow owner instead requires an explicit acknowledgment for information-only requests, use the existing **Acknowledge** action. Enforce it before completion on the server and expose the same rule in the dashboard. Receipt and acknowledgment remain distinct events. If a separate office is the intended final recipient, its delivery and receipt are still required. Record the chosen policy before changing the existing test that permits completion on receipt. Confirm separately whether a document type marked for Mayor reception alone requires any decision beyond receipt.

## Verification and release

| Order | Exercise with fictional records | Evidence to retain |
|---|---|---|
| 1 | Reception registers a direct item for Treasury and a signature-required item for Treasury. | Staff screenshots of the selected final office, first delivery and receipt. Attempt onward routing before signature and record the refusal. |
| 2 | Mayor rejects the signature case. Reception records return to sender, receives the revision and resubmits it. Mayor receives and signs. | Same tracking number, original rejection, staff correction note and single new review delivery. Public lookup contains neither private narrative. |
| 3 | Treasury receives the revised item, forwards it to another office and attempts early completion. Final holder receives, completes and archives. | Each receipt changes custody as expected. Pending delivery prevents completion; archived record has its final attachment and visible history. |
| 4 | Send an information-only item to the Mayor as final recipient, then compare with a signature-required item. | Evidence that only the approved policy permits completion and that signature-required work remains blocked until signed. |

Run targeted workflow and dashboard tests, disposable PostgreSQL integration tests, the production build and a multi-session browser rehearsal. Exercise the two most important branches using the actual staff controls. Record observed results separately from source inspection. Keep legacy completed records and historical timeline entries intact; identify any already-open record with an ambiguous final office for staff review. SMS and hardware testing are outside this plan.

**Sequence and recovery.** Settle the policy wording first. Implement routing and resubmission as separately reversible batches on main. Coordinate the resubmission client and API release because older clients send no note. Rehearse on December 1 if available. If a branch fails, report that branch as open and use only the verified demonstration path on December 2. A rollback restores matching client/server code and retains recorded events and attachments. Commit, push, deployment and live data changes require separate authorization.

## November 30 implementation and verification

- Both manual Reception registration screens show the final receiving office and the first stop. The server rejects unavailable offices and stale document-type selections.
- Resubmission requires a private correction note. The timeline and new handoff are saved together, and a repeated submission keeps one correction event on the original tracking number.
- The office holding a signed or acknowledged document can forward it from Documents or Transmissions. The receiving office confirms receipt before acting. Information-only requests to the Mayor retain the existing receipt-based behavior. The interpretation is recorded in [diagram notes](DIAGRAM_NOTES.md).
- The dashboard build passed. The selected dashboard suite passed 122 tests, and 23 HTTP and workflow tests passed on disposable PostgreSQL. These covered stale choices, rollback, retries, sign-off, custody, further routing and archiving.
- Edge 158.0.4370.45 verified the failed-save dialog, preserved draft and successful retry. The staff screens carried the direct case through Treasury to archive. The revised case kept one tracking number from rejection through correction, Mayor approval and signature, Treasury forwarding, Records receipt and archive. Anonymous tracking excluded both private narratives. The temporary PostgreSQL server stopped.
- The earlier implementation record below describes broader historical work. November 30 verification used fictional records and covers the repairs above. Deployment and verification on the presentation installation remain pending.

## Earlier implementation record — November 27

Prepared 2026-11-27 against main at 3a84862. The target is compliance with the proposed municipal sending and receiving process in Figure 5. The first batch now enforces primary receipt locally. The Mayor-first acceptance case passed against disposable PostgreSQL for three registration paths. Historical reconciliation, staff acceptance and the later batches are outstanding. See CHANGELOG.md for validation and deployment state.

## Policy to confirm with Records and the Mayor’s Office

Treat the receiving office named at registration as a required stop. A later office holding the document may forward it, including after signature. A copy receipt never transfers custody. Preserve the current wait for outstanding copies until staff decide whether copies are informational. Figure 5 leaves copy handling unspecified.

Distinguish Mayor reception, substantive approval, and signature. Ask staff which types can proceed on approval alone and who may act for the Mayor. Until classified, preserve the existing signature requirement on types that currently need signing. An intake verification or acknowledgement must never satisfy a required signature. Use the existing role and office assignments unless staff explicitly change delegation policy.

## Implementation order and acceptance

1. **Enforce the registered destination before completion (audit 1).** Trace manual, scanner, and pending-scan registration through the first transmission. Retain the original required destination separately if existing persisted fields cannot distinguish it reliably from later stops and copy recipients. In the completion transaction, check confirmed primary receipts for the current routing cycle, clearance, custody, and open transfers. A matching office name in the route plan is insufficient. Reuse the check for archive eligibility so a previously completed but inconsistent record cannot be newly archived unnoticed. Show the missing office and next action on the Documents screen. Test direct registration, Mayor as final destination, a later receiving office, copy-only receipt, cancellation, repeat visits, and completion racing with forwarding. A signed document for B must refuse completion at Mayor and permit it after B confirms receipt.

2. **Unify Mayor decisions and freeze the requirement (audits 2 and 4).** Store the effective requirement on each new registration, including scanner registration. Use it in review, signing, send, completion, lists and action controls. Apply type configuration edits prospectively. Route dedicated signing and generic status updates through the same validated transition, preserving supported clients and recording one decision. While signature is outstanding, either suppress acknowledgement or record it without disabling signing. Check role, current office, transit state, and receipt before recording the decision. Test both entry points, approval-only if adopted, a wrong-office actor, duplicate clicks, and a type edit while a record is open. Verify clearance, status, actor, timestamp and next permitted action together.

3. **Make signed forwarding consistent (audit 3).** Put the agreed authority and status check in the existing handoff service under its document lock. Pass the authenticated actor from both send routes. Preserve the special first handoff for registration or resubmission pending Mayor review. Align Documents and Transmissions controls and messages. Exercise the same role, office and status cases against both endpoints. After B receives a signed record, B can send to C, C must receive before acting, and the former holder and copy recipient cannot send as B. Include any explicitly authorized administrative exception in this matrix.

4. **Track returns and make resubmission truthful (audits 5 and 6).** Require a reason. For an interoffice physical return, create a return transmission to the actual origin and update custody on confirmed receipt. Reuse handoff locking and receipt history with an explicit return purpose so ordinary outbound rules still reject rejected documents. Handle rejection at the origin without a self-transfer. Reception records release to an external sender separately. On correction, retain the tracking number and revision history, reset the relevant clearance, and require fresh evidence for the revised cycle. Commit resubmission and its handoff together; use existing post-save handling for secondary logs and notifications. Test internal and external return, mistaken recipient, repeat confirmation, failed transaction, and successful commit followed by notification failure. Staff must see the saved revision and a single new handoff.

5. **Identify the final archive copy (audit 7).** Let the authorized archiver confirm one existing attachment, including when there is only one. Validate that the selected attachment belongs to this document and is readable at archive time. Record its stable reference with the archive in the existing transaction. Check which edits, replacements or deletion paths could invalidate that reference; preserve the archived version wherever required. Show the selected file on archive detail. Test an original scan plus a later signed scan, missing file, stale selection, concurrent replacement, duplicate archive, and restore. A previous archive with unknown final copy must remain identifiable as historical.

## Callers and evidence

Start in backend/routes/documents.js, transmissions.js, documentTypes.js and archives.js, and backend/utils/documentRouting.js, documentHandoffs.js, workflowGuard.js and archiveWorkflow.js. Trace model definitions, database initialization and existing migration paths before choosing storage changes. Search for each changed field or action across API projections, dashboard services, Documents, Transmissions, registration, scanner, archive, tracking, reports, timeline labels, fixtures and tests. Preserve office-scoped access and public tracking privacy. Reuse existing status names, services, receipt confirmations and submission guards wherever their meaning holds.

Run focused rule tests per batch. Extend the existing PostgreSQL/HTTP integration suites on a disposable database for transaction, concurrency, authorization and retry cases. Run the full backend and dashboard suites and dashboard production build. Exercise staff screens with synthetic records for direct delivery, Mayor-first delivery, rejection and resubmission, repeated routing, and final archive retrieval. For each journey compare the visible action, HTTP outcome, stored custodian, receipts, decision history and archive reference. Record actual passes, skips and failures separately.

## Existing records, rollout and recovery

Use additive, initially optional fields only where current records lack the required fact. Classify legacy records with synthetic fixtures first. Derive a destination or decision only where historical evidence is unambiguous. An old Signed label alone cannot establish clearance, and a sole attachment alone cannot establish staff selection. Flag ambiguous active records for authorized review before completion or archive. Keep prior archives readable. Report aggregate counts before proposing any historical write.

Work on main. Record intended and actual work per batch in CHANGELOG.md. Before a separately authorized release, verify database and scan-file backup and restore on an isolated target, verify old/new schema compatibility, and follow the existing deployment plan. If reverting the application would re-enable unsafe transitions, pause affected writes during recovery. Retain additive fields and recorded decisions until reconciliation is complete. Staff acceptance and live verification are separate from local test success.
