# Phase 1 readiness checklist — AI Requirement

> Mục tiêu: đủ điều kiện chạy **AI Requirement (WHAT)** grounded trên Facts từ Recipe tools.  
> **Không** gồm Phase 2 Planning (HOW) đầy đủ; **RAG/Qdrant hoãn** (Phase 1b).

## Feature flags

| Env | Default | Nghĩa |
|-----|---------|--------|
| `REQUIREMENT_TOOLS_RECIPE` | `1` | Chạy Recipe A/B1 khi tạo AI snapshot |
| `REQUIREMENT_AI_CONTEXT` | `1` | Build/inject `requirementAiContext` + `VERIFIED_FACTS` vào WHAT jobs |
| `REQUIREMENT_GATE1` | `1` | Approve pack kiểm Gate A; override bằng `forceApprove` + `overrideReason` |
| `REQUIREMENT_INSIGHTS` | `1` | Job `requirementInsights` → insights + proposedSrs + preApproval |

Tắt tạm: set `0` / `false` / `off`.

## Tiêu chí

| # | Tiêu chí | Status | Evidence |
|---|----------|--------|----------|
| T1 | Input + Ingestion + Canonical | done | ADR 0003; pack/snapshot pipeline |
| T2 | Recipe → Baseline Facts (A + B1) | done | `analyses.requirementTools` trên snapshot |
| T3 | Projection + AI Context | done | `buildRequirementAiContext` |
| T4 | WHAT LLM grounded Facts | done | hierarchy / requirementAnalysis / capabilityAnalysis + `VERIFIED_FACTS` |
| T5 | Gate 1 Human + tool quality | done | `assertRequirementGate1Approve` |
| T6 | Semantic + RAG | **deferred** | Phase 1b |
| T7 | AI Requirement Reasoning | done | Job `requirementInsights` / `runRequirementReasoning` |
| T8 | Requirement Insights artifact | done | `analyses.requirementInsights` (`requirementInsights.v1`) |
| T9 | Proposed SRS draft | done | `analyses.proposedSrs` (deltas, không overwrite FR) |
| T10 | Pre-approval validation | done | `analyses.preApproval` trước Waiting Review; Gate1 lúc approve vẫn riêng |

## Data flow

```text
Canonical snapshot
  → Recipe (requirementTools + gateA + facts)
  → buildRequirementAiContext
  → WHAT LLM jobs
  → requirementInsights (reasoning + proposedSrs + preApproval)
  → Waiting Review UI
  → Human Gate 1 (approve)
  → Approved SRS
```

## Approve API

`POST /projects/requirements/:packId/approve`

Body (optional override):

```json
{ "forceApprove": true, "overrideReason": "Accepted residual coverage for pilot" }
```

| Case | HTTP | errorCode |
|------|------|-----------|
| Gate A pass | 200 | — |
| Gate A fail, no force | 409 | `GATE_A_FAILED` |
| Gate A missing, no force | 409 | `GATE_A_MISSING` |
| Force without reason | 400 | `GATE_A_OVERRIDE_REASON_REQUIRED` |
| Force + reason | 200 | audit → `aiAnalysis.gate1Override` |

## Loop 1 (khi Gate A fail)

1. Sửa pack / FR  
2. Tạo snapshot mới (recipe chạy lại)  
3. Approve khi `gateA.passed === true`  
4. Hoặc forceApprove + lý do (audit)

## Phase 1b — Semantic / RAG (hoãn)

Stub catalog (chưa index runtime):

| Catalog | Mục đích sau này |
|---------|------------------|
| Analytics / Metric keys | Trace fact keys → BI |
| Requirement embedding corpus | Qdrant/Meilisearch retrieval cho similar FR |

**Không** implement Qdrant trong Phase 1.

## Verify commands

```bash
node --test services/project-service/tests/tools/requirementAiContext.test.js
node --test services/project-service/tests/requirementGate1Approve.test.js
node --test services/project-service/tests/tools/requirementInsights.test.js
node --test services/project-service/tests/tools/proposedSrsDraft.test.js
node --test services/project-service/tests/tools/preApprovalValidation.test.js
node --test services/project-service/tests/aiAnalysisJobsGate.test.js
node --test services/project-service/tests/tools/*.test.js
```

## Out of scope (Phase 1)

- HOW jobs (WBS/CPM/employee/schedule) behavior change  
- Gateway JWT / auth policy  
- Full Group C–J runtime  
- RAG retrieval
