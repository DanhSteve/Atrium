# Nhóm 1 — Requirement & Analysis Tools

> Contract chung: [00-pipeline-and-tool-contract.md](./00-pipeline-and-tool-contract.md).  
> Mỗi tool: `deterministic: true`, `llmCalls: 0`.  
> **Runtime:** `services/project-service/src/utils/tools/` (Recipe + On-demand + Gate A).

## Tổng quan nhóm

| Tool | Alias A* | Mode | Thuật toán | Runtime path |
|------|----------|------|------------|--------------|
| T1 `traceability_graph` | A1 | recipe | Graph | `recipe/traceabilityGraph.js` |
| T2 `requirement_coverage` | A2 | recipe | Weighting | `recipe/requirementCoverage.js` |
| T3 `requirement_complexity` | — | recipe | Scoring rubric | `recipe/requirementComplexity.js` |
| A3 `requirement_completeness` | A3 | recipe | Field checklist | `recipe/requirementCompleteness.js` |
| A4 `requirement_consistency` | A4 | recipe | Cross-artifact rules | `recipe/requirementConsistency.js` |
| T4 / B1 `scope_analysis` | B1 | recipe | Scope class + signals | `scope/scopeAnalysis.js` |
| B2 `scope_change_impact` | B2 | on_demand | FR→task→resource impact | `scope/scopeChangeImpact.js` |
| B3 / T14 `constraint_validation` | B3 | validation | Hard constraints PASS/FAIL | `validation/constraintValidation.js` |
| A5–A10 | A5–A10 | on_demand | See `onDemand/*` | Registry only |

Song song Recipe: `{T1→T2}` ∥ `A3` ∥ `A4` ∥ `T3` rồi **B1**; Gate A đọc coverage + completeness + consistency (+ scope facts).

**Phase-1 graph:** BG→BR→BPM→FR→UC→NFR (+ AC inline trên FR/NFR). **TC deferred.**

---

### T1 `traceability_graph`

**Version:** 1  
**Canonical sources:** `RequirementPack.functionalRequirements`, NFR, CR refs, `useCases`, `aiAnalysis.analyses.capability`, optional `planning.tasks`.

#### Input

```json
{
  "requirements": [
    {
      "id": "FR-01",
      "level": "requirement",
      "parentId": "FE-01",
      "name": "Login",
      "description": "...",
      "ac": "Given... When... Then...",
      "criticality": "high",
      "nfrRefs": ["NFR-01"],
      "crRefs": ["CR-01"]
    }
  ],
  "useCases": [{ "id": "UC-01", "frIds": ["FR-01"] }],
  "capabilities": [{ "id": "CAP-01", "frIds": ["FR-01"] }],
  "tasks": [{ "id": "T-01", "sourceFrIds": ["FR-01"] }]
}
```

`tasks` optional (trước WBS có thể rỗng). `level` ∈ `{module, feature, requirement, ...}` — leaf = node không có child trong cây FR.

#### Algorithm

1. Dựng **multigraph có hướng**:
   - Node types: `CR | FR | NFR | UC | CAP | TASK`.
   - Edge types: `derives` (CR→FR), `covers` (UC/CAP→FR hoặc ngược chiều covers), `implements` (TASK→FR).
2. Adjacency list + index `byType`.
3. Với mỗi `CR`: BFS theo cạnh đi xuống lấy `chains[{ crId, path[] }]`.
4. `orphan` = node type ≠ `CR` có **in-degree 0** (không trace về nguồn).
5. `dangling` = mọi `ref` trỏ id không có trong `nodes`.
6. `brokenChain` (ghi trong warnings / stats): FR leaf không reach được bất kỳ `TASK` (khi `tasks` đã có).

**Complexity:** O(V + E).

#### Output

```json
{
  "nodes": [{ "id": "FR-01", "type": "FR", "level": "requirement" }],
  "edges": [{ "id": "e1", "from": "CR-01", "to": "FR-01", "type": "derives" }],
  "chains": [{ "crId": "CR-01", "path": ["CR-01", "FR-01", "CAP-01", "T-01"] }],
  "orphans": ["FR-99"],
  "dangling": [{ "from": "UC-01", "ref": "FR-MISSING" }],
  "stats": {
    "nodeCount": 10,
    "edgeCount": 12,
    "maxDepth": 4,
    "countByType": { "FR": 3, "CR": 1, "CAP": 1, "TASK": 0 }
  }
}
```

**Facts:** `trace.orphanCount`, `trace.danglingCount`, `trace.maxDepth`, `trace.nodeCount`.

#### Failure modes

| Code | Khi nào | Hành vi |
|------|---------|---------|
| `EMPTY_REQUIREMENTS` | `requirements.length === 0` | Graph rỗng; warning error; Gate A fail downstream |
| `DANGLING_REF` | ref không tồn tại | Bỏ cạnh đó; ghi `dangling[]` |
| `SELF_LOOP` | from === to | Bỏ cạnh; warning |

#### Nguồn dữ liệu canonical

Pack FR tree + UC + capability items + (optional) planning tasks. Không query Mongo trong tool.

---

### T2 `requirement_coverage`

**Version:** 1  
**Depends on:** T1 (graph).

#### Input

```json
{
  "graph": { "...T1 output..." },
  "requirements": [{ "id": "FR-01", "ac": "...", "criticality": "high", "level": "requirement", "parentId": "FE-01" }],
  "weights": {
    "byCriticality": { "low": 1, "medium": 2, "high": 3, "critical": 5 },
    "byLevel": { "requirement": 1, "feature": 0.5, "module": 0.25 }
  },
  "thresholds": { "minWeightedCoverage": 0.8 }
}
```

#### Algorithm

1. Tập tính toán = **FR leaf** (không có FR con trong graph/cây).
2. `w(fr) = weightCriticality[criticality] × weightLevel[level]` (default criticality `medium`, level `requirement`).
3. `covered(fr)` ⇔ có ≥1 cạnh `covers` hoặc `implements` gắn FR **và** `ac` non-empty (trim).
4. `weightedCoverage = Σ w(covered) / Σ w(all)`; nếu mẫu số 0 → `null` + `EMPTY_DENOMINATOR`.
5. `rawCoverage = |covered| / |all|`.
6. Bốn chiều (mỗi chiều tính ratio riêng trên cùng leaf set):
   - `FR→UC`, `FR→CAP`, `FR→TASK`, `NFR→CAP`.
7. `uncovered` = leaf không covered, sort `w` desc rồi `frId` asc.
8. `passed = weightedCoverage ≠ null && weightedCoverage ≥ minWeightedCoverage`.

**Complexity:** O(V + E + L log L) với L = số leaf.

#### Output

```json
{
  "weightedCoverage": 0.667,
  "rawCoverage": 0.667,
  "byDimension": {
    "frToUc": 0.333,
    "frToCap": 0.667,
    "frToTask": 0,
    "nfrToCap": 1
  },
  "uncovered": [
    { "frId": "FR-03", "weight": 3, "missingDimension": ["ac", "implements"] }
  ],
  "passed": false
}
```

**Facts:** `coverage.weighted`, `coverage.raw`, `coverage.passed`, `coverage.uncoveredCount`.

#### Failure modes

| Code | Hành vi |
|------|---------|
| `EMPTY_DENOMINATOR` | `weightedCoverage = null`, `passed = false` |
| `MISSING_GRAPH` | Không chạy; warning error |

#### Worked example (3 FR)

| FR | criticality | w | AC? | Có CAP/TASK? | Covered? |
|----|-------------|---|-----|--------------|----------|
| FR-01 | high (3) | 3 | yes | CAP | yes |
| FR-02 | medium (2) | 2 | yes | CAP | yes |
| FR-03 | high (3) | 3 | no | — | no |

- Σw(all) = 8; Σw(covered) = 5 → **weightedCoverage = 0.625**
- rawCoverage = 2/3 ≈ **0.667**
- Nếu `minWeightedCoverage = 0.8` → **passed = false**; uncovered = `[FR-03]`.

---

### T3 `requirement_complexity`

**Version:** 1  
**Canonical note:** Đây là **nguồn duy nhất** của complexity band cho effort/WBS. Không dùng heuristic độ dài text như `inferComplexity` hiện tại ([aiAnalysisCapability.js](../../services/project-service/src/utils/aiAnalysis/aiAnalysisCapability.js) L216–221).

#### Input

```json
{
  "requirements": [
    {
      "id": "FR-01",
      "description": "...",
      "ac": "...",
      "nfrRefs": ["NFR-01"],
      "integrationRefs": ["SYS-PAY"],
      "dataEntityIds": ["User", "Session"]
    }
  ],
  "dependencyDegree": { "FR-01": 2 }
}
```

`dependencyDegree[frId]` lấy từ T6 nếu có; mặc định `0`.

#### Algorithm

Factors (mỗi factor có ngưỡng cố định để `norm ∈ [0,1]`, **không** percentile):

| Factor | Đo | Ngưỡng norm (0→1) | Weight `wi` |
|--------|-----|-------------------|-------------|
| `textSize` | `len(description)+len(ac)` | 0→0; 200→0.5; ≥400→1 | 0.15 |
| `acCount` | số AC bullet / Given-When-Then | 0→0; 2→0.5; ≥5→1 | 0.20 |
| `integrationCount` | `\|integrationRefs\|` | 0→0; 1→0.5; ≥3→1 | 0.20 |
| `dataEntityCount` | `\|dataEntityIds\|` | 0→0; 2→0.5; ≥5→1 | 0.15 |
| `nfrCount` | `\|nfrRefs\|` | 0→0; 1→0.5; ≥3→1 | 0.15 |
| `dependencyDegree` | degree | 0→0; 2→0.5; ≥5→1 | 0.15 |

- `score = round(100 × Σ wi × norm_i)` ∈ [0, 100].
- Band: `score ≤ 33` → `low`; `≤ 66` → `medium`; else `high`.
- `confidence = (số factor có dữ liệu) / 6` — “có dữ liệu” = field present (kể cả 0), không phải missing key.

Map sang effort (tham chiếu code hiện tại, dùng **sau** khi T3 chốt band) — [aiAnalysisEffort.js](../../services/project-service/src/utils/aiAnalysis/aiAnalysisEffort.js):

```text
COMPLEXITY_HOURS = { low: 8, medium: 16, high: 32 }
LEVEL_FROM_COMPLEXITY = { low: 2, medium: 3, high: 4 }
```

#### Output

```json
{
  "items": [
    {
      "frId": "FR-01",
      "score": 48,
      "band": "medium",
      "factors": {
        "textSize": 0.5,
        "acCount": 0.5,
        "integrationCount": 0.5,
        "dataEntityCount": 0.5,
        "nfrCount": 0.5,
        "dependencyDegree": 0.5
      },
      "confidence": 1
    }
  ],
  "distribution": { "low": 1, "medium": 1, "high": 1 }
}
```

**Facts:** `complexity.distribution`, `complexity.items` (per `frId`).

#### Failure modes

| Code | Hành vi |
|------|---------|
| `MISSING_FACTORS` | Vẫn tính với norm=0 cho factor thiếu; `confidence` giảm |
| `EMPTY_REQUIREMENTS` | `items=[]`, distribution zeros |

---

### T4 `scope_analysis`

**Version:** 1

#### Input

```json
{
  "requirements": [
    {
      "id": "FR-01",
      "name": "Login",
      "description": "User can login",
      "ac": "Given...",
      "crRefs": ["CR-01"],
      "flags": {}
    }
  ],
  "projectContext": {
    "businessGoal": "SSO for employees",
    "constraints": ["No third-party IdP in phase 1"],
    "technology": ["Node", "React"]
  },
  "baseline": {
    "version": "1.0",
    "frIds": ["FR-01", "FR-02"]
  }
}
```

`baseline` optional.

#### Algorithm (rule-based classifier)

Mỗi FR chạy **toàn bộ** rule set (không short-circuit để thu đủ evidence). Class cuối = class có severity cao nhất theo thứ tự:

`out_of_scope > ambiguous > needs_assumption > in_scope`

| ruleId | Điều kiện (đo được) | scopeClass |
|--------|---------------------|------------|
| `R-OUT-CONSTRAINT` | description khớp constraint phủ định tường minh (token từ `constraints[]`) | `out_of_scope` |
| `R-AMB-NO-AC` | `ac` empty | `ambiguous` |
| `R-AMB-MODAL` | chứa modal: `/có thể|nếu cần|tùy chọn|maybe|should consider/i` | `ambiguous` |
| `R-AMB-NO-BR` | không `crRefs` và không trace BR | `ambiguous` |
| `R-ASSUME-TECH` | mô tả công nghệ ngoài `technology[]` | `needs_assumption` |
| `R-IN-DEFAULT` | không rule nào khác match | `in_scope` |

**Scope creep** (khi có baseline):

- `added` = `currentFrIds \ baseline.frIds`
- `removed` = `baseline.frIds \ currentFrIds`
- `changed` = intersection có hash `(name|description|ac)` khác baseline snapshot (nếu snapshot không có → chỉ added/removed)

#### Output

```json
{
  "classified": [
    {
      "frId": "FR-03",
      "scopeClass": "ambiguous",
      "ruleId": "R-AMB-NO-AC",
      "evidence": [{ "type": "rule", "ref": "R-AMB-NO-AC" }]
    }
  ],
  "counts": {
    "in_scope": 1,
    "out_of_scope": 0,
    "ambiguous": 1,
    "needs_assumption": 1
  },
  "creep": {
    "added": ["FR-03"],
    "removed": [],
    "changed": []
  }
}
```

**Facts:** `scope.ambiguousCount`, `scope.outOfScopeCount`, `scope.creepAddedCount`.

#### Failure modes

| Code | Hành vi |
|------|---------|
| `NO_CONTEXT` | Chỉ chạy rule AC/modal; warning; không `R-OUT-CONSTRAINT` |
| `NO_BASELINE` | `creep` all empty arrays |

---

## Worked example nhóm 1 (tóm tắt end-to-end)

**Canonical mini:**

- CR-01 → FR-01 (high, có AC, CAP-01), FR-02 (medium, có AC, CAP-01), FR-03 (high, **không AC**).
- UC-01 covers FR-01.
- Không task.

**T1:** 3 FR + 1 CR + 1 CAP + 1 UC; orphans có thể rỗng; dangling rỗng; chưa có TASK → mọi FR “broken” tới task (warning info, chưa Gate B).

**T2:** weightedCoverage = 0.625 (xem bảng trên); `passed=false` nếu threshold 0.8 → **Gate A fail** cho đến khi FR-03 có AC + coverage.

**T3:** FR-01/02/03 nhận band theo rubric (không theo độ dài thuần).

**T4:** FR-03 → `ambiguous` / `R-AMB-NO-AC`; `ambiguousCount=1`.

Gate A chỉ pass khi coverage đạt **và** ambiguous ≤ ngưỡng (vd. 0).
