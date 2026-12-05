# Tool catalog roadmap — Groups B–J

> Runtime hiện tại: Nhóm **A** (Requirement Analysis) + **B** (Scope / Project Analysis) trong  
> [`services/project-service/src/utils/tools/`](../../services/project-service/src/utils/tools/).  
> Contract chuẩn: [00-pipeline-and-tool-contract.md](./00-pipeline-and-tool-contract.md).  
> **Quy tắc:** `Implement Group X only. Stop for review.` trước khi mở nhóm tiếp theo.

## Status legend

| Status | Nghĩa |
|--------|--------|
| shipped | Có descriptor + `run` + unit test |
| planned | Chưa code; phụ thuộc data/platform ghi ở cột Notes |

## Group B — Scope / Project Analysis — **shipped**

| ID | Name | Mode | Notes |
|----|------|------|-------|
| B1 | `scope_analysis` | recipe | in/out/mandatory/optional/undefined + overlap/gap/ambiguity/expansion |
| B2 | `scope_change_impact` | on_demand | FR→task→employee→milestone; schedule delta optional |
| B3 | `constraint_validation` | validation | hard PASS/FAIL/SKIP + `canPublish` (alias T14) |

## Group C — Historical / Evidence — planned

| ID | Name | Depends | Notes / data gap |
|----|------|---------|------------------|
| C1 | `similar_project_search` | B | Needs project archive + embedding/BM25 store |
| C2 | `similar_task_search` | C1 | Task history index |
| C3 | `historical_effort_analysis` | C2 | Actual hours; outlier filter → P50/P80/P90 |
| C4 | `historical_success_analysis` | C2 | delay/defect/rework rates |

## Group D — Complexity / Technical — planned (partial overlap A/T3)

| ID | Name | Depends | Notes |
|----|------|---------|-------|
| D1 | `requirement_complexity` | A | **Shipped as T3**; extend with historical similarity later |
| D2 | `architecture_impact` | D1 | Map to services/components |
| D3 | `technology_fit` | B3 | Required vs approved tech |
| D4 | `integration_analysis` | D2 | Inbound/outbound/auth/contracts |

## Group E — Planning — planned

| ID | Name | Depends | Notes |
|----|------|---------|-------|
| E1 | `capability_generation` | A,B | LLM proposal OK; coverage via T1/T2 |
| E2 | `wbs_generation` | E1 | T5 |
| E3 | `wbs_quality` | E2 | T15 |
| E4 | `dependency_analysis` | E2 | T6 graph validation deterministic |
| E5 | `cpm` | E4 | T7 |
| E6 | `effort_estimation` | C3,D1 | Ranges P50/P80/P90 |
| E7 | `role_skill_requirement` | E2 | T9 |

## Group F — Resource — planned

| ID | Name | Depends | Notes |
|----|------|---------|-------|
| F1 | `skill_match` | E7 | T10 partial |
| F2 | `role_fit` | E7 | |
| F3 | `employee_capacity` | — | T11 calendar/leave |
| F4 | `employee_historical_fit` | C | |
| F5 | `employee_candidate_generation` | F1–F3 | hard filters |
| F6 | `employee_recommendation` | F1–F5 | policy weights versioned |

## Group G — Schedule / Capacity — planned

| ID | Name | Depends | Notes |
|----|------|---------|-------|
| G1 | `schedule_feasibility` | E5,F3 | |
| G2 | `capacity_schedule` | G1 | T12; CP-SAT later |
| G3 | `release_planning` | E2,G2 | |
| G4 | `milestone_generation` | G2 | |

## Group H — Risk — planned

| ID | Name | Depends | Notes |
|----|------|---------|-------|
| H1 | `risk_detection` | D2,C4 | evidence-required |
| H2 | `risk_quantification` | H1 | T8 partial (P×I) |

## Group I — Evaluation / Decision — planned

| ID | Name | Depends | Notes |
|----|------|---------|-------|
| I1 | `candidate_plan_generation` | E–G | strategy variants |
| I2 | `plan_evaluation` | I1,B3 | T13; hard + objective vector / Pareto |
| I3 | `recommendation_policy` | — | weights/thresholds only |

## Group J — Validation — planned

| ID | Name | Depends | Notes |
|----|------|---------|-------|
| J1 | `constraint_validation` | B3 | same tool / extended rules |
| J2 | `requirement_coverage_check` | T2 | FR↔CAP↔WBS |
| J3 | `resource_validation` | F | |
| J4 | `schedule_validation` | G | |
| J5 | `dependency_validation` | E4 | |
| J6 | `plan_consistency` | J1–J5 | end-to-end |

## Suggested implementation order

```text
C → D(extend) → E → F → G → H → I → J
```

Each group: standard descriptor + unit tests + Stop for review.

## Phase 1 status (Requirement / WHAT)

| Area | Status | Notes |
|------|--------|-------|
| Recipe A + B1 → Facts | shipped | `analyses.requirementTools` |
| AI Context projection | shipped | `buildRequirementAiContext` — see [09-phase1-readiness-checklist.md](./09-phase1-readiness-checklist.md) |
| WHAT jobs grounded Facts | shipped | hierarchy / requirementAnalysis / capabilityAnalysis + `VERIFIED_FACTS` |
| Gate 1 on approve | shipped | `REQUIREMENT_GATE1`; `GATE_A_FAILED` + forceApprove audit |
| Semantic + RAG (Qdrant) | **deferred (Phase 1b)** | Không runtime index trong Phase 1; catalog stub trong doc 09 |

Planning Phase 2 (Groups E–G HOW) vẫn **planned** — không wire full Analysis trong Phase 1.
