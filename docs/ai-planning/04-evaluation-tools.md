# Nhóm 4 — Evaluation Tools

> Contract: [00-pipeline-and-tool-contract.md](./00-pipeline-and-tool-contract.md).  
> Nguyên tắc: `bestByScore` là **kết quả tính toán**, không phải quyết định cuối — Gate E (Human) quyết định.

## Tổng quan nhóm

| Tool | Thuật toán | Bài toán |
|------|------------|----------|
| T13 `plan_evaluation` | MCDA weighted sum | So sánh phương án |
| T14 `constraint_validation` | Rule engine | Hard/soft constraints, `canPublish` |
| T15 `wbs_quality` | Coverage + checklist | Chất lượng WBS trước Gate B |

Thứ tự pipeline: T5 → **T15** → Gate B; … → T12 → **T14** → Gate D → **T13** → Reasoning → Gate E.

---

### T15 `wbs_quality`

**Version:** 1  
**Chạy ngay sau T5** (trước dependency/CPM).

#### Input

```json
{
  "wbs": { "id": "WP-1", "children": [] },
  "tasks": [
    {
      "id": "T-01",
      "parentId": "WP-1",
      "name": "Login API",
      "sourceFrIds": ["FR-01"],
      "suggestedRoleKey": "backend_developer",
      "effortHours": 16,
      "wbsCode": "1.1"
    }
  ],
  "traceability": { "orphans": [], "dangling": [] },
  "coverage": {
    "uncovered": [],
    "byDimension": { "frToTask": 1 }
  },
  "frLeaves": ["FR-01", "FR-02", "FR-03"],
  "limits": { "maxDepth": 6, "minLeafHours": 8, "maxLeafHours": 80 }
}
```

#### Algorithm (checklist đo được)

Mỗi check trả `status: pass|fail` + `failedIds[]`:

| checkId | Predicate | Severity (block Gate B?) |
|---------|-----------|--------------------------|
| `Q-100-FR-TASK` | Mọi `frLeaves` có ≥1 task `sourceFrIds` chứa fr | **hard** |
| `Q-NO-ORPHAN-TASK` | Mọi task leaf có `sourceFrIds.length ≥ 1` | **hard** |
| `Q-8-80` | Leaf effort ∈ [minLeafHours, maxLeafHours] (nếu đã có effort) | soft nếu chưa có effort; hard nếu đã gán |
| `Q-MUTUAL-EXCL` | Không cặp task nào overlap `sourceFrIds` **và** tên chuẩn hoá giống nhau | soft |
| `Q-MAX-DEPTH` | depth(wbs) ≤ `maxDepth` | hard |
| `Q-LEAF-EFFORT` | Parent không mang `effortHours` riêng (chỉ leaf) | hard khi parent.effortHours &gt; 0 |
| `Q-WP-HAS-ROLE` | Mọi work package / leaf có `suggestedRoleKey` | hard |

`qualityScore = Σ (weight_i × (pass ? 1 : 0)) / Σ weight_i` với weight mặc định: hard checks = 2, soft = 1.

`blockers[]` = checkId hard đang fail.

#### Output

```json
{
  "checks": [
    {
      "checkId": "Q-100-FR-TASK",
      "status": "fail",
      "failedIds": ["FR-03"]
    }
  ],
  "qualityScore": 0.71,
  "blockers": ["Q-100-FR-TASK"]
}
```

**Facts:** `wbsQuality.score`, `wbsQuality.blockerCount`, `wbsQuality.failedCheckIds`.

#### Failure modes

| Code | Hành vi |
|------|---------|
| `EMPTY_TASKS` | Mọi hard check fail; blockers đầy |
| `MISSING_FR_LEAVES` | Skip `Q-100-FR-TASK` với warning (không giả pass) |

---

### T14 `constraint_validation`

**Version:** 1  
**Gate D:** `canPublish = (hardFailCount === 0)`.

#### Input

```json
{
  "planSnapshot": {
    "tasks": [],
    "assignments": [{ "taskId": "T-01", "userId": "U1" }],
    "schedule": { "projectEnd": "2026-04-20", "overloads": [], "unscheduled": [] },
    "edges": [],
    "cycles": [],
    "coverage": { "weightedCoverage": 0.9, "passed": true },
    "risks": [],
    "demandByRole": [{ "roleKey": "backend_developer", "fte": 1 }],
    "rolesPresent": ["backend_developer", "project_manager"]
  },
  "constraints": {
    "deadline": "2026-04-30",
    "budgetHours": 500,
    "teamSize": 5,
    "requiredRoles": ["project_manager", "backend_developer"],
    "minWeightedCoverage": 0.8,
    "policy": { "allowOverallocate": false }
  }
}
```

#### Algorithm

Rule engine declarative: evaluate **toàn bộ** rule (không short-circuit).

Mỗi kết quả: `{ ruleId, severity, status: pass|warn|fail, actual, expected, evidence[] }`.

#### Rule catalog (≥ 8)

| ruleId | Severity | Predicate | expected (ví dụ) |
|--------|----------|-----------|------------------|
| `C-ASSIGNEE-ALL` | hard | Mọi task leaf có assignee trong `assignments` | `unassignedCount === 0` |
| `C-NO-OVERLOAD` | hard | `overloads.length === 0` (trừ khi `allowOverallocate`) | `overloadCount === 0` |
| `C-DEADLINE` | hard | `projectEnd ≤ deadline` | `projectEnd ≤ constraints.deadline` |
| `C-REQUIRED-ROLES` | hard | `requiredRoles ⊆ rolesPresent` | mọi role có mặt |
| `C-NO-CYCLE` | hard | `cycles.length === 0` | `0` |
| `C-COVERAGE` | hard | `weightedCoverage ≥ minWeightedCoverage` | `≥ 0.8` |
| `C-LEAF-EFFORT` | hard | Mọi leaf có `effortHours > 0` | `missingEffortCount === 0` |
| `C-BUDGET` | soft | `sum(effortHours) ≤ budgetHours` | `≤ budgetHours` |
| `C-TEAM-SIZE` | soft | `uniqueAssignees ≤ teamSize` | `≤ teamSize` |
| `C-UNSCHEDULED` | hard | `unscheduled.length === 0` | `0` |
| `C-RISK-CRITICAL` | soft | không có risk band `critical` với exposure top | `criticalCount === 0` |

- Soft fail → `status: warn`, tăng `softWarnCount`, penalty có thể đưa vào T13.
- Hard fail → `status: fail`, `hardFailCount++`, `canPublish = false`.

#### Output

```json
{
  "results": [
    {
      "ruleId": "C-DEADLINE",
      "severity": "hard",
      "status": "pass",
      "actual": "2026-04-20",
      "expected": "<= 2026-04-30",
      "evidence": [{ "type": "rule", "ref": "C-DEADLINE" }]
    }
  ],
  "hardFailCount": 0,
  "softWarnCount": 1,
  "canPublish": true
}
```

**Facts:** `constraints.canPublish`, `constraints.hardFailCount`, `constraints.softWarnCount`.

#### Failure modes

| Code | Hành vi |
|------|---------|
| `MISSING_SNAPSHOT_FIELD` | Rule liên quan → fail hard với actual=`null` (fail-closed) |
| `UNKNOWN_RULE` | Ignore + warning (không làm pass giả) |

---

### T13 `plan_evaluation`

**Version:** 1  
**Algorithm baseline:** MCDA weighted sum.  
**Extension:** TOPSIS (khoảng cách tới ideal) — cùng output schema.

#### Input

```json
{
  "alternatives": [
    {
      "id": "alt-A",
      "label": "Staff heavy",
      "facts": {
        "coverage": 0.9,
        "projectEnd": "2026-04-15",
        "deadline": "2026-04-30",
        "utilizationStddev": 0.12,
        "riskExposure": 120,
        "headcount": 6,
        "costHours": 480
      }
    },
    {
      "id": "alt-B",
      "label": "Lean team",
      "facts": {
        "coverage": 0.85,
        "projectEnd": "2026-04-28",
        "deadline": "2026-04-30",
        "utilizationStddev": 0.05,
        "riskExposure": 200,
        "headcount": 3,
        "costHours": 360
      }
    }
  ],
  "criteriaWeights": {
    "scheduleFit": 0.25,
    "resourceFit": 0.2,
    "riskScore": 0.2,
    "coverage": 0.2,
    "cost": 0.15
  }
}
```

Weights phải tổng ≈ 1 (tolerance 1e-6); nếu không → normalize + warning.

#### Algorithm

1. Xây criterion values:

| Criterion | Công thức raw | Direction |
|-----------|---------------|-----------|
| `scheduleFit` | `1 − clamp((end−start)/(deadline−start), 0, 1)` hoặc slack ngày / window | higher better |
| `resourceFit` | `1 − utilizationStddev` (cân bằng tải) | higher better |
| `riskScore` | `1 − norm(riskExposure)` | higher better |
| `coverage` | `weightedCoverage` | higher better |
| `cost` | `costHours` (hoặc headcount) | **lower** better |

2. Min-max normalize **trong tập alternatives** về [0,1]; với lower-better: `norm = (max − x) / (max − min)` (max=min → 1).
3. `score(alt) = Σ w_i × norm_i`.
4. Rank `score` desc; tie-break `id` asc.
5. `tradeoffs[]`: với mỗi criterion, liệt kê alt thắng/thua so với `bestByScore`.

**`bestByScore` không phải quyết định** — Gate E / Human Review.

#### Output

```json
{
  "criteria": [
    { "key": "scheduleFit", "weight": 0.25, "direction": "higher" },
    { "key": "cost", "weight": 0.15, "direction": "lower" }
  ],
  "alternatives": [
    {
      "id": "alt-A",
      "score": 0.78,
      "rank": 1,
      "byCriterion": { "scheduleFit": 0.9, "cost": 0.4 },
      "tradeoffs": [
        { "criterion": "cost", "vs": "alt-B", "delta": -0.35 }
      ]
    }
  ],
  "bestByScore": "alt-A"
}
```

**Facts:** `eval.bestByScore`, `eval.scores`, `eval.criteriaWeights`.

#### Failure modes

| Code | Hành vi |
|------|---------|
| `SINGLE_ALTERNATIVE` | Rank 1; tradeoffs rỗng; vẫn trả score |
| `ZERO_WEIGHT_SUM` | Error warning; không trả best giả |
| `MISSING_FACT` | Criterion đó norm=0 + warning |

---

## Worked example nhóm 4

**T15:** 3 FR leaf, chỉ 2 có task → `Q-100-FR-TASK` fail trên FR-03 → Gate B block.

Sau khi bổ sung task cho FR-03 và chạy hết T6–T12:

**T14:** deadline ok, coverage 0.9, no overload → `canPublish=true`.

**T13:** alt-A vs alt-B theo bảng trên → `bestByScore=alt-A` (schedule/coverage tốt hơn); Human vẫn có thể chọn alt-B vì cost thấp hơn (trade-off đã ghi trong output).
