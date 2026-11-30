# Figure 5 conformance audit

**Vinzons DigiPath tracks municipal documents from registration through handoffs and archiving.** This audit checked main at `a91900a` against the supplied Figure 5 on November 30, Asia/Manila. It assumes Reception, Mayor, receiving offices and archive staff work concurrently. Two agents independently reviewed the Mayor and return branch and the registration, receipt and archive paths. The audit covered source and synthetic software tests.

**Verdict.** The main staff journeys work, but the current system does not meet the entire flowchart as drawn. The highest-priority defect is that changing a document type can remove a required signature from a document already in review.

## Figure 5 step-by-step

| Figure 5 step | Result on the audited revision |
|---|---|
| Prepare an outgoing document or receive an incoming document, then register | Supported. Manual Reception can select a destination such as Municipal Engineering. Admin entry and a same-office Reception case differ from the ordinary handoff path. |
| Determine whether Mayor action or a signature is needed | Conditional routing works in routine use. The signature requirement can change on a document already in review. The separate approval-only meaning needs a decision. |
| No Mayor action → send to the receiving office | Supported for ordinary manual Reception and Office flows. The direct destination has no intermediate-stop hint. |
| Mayor decision required → forward, receive and act | Ordinary signature path works with the original destination retained. Receipt-only configuration has its own behavior. |
| Rejected → return to sender → revise and register again | Staff can record the rejection, return and correction and resubmit under the same tracking number. The interoffice return itself lacks a recorded receiving confirmation. |
| Receiving office receives and updates status | The handoff records the recipient and time and updates custody on primary receipt. Outstanding deliveries block the normal next send. |
| Further routing → send again → receive | Supported, including onward forwarding of a signed document by the holding office. |
| No further routing → complete → digitally archive | Supported. Completion checks pending deliveries and the required destination receipt. Archive creation checks for a readable attachment, with a gap in identifying the final version. |

## Must fix

1. **A document type edit can remove a signature from work already in progress.** Registration reads the type flags and sends the document for signature. In a fresh database, Treasury-bound work was blocked at the Mayor, then forwarded and completed unsigned after an Admin turned off the type’s signature flag. **Fix:** record the effective requirement on the document and use it across both send routes, signing and completion. Apply later type edits to new documents by default. **Impact:** the Mayor-action gate can disappear partway through processing. [Registration](../backend/routes/documents.js#L335) · [Send-time decision](../backend/routes/documents.js#L1128) · [Type edit](../backend/routes/documentTypes.js#L43)

2. **Rejection records the originating office as holder before anyone confirms the return.** In the audit fixture, the Mayor rejected a document and its recorded custody immediately moved to Reception. No return transmission or receipt existed. **Fix:** create a return delivery between offices and change custody when the originating office confirms receipt. Keep the later release to an external sender as a separate step. **Impact:** staff can start the next action while physical custody is still unconfirmed. [Rejection update](../backend/routes/documents.js#L889) · [External return](../backend/routes/documents.js#L1163)

3. **The normal Admin form permits completion without a sending or receiving step.** The form offers destination selection to Office and Reception, and Admin registration can default to the current office. A synthetic Admin registration without a destination completed with zero transmissions. **Fix:** require the ordinary destination and handoff for new Admin registrations, or document an explicit in-office workflow if the municipality intends one. **Impact:** that entry path can skip two boxes in Figure 5. [Destination field](../dashboard/src/pages/DocumentList.jsx#L1763) · [Submission default](../dashboard/src/pages/DocumentList.jsx#L629) · [Initial handoff](../backend/routes/documents.js#L660)

## Should fix or clarify

4. **Figure 5’s approval-only branch has no distinct initial mode.** New regular intake starts as Approved for the intake workflow. The required Mayor gate is cleared by signing, while a Mayor-reception-only document can be received and forwarded without approval or signature. The audit observed that receipt-only forwarding. **Fix:** define whether a separate approval-only decision exists. If it does, record it distinctly from receipt and signature. If the municipality uses signatures for all substantive Mayor decisions, clarify the caption and show the receipt-only exception. **Impact:** staff can read the same chart as requiring different actions. [Intake state](../backend/routes/documents.js#L316) · [Approval conditions](../backend/routes/documents.js#L872) · [Signature transition](../backend/routes/documents.js#L1061)

5. **Scanner confirmation can name the wrong first office.** A Receptionist at a separate office registers a type with Mayor reception required and signature disabled for Treasury. The route builder sends it to the Mayor first, while the scanner confirmation uses the signature flag and says it was sent to Treasury. **Fix:** display the actual first delivery from the save response and label its purpose from the workflow rule. **Impact:** an operator can look for the document in the wrong queue. Confirmed by source inspection. [Scanner confirmation](../dashboard/src/components/Scanner.jsx#L2508) · [First-stop rule](../backend/utils/documentRouting.js#L52)

6. **Reception sharing the Mayor’s office cannot register that office as the destination.** The account’s assigned office is removed from the dropdown. The server refused a fictional Receptionist assigned to the Mayor’s Office when that same office was the intended destination. **Fix:** if shared-office intake is allowed, model a local receipt with no self-transfer. If separate offices are required, align legacy account assignments with that policy. **Impact:** this is an operational gap for shared-office accounts. Figure 5 does not define same-office intake. [Destination choices](../dashboard/src/components/ReceptionDestination.jsx#L4) · [Server validation](../backend/routes/documents.js#L602)

7. **The archive does not identify the final copy among several attachments.** With an original and a second candidate attached, the API created an archive without a final-file reference. The interface asks staff to confirm that a final copy is attached. **Fix:** record which existing attachment the archiver confirms and verify it is readable inside the archive operation. **Impact:** staff can retrieve the attachments but cannot tell from the archive record which one was filed as final. This affects archive evidence beyond the chart’s plain “Digital Archiving” box. [Archive form](../dashboard/src/pages/ArchiveList.jsx#L695) · [Archive record](../backend/utils/archiveWorkflow.js#L45)

## Verification

- 95 selected backend tests passed against a new PostgreSQL 18 cluster, including Figure 5 registration, revision and signature cases. Separate live HTTP probes on disposable PostgreSQL reproduced findings 1, 2, 3, 4, 6 and 7 using fictional records.
- 122 selected dashboard tests and the production build passed. Test selection excluded SMS and hardware.
- Edge 158 completed two current-build journeys through the staff interface. A direct document reached Treasury and was archived. A Mayor-first document was rejected, marked returned, corrected, approved, signed, received by Treasury, forwarded to Records, completed and archived under the original tracking number. Anonymous lookup excluded both private notes. A refused registration preserved the draft and succeeded on retry.
- The audit did not inspect the live installation or production records. It did not run physical scanner, motor, SMS or sustained load tests. This report checks the system against Figure 5 and does not recertify unrelated facilities.

No application code, production configuration, deployment or live records changed. Evidence from the disposable databases is local.
