# ADR 0001 — Project deliveryPhase & Phase 1 Requirements Analysis domain

## Status

Accepted

## Context

Atrium projects expose a fixed Development-oriented hub menu and an operational `Project.status` lifecycle. Users cannot tell which delivery stage they are in, and RequirementPack Excel intake is not a full BG→BR→BPM→FR→UC→NFR governance catalog.

## Decision

1. Add **`deliveryPhase`** on Project, **orthogonal** to `status`:
   - `requirement_analysis` | `delivery_planning` | `development` | `qa_uat` | `release_handover`
2. Existing documents missing the field coerce to **`development`** (preserve current menu). New projects default to **`requirement_analysis`**.
3. Phase-aware nav allowlists; `development` menu ≡ current suite post-select nav.
4. Analysis domain in **project-service**: `CustomerDocument`, `AnalysisArtifact` (kinds BG/BR/BPM/FR/UC/NFR/SCOPE), `ArtifactTraceLink`, `SrsBaseline`.
5. Import-first templates; no in-app BPMN editor in MVP.
6. Authz via project membership + permission keys `analysis:*` and `delivery_phase:change` on `projectPermissionMatrix`.
7. RequirementPack remains intake; create-project / link **seeds** FR/NFR/SCOPE/BG artifacts (`source=seed_from_pack`). Optional BA sheets also seed BR/BPM/UC (see [0003](0003-phase1-four-workbooks.md)).

## Consequences

- Additive Mongo fields and new collections; no change to `status` enum.
- FE must filter sidebar by `deliveryPhase` and redirect disallowed modules to phase home.
- Pack approve ≠ per-artifact approve.
- Four workbook layering (Raw / Requirement Analysis / Planning / Baselines): [0003](0003-phase1-four-workbooks.md).
