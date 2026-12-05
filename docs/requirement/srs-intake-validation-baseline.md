# SRS intake — validation baseline

SSOT for **phase B** validate/parse of AI/Admin **SRS file** intake (`assets/SRS.xlsx`).

**Plan A status:** Asset + this doc only. Runtime (`requirementTemplateValidate.js` / parse / import) still targets Standard Format v2.0 sheet names (`01_Project_Context`, …). Uploading the new 16-sheet workbook **will fail** old validate (`REQ_SHEET_MISSING`, etc.) until phase B — **expected**.

Related: [ADR 0003](../adr/0003-phase1-four-workbooks.md).

---

## Principles (RULE-B)

| ID | Rule |
|----|------|
| **RULE-B1** | Error only when missing structure / identity / minimum content needed for intake. |
| **RULE-B2** | Free-text + free-form IDs/prefixes — **no** enum/catalog whitelist. |
| **RULE-B3** | Sheets other than Overview / FR / NFR are optional; baseline v1 does not require them. |
| **RULE-B4** | Warnings only for size limits / empty NFR sheet — not prose quality. |
| **RULE-B5** | Plan A ships asset + this doc; runtime validate unchanged until phase B. |

**Forbidden in baseline:** whitelist Evidence Type, Status, Priority, SRS Status, Decision, Scope Type, Acceptance Type, Test Type, Relationship, Confidence.

---

## Workbook shape (reference)

**Required sheets:** `01_Overview`, `06_Functional_Requirement`, `08_NFR`.

**FR model:** one data row = one requirement; Module / Feature are columns (no Level / Parent ID rows).

**FR headers (min for column check):** `FR ID`, `Requirement ID`, `Module Name`, `Feature Name`, `Requirement`.

**Overview required fields (free-text):** `Project Name` **or** `Project ID`, plus `Project Objective`, `Business Scope`.

---

## DROP (old codes — not for new schema / not baseline)

| Code | Why |
|------|-----|
| `REQ_FR_INVALID_LEVEL` | No Level column |
| `REQ_FR_MODULE_PARENT` | No Parent ID |
| `REQ_FR_PARENT_REQUIRED` | Hierarchy = Module/Feature columns |
| `REQ_FR_ORPHAN_PARENT` | No Parent ID |
| `REQ_FR_INVALID_HIERARCHY` | No Parent level |
| `REQ_FR_CYCLE` | No Parent graph |
| `REQ_FR_ACTOR_REQUIRED` | Actor lives on UC sheet |
| `REQ_FR_MAIN_FLOW_EMPTY` | Main Flow lives on UC sheet |
| `REQ_FR_DESC_REQUIRED` | No Description column; use Requirement (+ optional Rationale) |
| `REQ_FR_AC_REQUIRED` | AC is sheet `10_`; FR has AC ID only |
| `REQ_FR_INVALID_PRIORITY` | Do **not** enforce Priority enum |
| `REQ_OVERVIEW_INVALID_PRIORITY` | Overview has no Priority field |
| `REQ_OVERVIEW_INVALID_START_DATE` | No Start Date on Overview |
| `REQ_INTEGRATION_SYSTEM_REQUIRED` | No Integration sheet |
| `REQ_INTEGRATION_INVALID_DIRECTION` | No Integration sheet |
| `REQ_METADATA_ORPHAN_FR` | No Metadata sheet |
| `REQ_AI_OUTPUT_SHEET_IGNORED` | No AI Output sheet |
| `REQ_QUALITY_*` (all) | Quality heuristics out of baseline |
| `*_INVALID_EVIDENCE_TYPE` / `*_INVALID_STATUS` / `*_INVALID_DECISION` / `*_SCOPE_TYPE_INVALID` / `*_NFR_INVALID_PRIORITY` | Catalog — **banned** in baseline |

---

## KEEP (basic)

| Code | Severity | Baseline rule |
|------|----------|----------------|
| `REQ_FILE_INVALID_EXT` | error | `.xlsx` only |
| `REQ_FILE_TOO_LARGE` | error | ≤ 5MB |
| `REQ_SHEET_MISSING` | error | Missing `01_Overview` / `06_Functional_Requirement` / `08_NFR` |
| `REQ_COLUMN_MISSING` | error | Missing required headers on those three sheets |
| `REQ_FR_TOO_MANY` | error | FR data rows > 2000 |
| `REQ_FR_LARGE` | warning | FR data rows > 500 |
| `REQ_FR_ID_REQUIRED` | error | `FR ID` empty on a data row |
| `REQ_FR_DUPLICATE_ID` | error | Duplicate `FR ID` |
| `REQ_FR_MODULE_REQUIRED` | error | `Module Name` empty on a data row |
| `REQ_FR_NAME_REQUIRED` | error | `Requirement` text empty on a data row |
| `REQ_NFR_SHEET_EMPTY` | warning | `08_NFR` has no data rows |
| `REQ_NFR_ID_REQUIRED` | error | NFR data row missing `NFR ID` |
| `REQ_NFR_REQUIREMENT_REQUIRED` | error | NFR data row missing Requirement text |

---

## ADAPT

| Code | Baseline behavior |
|------|-------------------|
| `REQ_TEMPLATE_VERSION_MISMATCH` | Read `SRS Version` on Overview if present; **warning** if missing — do not hard-block on a version whitelist in first baseline. |
| `REQ_OVERVIEW_REQUIRED` | Only: Project Name **or** Project ID, Project Objective, Business Scope. Do **not** require Platform / Target Users / Target Deadline / Priority. |
| `REQ_OVERVIEW_INVALID_DATE` | If `Target Deadline` is non-empty and not parseable as a date → **warning** (not error). |

---

## NEW (minimal — no catalog)

| Code | Severity | Rule |
|------|----------|------|
| `REQ_FR_FEATURE_REQUIRED` | error | `Feature Name` empty on FR data row |
| `REQ_FR_REQUIREMENT_ID_REQUIRED` | error | `Requirement ID` empty on FR data row |
| `REQ_FR_DUPLICATE_REQUIREMENT_ID` | error | Duplicate `Requirement ID` on FR sheet |

---

## Deferred (explicitly not baseline)

- Enum / catalog: Evidence Type, Status, Priority, Decision, Scope Type, Relationship, Confidence, …
- Mandatory AC / UC / Given-When-Then; `REQ_FR_AC_REF_MISSING` and deep cross-refs (BR→BG, UC→FR, Trace, TC→AC)
- Module/Feature ID consistency across rows
- Quality length / empty rationale / sparse traceability
- Approval / Change Log date catalogs

Revisit only when product needs prove they are necessary.

---

## Phase B note

Implement parse + validate against this baseline only. Do not reintroduce dropped hierarchy/enum/quality rules without an explicit scope change.
