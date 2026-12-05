# Analysis Engine Graph + Semantic Runtime (SoT)

## Current (migrated — WHAT mirror HOW Agent Core)

```text
LangGraph phase_what (APS)
  START → understand | enterTools (selective)
       → plan → select → enterTools (What* peer DAG)
       → gateTools (deterministic engine ingest)
       → observe → evaluateLocal
            ├─ RETRIEVE → retrieve → evaluateLocal
            ├─ NEED_TOOL → enterTools
            └─ CONTINUE → metaGate → emitFeasibility → END
  → callback project (CAS) → Gate1 HTTP
```

- Mọi `What*Tool` **cùng cấp peer** trong `enterTools` (giống HOW).
- `WhatFrTool` deps=`[]` (∥ BG/BR); `WhatUCTool` / `WhatDataTool` deps=`WhatFrTool`.
- Pipeline FR (ex-G4) sống trong `engines/frUnderstanding/` — gọi từ `WhatFrTool` / `runFrSemanticTask`.
- Không còn node `executeG4`. `engines/g4/**` là thin re-export tới `frUnderstanding` (xóa sau smoke ổn định).

## Tool DAG (catalog hiện có)

| Tool | deps |
|------|------|
| WhatBGTool, WhatBRTool, WhatNFRTool, WhatScopeTool, WhatBPMTool, WhatActorsTool | `[]` |
| WhatFrTool | `[]` |
| WhatUCTool, WhatDataTool | WhatFrTool |

Glossary / Assumption / Traceability / Interface: không trong active registry — không invent sheet.

## Semantic / empty-sheet policy

| Condition | Runtime | Output |
|-----------|---------|--------|
| SOURCE_SHEET_EMPTY | Skip | empty + `NO_SOURCE` / `SOURCE_SHEET_EMPTY` |
| Có source, policy OFF / det đủ | Skip | deterministic fragment |
| Có source, policy ON | Run | semantic + fragment |
| Runtime error | Fail/Degrade | không fake semantic |

**Cấm:** LLM khi sheet trống; **cấm** cross-fill BR←FR/BG chỉ để lấp UI.

Heuristic `UC_FROM_FR` / `DATA_NOUN_HINT_FROM_FR`: default **OFF**.

## Provenance (LLM vs Heuristic)

| Nguồn | `origin.type` | `provenance.producer` |
|-------|---------------|------------------------|
| Sheet ingest | `EXTRACTED` | `deterministic` |
| Normalize/collect | `NORMALIZED` | `deterministic` |
| Rule heuristic | `HEURISTIC` | `heuristic_rule` |
| Derive | `DERIVED` | `deterministic` |
| LLM / Semantic Runtime | `AI_SYNTHESIS` | `semantic_runtime` |

## Ownership

- Orchestration + Semantic Runtime: **ai-project-planning-service**
- Persist CAS: **project-service**
- FR pipeline module: `src/engines/frUnderstanding/`

## Legacy cleanup gate

Sau smoke `phase_what` thật ổn định: DELETE `engines/g4/**`, `g4Understanding.js` legacy entry, dead fan-out helpers — giữ alias callback `g4Understanding` nếu project-service còn đọc.
