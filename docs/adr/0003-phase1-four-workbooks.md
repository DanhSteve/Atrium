# ADR 0003 — Phase 1 four workbooks (Raw / Requirement Analysis / Planning / Baselines)

## Status

Accepted

## Context

Operators conflated Excel intake with SRS, and AI Analysis jobs through `projectPlan` with Requirement Analysis. Phase 1 needs clear provenance vs WHAT vs HOW vs baselines.

## Decision

1. **Workbook / artifact layers (naming)**
   - **Customer Raw Input** (`Customer_Requirement_Raw.xlsx`) — customer-stated content (`01_Project_Context`, `02_Business_Request`, `03_Requirement` with `CR-*`, optional NFR/Reference); not BA analysis; **no artifact seed**.
   - **Requirement Analysis** (`Requirement_Analysis.xlsx`, `TemplateType=RequirementAnalysis`, v`2.1-analysis`) — BA WHAT only: `00_Meta`, `README`, `01_Traceability`, `02_BG` … `07_NFR` (Module→Capability→Feature→Requirement on FR). Seeds `AnalysisArtifact` + trace CR refs. **Not** AI Analysis input.
   - **SRS file** (`SRS.xlsx`; download name unchanged; legacy filename `Requirement_Template.xlsx` may still appear on old uploads) — Admin import + **AI Analysis Blueprint** intake. Product UI label: **SRS file**.
     - **Asset (current):** 16-sheet intake workbook (`01_Overview` … `16_Approval`; FR flat Module/Feature/Requirement columns). See `docs/requirement/srs-intake-validation-baseline.md`.
     - **Runtime parse/validate (until phase B):** still coded for Standard Format v2.0 sheet names (`01_Project_Context`, `03_Functional_Requirements`, …). Uploading the new workbook fails old validate — **expected** until phase B.
     - **Validate policy (phase B):** **baseline only** — structure / IDs / minimum text; **no** enum/catalog (Evidence, Status, Priority, …).
   - **SrsBaseline** — DB snapshot of approved Phase 1 Analysis artifacts. **≠** Excel `SRS.xlsx` intake.
   - **Planning Analysis** — HOW/WHEN/WHO/HOW MUCH after Requirement approved.
   - **PlanningBaseline** — approved Planning snapshot. SRS ≠ Project Plan.

2. **Rules**
   - RULE-01: Raw never seeds AnalysisArtifact.
   - RULE-02: Requirement Analysis answers WHAT only.
   - RULE-03: Planning only after Requirement approved (pack approved / equivalent gate).
   - RULE-04: AI on Requirement path: WHAT jobs only until approved; HOW jobs are Planning-path.
   - RULE-05: SRS document (`SrsBaseline`) ≠ Project Plan document.
   - RULE-06: AI Analysis Blueprint consumes packs from **SRS file** (`SRS.xlsx`), never from `Requirement_Analysis.xlsx`.

3. **Legacy**
   - Upload may still accept legacy filename `Requirement_Template.xlsx` when content matches what runtime parse supports.
   - Former sheet `11_AI_Analysis_Output` is not part of the current 16-sheet SRS intake asset.

## Consequences

- Phase 1 Customer Documents: Raw + Analysis template downloads; Analysis import seeds artifacts.
- Admin Hub downloads **SRS.xlsx** for AI/Admin intake (16-sheet asset; validate/parse catch-up is phase B).
- AI HOW jobs (`wbsGeneration` … `projectPlan`) require pack `approved` | `project_linked`.
