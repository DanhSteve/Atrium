# ADR 0002 — Create Project Phase 1 + Phase 2 Gate (Manual | AI SRS)

## Status

Accepted

## Context

Create-project wizard optimized board setup while new projects enter `deliveryPhase=requirement_analysis`. Requirement Pack was used to birth projects; product now treats Pack as **incomplete SRS**. Transition to Phase 2 (`development`) must wait until Phase 1 consolidated artifacts are approved, then offer Manual or AI setup.

## Decision

1. **Create wizard (blank only):** Identity → Roster (BA+PO) → Confirm. No pack source, no board/workflow setup, no sample cards. Force `deliveryPhase=requirement_analysis`. Landing: `/app/projects/:id/overview`.
2. **Requirement Pack = SRS (incomplete WHAT Excel).** Not the primary create-project source.
3. **Phase 1→2 gate:** When required kinds `{BG,BR,BPM,FR,UC,NFR,SCOPE}` have no non-approved active artifacts, each kind has ≥1 approved, and `criticalGapCount=0`, expose `readyForPhase2` and Overview banner.
4. **Phase 2 chooser:**
   - **Manual:** confirm methodology (optional) + `PATCH deliveryPhase=development`.
   - **AI:** reuse Blueprint/import from linked SRS pack on the **existing** project, then set `development`.
5. `/app/projects/new-ai` redirects into Phase 2 AI entry when `projectId` present; otherwise projects picker with hint.

## Consequences

- Birth project decoupled from work-item seed.
- create-from-pack remains legacy API; UX primary is Phase 2 AI on existing project.
- Gate is confirm-only (no auto phase switch).
