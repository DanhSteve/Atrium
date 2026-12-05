# Nhóm 2 — Planning Tools

> Contract: [00-pipeline-and-tool-contract.md](./00-pipeline-and-tool-contract.md).  
> Edge semantics (RULE-04): **`from` depends on `to`** — khớp [aiAnalysisSequencingCpm.js](../../services/project-service/src/utils/aiAnalysis/aiAnalysisSequencingCpm.js), [aiAnalysisDependency.js](../../services/project-service/src/utils/aiAnalysis/aiAnalysisDependency.js).

## Tổng quan nhóm

| Tool | Thuật toán | Bài toán |
|------|------------|----------|
| T5 `wbs_generation` | Decomposition (rule skeleton) | Sinh WBS/task có trace |
| T6 `dependency_analysis` | Graph + Kahn + cycle break | Quan hệ thứ tự task |
| T7 `cpm_analysis` | Critical Path Method | ES/EF/LS/LF, float, critical path |
| T8 `risk_analysis` | Probability × Impact | Risk register có exposure |

Luồng: Gate A → T5 → T15 → Gate B → T6 → Gate C → T7; T8 chạy sau khi có thêm facts T12 (overload) nhưng vẫn thuộc nhóm Planning về mặt taxonomy.

---

### T5 `wbs_generation`

**Version:** 1  
**deterministic:** true · **llmCalls:** 0  
**Note:** LLM chỉ được đề xuất rename/merge-split; mọi cấu trúc ghi nhận phải qua skeleton này + [T15](./04-evaluation-tools.md).

#### Input

```json
{
  "hierarchy": [
    {
      "moduleId": "M-01",
      "capabilityId": "CAP-01",
      "featureId": "FE-01",
      "requirementId": "FR-01"
    }
  ],
  "complexity": {
    "items": [{ "frId": "FR-01", "band": "high", "score": 72 }]
  },
  "template": {
    "phases": ["analysis", "build", "verify"],
    "areaRules": [
      { "band": "high", "areas": ["be", "fe", "qa"] },
      { "band": "medium", "areas": ["be", "qa"] },
      { "band": "low", "areas": ["be"] }
    ]
  },
  "roleSkillMatrix": {}
}
```

`roleSkillMatrix` tham chiếu [aiAnalysisRoleSkill.js](../../services/project-service/src/utils/aiAnalysis/aiAnalysisRoleSkill.js) (`LAYER_ROLE_MATRIX`).

#### Algorithm

1. Capability → **work package** (parent task).
2. Mỗi requirement gắn capability: lấy `band` từ T3.
3. Áp `areaRules`: band `high` → split task theo area (`be|fe|qa|devops`); band thấp hơn → ít area hơn.
4. Gán `suggestedRoleKey` từ matrix theo `area` / layer.
5. Đánh số `wbsCode` bằng DFS pre-order (`1`, `1.1`, `1.1.1`, …).
6. Gắn mọi leaf: `sourceFrIds`, `sourceCapabilityIds`.
7. **Rule 8/80** (giờ ước lượng sơ bộ từ band → `COMPLEXITY_HOURS` trong [aiAnalysisEffort.js](../../services/project-service/src/utils/aiAnalysis/aiAnalysisEffort.js): low=8, medium=16, high=32):
   - leaf &lt; 8h → đánh dấu `mergeCandidate` (warning; không tự merge).
   - leaf &gt; 80h → split thêm theo phase hoặc sub-area.
8. `sortOrder` = thứ tự DFS.

**Complexity:** O(N) với N = số node hierarchy × areas.

#### Output

```json
{
  "wbs": {
    "id": "WP-CAP-01",
    "wbsCode": "1",
    "children": [{ "id": "T-01", "wbsCode": "1.1", "children": [] }]
  },
  "tasks": [
    {
      "id": "T-01",
      "wbsCode": "1.1",
      "parentId": "WP-CAP-01",
      "name": "CAP-01 / FR-01 / be",
      "area": "be",
      "suggestedRoleKey": "backend_developer",
      "sourceFrIds": ["FR-01"],
      "sourceCapabilityIds": ["CAP-01"],
      "sortOrder": 1
    }
  ],
  "stats": { "depth": 2, "leafCount": 3 }
}
```

**Facts:** `wbs.leafCount`, `wbs.depth`, `wbs.taskCount`.

#### Failure modes

| Code | Hành vi |
|------|---------|
| `EMPTY_HIERARCHY` | `tasks=[]`; Gate B sẽ fail qua T15 |
| `UNKNOWN_BAND` | Fallback `medium` + warning |
| `MERGE_CANDIDATE` / `SPLIT_REQUIRED` | Warning; vẫn trả skeleton |

---

### T6 `dependency_analysis`

**Version:** 1

#### Input

```json
{
  "tasks": [{ "id": "T-01", "moduleId": "M-01", "area": "be" }],
  "declaredEdges": [
    { "from": "T-02", "to": "T-01", "type": "FS", "source": "sheet08" }
  ],
  "integrationRefs": [{ "taskId": "T-02", "systemId": "SYS-PAY" }],
  "dataAccess": [
    { "taskId": "T-01", "entityId": "User", "mode": "write" },
    { "taskId": "T-02", "entityId": "User", "mode": "read" }
  ]
}
```

#### Algorithm

1. **Sinh edge rule-based:**
   - Producer/consumer: cùng `entityId`, `write` trước `read` → edge `from=reader, to=writer` (reader depends on writer).
   - Integration: task dùng cùng `systemId` theo thứ tự sortOrder nếu chưa có cạnh.
   - Cùng module: chain tuần tự theo `sortOrder` (heuristic hiện có).
2. Merge `declaredEdges`; **dedupe** key `(from, to, type)`.
3. **Cycle detect** DFS 3-color (WHITE/GRAY/BLACK) — giữ logic [aiAnalysisDependency.js](../../services/project-service/src/utils/aiAnalysis/aiAnalysisDependency.js).
4. **Break cycle:** gỡ cạnh `edgePriorityScore` thấp nhất trong cycle (blocking +4, critical +2, sheet +3, integration +2, heuristic +1, llm −1). Ghi `removedEdges[]` + evidence.
5. **Transitive reduction** trên DAG sau break (bỏ cạnh dư `A→C` nếu đã có `A→B→C`) trước khi đưa sang CPM.
6. **Kahn topological sort** → `orderHint` (cạnh `to → from` trong indegree semantics: from depends on to).

**Complexity:** O(V + E) cycle + O(V + E) topo + O(V·E) worst-case reduction (baseline chấp nhận được với WBS nhỏ).

#### Output

```json
{
  "edges": [
    {
      "edgeId": "e1",
      "from": "T-02",
      "to": "T-01",
      "type": "FS",
      "lagHours": 0,
      "source": "dataAccess",
      "evidence": [{ "type": "node", "ref": "User" }]
    }
  ],
  "orderHint": ["T-01", "T-02"],
  "cycles": [],
  "removedEdges": [],
  "stats": { "density": 0.33, "maxFanIn": 2 }
}
```

**Facts:** `dep.edgeCount`, `dep.cycleCount`, `dep.removedEdgeCount`, `dep.orderHint`.

#### Failure modes

| Code | Hành vi |
|------|---------|
| `CYCLE_UNRESOLVED` | Còn cycle sau break; Gate C fail |
| `UNKNOWN_TASK_IN_EDGE` | Drop edge; warning `DANGLING_REF` |

---

### T7 `cpm_analysis`

**Version:** 1  
**Aligns with:** [aiAnalysisSequencingCpm.js](../../services/project-service/src/utils/aiAnalysis/aiAnalysisSequencingCpm.js) (`FLOAT_EPSILON = 1e-6`).

#### Input

```json
{
  "tasks": [
    { "id": "T-01", "durationHours": 16 },
    { "id": "T-02", "durationHours": 8 },
    { "id": "T-03", "durationHours": 8 }
  ],
  "edges": [
    { "from": "T-02", "to": "T-01", "type": "FS", "lagHours": 0 },
    { "from": "T-03", "to": "T-02", "type": "FS", "lagHours": 0 }
  ]
}
```

Đơn vị: **giờ lý thuyết**, không calendar (calendar = T12).

#### Algorithm

1. Build graph: `to` là predecessor của `from` (RULE-04).
2. `topologicalLayers` (Kahn); nếu còn remnant cycle → dump remaining vào wave cuối (như code hiện tại) + warning.
3. **Forward pass:**  
   `ES(v) = max(EF(p) + lag(p→v))` over predecessors (0 nếu không pred);  
   `EF(v) = ES(v) + duration(v)`.
4. `projectEnd = max(EF)`.
5. **Backward pass** (sort EF desc):  
   `LF(v) = min(LS(s) − lag)` over successors, else `projectEnd`;  
   `LS(v) = LF(v) − duration(v)`.
6. `totalFloat = LS − ES`; **bổ sung** `freeFloat = min(ES(succs)) − EF` (không succ → `projectEnd − EF`).
7. `isCritical` ⇔ `|totalFloat| ≤ FLOAT_EPSILON` với `FLOAT_EPSILON = 1e-6`.
8. DFS trên subgraph critical từ start (ES≈0); chọn path dài nhất (tie-break tổng duration).

**Complexity:** O(V + E).

#### Output

```json
{
  "nodes": [
    {
      "taskId": "T-01",
      "es": 0,
      "ef": 16,
      "ls": 0,
      "lf": 16,
      "totalFloat": 0,
      "freeFloat": 0,
      "isCritical": true
    }
  ],
  "criticalPath": ["T-01", "T-02", "T-03"],
  "projectDurationHours": 32,
  "waves": [["T-01"], ["T-02"], ["T-03"]]
}
```

**Facts:** `cpm.projectDurationHours`, `cpm.criticalPath`, `cpm.criticalCount`.

#### Failure modes

| Code | Hành vi |
|------|---------|
| `NEGATIVE_DURATION` | Clamp 0 + warning |
| `CYCLE_REMNANT` | Wave cuối chứa remnant; float có thể lệch — Gate C nên chặn trước |

#### Worked example (3 task chain)

- T-01: 16h → T-02: 8h → T-03: 8h (mỗi cái depends on trước).
- ES/EF: (0,16) → (16,24) → (24,32); projectEnd=32; all float=0; criticalPath = toàn bộ; duration=32h.

---

### T8 `risk_analysis`

**Version:** 1  
**Aligns with:** [aiAnalysisRisk.js](../../services/project-service/src/utils/aiAnalysis/aiAnalysisRisk.js) — `score = P × I`, band `≤4 low`, `≤9 medium`, `≤15 high`, else `critical`; `RISK_TOP_N = 40`.

#### Input

```json
{
  "coverage": { "weightedCoverage": 0.625, "uncovered": [{ "frId": "FR-03", "weight": 3 }] },
  "scope": { "counts": { "ambiguous": 1 } },
  "complexity": { "distribution": { "high": 1, "medium": 1, "low": 1 } },
  "dependency": { "cycles": [], "stats": { "maxFanIn": 4 }, "externalDeps": ["SYS-PAY"] },
  "cpm": { "criticalPath": ["T-01", "T-02"], "nodes": [], "projectDurationHours": 32 },
  "schedule": { "overloads": [{ "userId": "U1" }], "violations": [] },
  "effortById": { "T-01": 16, "T-02": 8 },
  "riskRuleTable": [],
  "topN": 40
}
```

#### Algorithm

1. Mỗi **trigger** map → base `(P, I)` từ rule table (defaults giống heuristic hiện tại):

| Trigger | Base P | Base I |
|---------|--------|--------|
| Uncovered weight cao / FR thiếu AC | 3 | 4 |
| Ambiguous count &gt; 0 | 3 | 3 |
| High-band ratio &gt; 0.4 | 3 | 4 |
| Cycle đã từng tồn tại / external dep | 4 | 5 |
| Critical path ratio &gt; 0.5 | 3→**+1 P** | 4 |
| Schedule overload | 3 | 4 |

2. Clamp `P, I ∈ [1, 5]`; `score = P × I`.
3. Band: `≤4 low`, `≤9 medium`, `≤15 high`, else `critical` (`bandFromScore`).
4. **Bổ sung** `exposure = score × effortHoursAtRisk` (tổng effort task/FR bị ảnh hưởng).
5. Sort `exposure` desc rồi `score` desc; lấy `topN` (default 40).

Tool **không** sinh mitigation narrative (LLM stage 6 có thể viết mitigation từ facts).

#### Output

```json
{
  "risks": [
    {
      "id": "R-01",
      "trigger": "UNCOVERED_FR",
      "category": "scope",
      "probability": 3,
      "impact": 4,
      "score": 12,
      "band": "high",
      "exposure": 36,
      "affectedIds": ["FR-03"],
      "evidence": [{ "type": "fr", "ref": "FR-03" }]
    }
  ],
  "heatmap": { "low": 0, "medium": 0, "high": 1, "critical": 0 },
  "topN": 40
}
```

**Facts:** `risk.topScore`, `risk.totalExposure`, `risk.countByBand`.

#### Failure modes

| Code | Hành vi |
|------|---------|
| `INVALID_PI` | Clamp + warning |
| `EMPTY_TRIGGERS` | `risks=[]` (hợp lệ) |

---

## Worked example nhóm 2

1. T5 từ 1 capability + FR-01 band high → 3 leaf (be/fe/qa), wbsCode `1.1`–`1.3`.
2. T6: be write User, fe read User → edge fe→be; orderHint `[be, fe, qa…]`.
3. T7: duration từ effort 32/16/… → critical path + `projectDurationHours`.
4. T8: uncovered FR-03 → risk score 12 band high; exposure phụ thuộc effort liên quan.
