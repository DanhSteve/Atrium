# AI Project Planning — Pipeline & Tool Contract

> Spec + **runtime Nhóm A + B** đã ship trong `project-service` (`src/utils/tools/`).  
> Tham chiếu ADR 0003 (workbook layers) và container `pack.aiAnalysis` schema v2.  
> Nguyên tắc: **Tools compute, they don't speculate** — LLM chỉ suy luận trên facts đã verify.  
> Roadmap C–J: [08-tool-catalog-groups-b-j-roadmap.md](./08-tool-catalog-groups-b-j-roadmap.md).

### Runtime Registry (standard envelope)

```text
ToolDescriptor = {
  name, version,              // evidence.toolVersion = "v1"
  purpose,                    // required
  algorithm: string[],        // required named steps
  contextImpact: {            // context key → { affects, type }
    deadline?: { affects, type: "constraint"|"policy"|... },
  },
  input: { data: string[], context: string[], policy: string[] },
  outputKeys: string[],
  invocationMode: "recipe" | "on_demand" | "validation",
  dependsOn: string[],
  deterministic: true, llmCalls: 0,
  run(input, ctx) -> ToolResult
}

NormalizedInput = { data, context, policy }   // legacy flat auto-normalized
ToolResult.evidence = {
  sourceIds, formula?, policyVersion?, dataSnapshot?, toolVersion, inputHash
}
```

- Entry: [services/project-service/src/utils/tools/index.js](../../services/project-service/src/utils/tools/index.js)
- Recipe wave (A + B1) → `pack.aiAnalysis.analyses.requirementTools` khi tạo snapshot (`REQUIREMENT_TOOLS_RECIPE`, default on).
- AI/on-demand **chỉ** qua `registry.execute(..., { allowedModes: ['on_demand'] })`.
- Gate A: đọc coverage + completeness + consistency (+ `scope.ambiguousCount` khi threshold set).
- B2 `scope_change_impact` / B3 `constraint_validation`: on_demand / validation.

## 1. Triết lý

| Vai trò | Được làm | Không được làm |
|--------|----------|----------------|
| **Tool (T1–T15)** | Tính toán deterministic, trả Fact + evidence | Gọi LLM, random, đọc `Date.now()`, tự nới ràng buộc |
| **AI Context (3A)** | Chuẩn bị problem type, objectives, constraints | Sinh score / hours / date |
| **AI Reasoning (6)** | Đọc Context + Facts, giải thích trade-off | Bịa số khi thiếu Fact |
| **Human (9)** | Approve / edit / reject | Bị thay thế bởi `bestByScore` |

## 2. Tool contract chuẩn

```text
ToolDescriptor = {
  name,              // vd. "cpm_analysis"
  version,           // semver integer, vd. 1
  algorithmVersion,  // optional; default = version
  deterministic: true,
  llmCalls: 0,
  invocationMode,    // "recipe" | "on_demand" | "validation"
  dependsOn,         // fact keys required before execute
  requiredContext,   // context keys
  requiredData,      // projection keys (documentation / adapter)
  inputSchema,       // JSON Schema (mô tả trong từng file nhóm)
  outputSchema,
  run(input, ctx) -> ToolResult
}

ToolResult = {
  data,              // payload theo outputSchema
  facts: Fact[],
  warnings: Warning[],
  meta: {
    tool, version,
    inputHash,       // hash canonical của input đã normalize
    durationMs,
    factCount,
    warningCount
  }
}

Fact = {
  key,               // vd. "cpm.projectDurationHours"
  value,             // number | string | boolean | object (JSON-serializable)
  unit?,             // "hours" | "ratio" | "count" | ...
  source: { tool, version },
  evidence: [{ type, ref }]   // type: "fr"|"task"|"edge"|"rule"|"node"; ref: id
}

Warning = {
  code,              // vd. "MISSING_AC", "DANGLING_REF"
  severity: "info"|"warn"|"error",
  message,           // ngắn, không khuyến nghị nghiệp vụ
  refs?: string[]
}
```

### Quy tắc bắt buộc

1. **Cùng input đã normalize → cùng output** (không random, không thời gian hệ thống).
2. Thời gian / calendar window phải truyền qua `input` (RULE-01).
3. Tool chỉ trả **fact có chứng minh**; không trả câu khuyến nghị kiểu “nên chọn X”.
4. Lỗi dữ liệu → `warnings[]` + fact `dataQuality`; **không throw** để “đoán bù”.
5. Tool **không** query Mongo, **không** gọi HTTP service khác, **không** nhận `x-user-id` — authz ở controller/service.
6. `meta.inputHash` = hash ổn định (sort key, omit undefined) dùng làm **idempotency / cache key**.

### Observability (phase implement)

Log structured: `{ name, version, inputHash, durationMs, factCount, warningCount }`.  
**Không** log nội dung requirement / tên nhân sự.

## 3. Canonical Data (Source of Truth)

Tool nhận **projection read-only**, không sở hữu DB:

| Domain | Nguồn | Ghi chú |
|--------|-------|---------|
| FR / NFR / BR / UC | `RequirementPack` | [RequirementPack.js](../../services/project-service/src/models/RequirementPack.js) |
| Capability / hierarchy / gap / risk / dependency | `pack.aiAnalysis.analyses.*` | [aiAnalysisContainer.js](../../services/project-service/src/utils/aiAnalysis/aiAnalysisContainer.js) schema v2 |
| WBS / tasks / effort / CPM / schedule | `pack.aiAnalysis.planning.*` + `resource.*` | Cùng container |
| Calendar + holiday | `GovernanceSettings.workingCalendar` | [GovernanceSettings.js](../../services/project-service/src/models/GovernanceSettings.js) |
| Nhân sự / skill / capacity / performance | `listOrgResourcePool` + `UserProfile.capability` | [orgResourcePool.service.js](../../services/project-service/src/services/orgResourcePool.service.js); whitelist skill [capabilityCatalog.js](../../services/user-service/src/constants/capabilityCatalog.js) |

Workbook layering (SSOT nghiệp vụ): [docs/adr/0003-phase1-four-workbooks.md](../adr/0003-phase1-four-workbooks.md).

## 4. Business rules

| ID | Rule |
|----|------|
| RULE-01 | Tool không gọi LLM, không random, không đọc `Date.now()` — thời gian qua input. |
| RULE-02 | Mọi số LLM trình bày phải có `Fact` với `source.tool`; không có fact → không được nói. |
| RULE-03 | Effort đơn vị **giờ** ở T5–T9; chỉ T12 đổi sang ngày lịch. |
| RULE-04 | Edge semantics: **`from` depends on `to`** (giữ như engine hiện tại). |
| RULE-05 | Hard constraint fail → chặn publish; tool không tự nới ràng buộc. |

## 5. Pipeline DAG + 5 Gate

```mermaid
flowchart TD
  Canon[Canonical Data] --> T1[T1 traceability_graph]
  Canon --> T3[T3 requirement_complexity]
  Canon --> T4[T4 scope_analysis]
  T1 --> T2[T2 requirement_coverage]
  T2 --> GateA{"Gate A: coverage + ambiguity"}
  T4 --> GateA
  GateA --> T5[T5 wbs_generation]
  T3 --> T5
  T5 --> T15[T15 wbs_quality]
  T15 --> GateB{"Gate B: WBS quality"}
  GateB --> T6[T6 dependency_analysis]
  T6 --> GateC{"Gate C: no cycle"}
  GateC --> T7[T7 cpm_analysis]
  T7 --> T9[T9 role_skill_requirement]
  T3 --> T9
  T9 --> T11[T11 employee_capacity]
  T11 --> T10[T10 skill_match]
  T9 --> T10
  T10 --> T12[T12 capacity_schedule]
  T7 --> T12
  T11 --> T12
  T12 --> T8[T8 risk_analysis]
  T2 --> T8
  T6 --> T8
  T12 --> T14[T14 constraint_validation]
  T8 --> T13[T13 plan_evaluation]
  T14 --> GateD{"Gate D: hard constraints"}
  GateD --> T13
  T13 --> Reason[AI Decision Reasoning: LLM đọc facts]
  Reason --> Human{"Gate E: Human approval"}
  Human --> Init[Project initialization]
```

### Parallelism

- Song song: `{T1 → T2}` ∥ `T3` ∥ `T4`.
- LLM chỉ ở: (i) stage 3A — hiểu bài toán / đề xuất tên & gộp-tách WBS (phải qua T15 trước khi ghi); (ii) stage 6 — reasoning trên facts. LLM **không** sinh `score`, `hours`, `date`.

### Gate definitions

| Gate | Điều kiện pass (đo được) | Khi fail |
|------|--------------------------|----------|
| **A** | `weightedCoverage ≥ threshold` (T2) **và** `ambiguousCount` (T4) ≤ ngưỡng cấu hình | Dừng trước WBS; trả uncovered + ambiguous list |
| **B** | T15 `blockers[]` rỗng (các check hard của WBS quality) | Không chạy dependency/CPM |
| **C** | T6 `cycles[]` rỗng sau break; hoặc `removedEdges` đã ghi evidence và graph DAG | Không chạy CPM |
| **D** | T14 `hardFailCount === 0` → `canPublish === true` | Chặn publish WBS / create-project |
| **E** | Human explicit approve | Không khởi tạo project / import work |

## 6. Fact store (logical)

Giữa các bước, facts gắn vào container logic (tương đương `pack.aiAnalysis` khi implement):

```text
FactStore = {
  byKey: Map<string, Fact>,
  byTool: Map<toolName, Fact[]>,
  inputHashes: Map<toolName, string>
}
```

- Ghi đè Fact cùng `key` chỉ khi `inputHash` của tool đó đổi (re-run có chủ đích).
- Downstream tool đọc Fact qua key ổn định (vd. `coverage.weighted`, `cpm.projectDurationHours`), không parse lại raw text.

## 7. Error model

| Tình huống | Hành vi tool |
|------------|--------------|
| Ref tới id không tồn tại | Warning `DANGLING_REF`; bỏ cạnh/node đó khỏi tính chính; fact `dataQuality.danglingCount` |
| Input thiếu field bắt buộc | Warning `MISSING_REQUIRED`; trả `data` partial + `facts` đủ để biết thiếu gì |
| Graph cycle không break được | Warning `CYCLE_UNRESOLVED`; Gate C fail |
| Division by zero (vd. không có FR leaf) | `weightedCoverage = null` + warning `EMPTY_DENOMINATOR`; Gate A fail |
| Pool rỗng | T10 trả `unmatched` cho mọi task; không bịa candidate |

## 8. Catalog 15 tools

| ID | Name | Nhóm | File |
|----|------|------|------|
| T1 | `traceability_graph` | Requirement & Analysis | [01](./01-requirement-analysis-tools.md) |
| T2 | `requirement_coverage` | Requirement & Analysis | [01](./01-requirement-analysis-tools.md) |
| T3 | `requirement_complexity` | Requirement & Analysis | [01](./01-requirement-analysis-tools.md) |
| T4 | `scope_analysis` | Requirement & Analysis | [01](./01-requirement-analysis-tools.md) |
| T5 | `wbs_generation` | Planning | [02](./02-planning-tools.md) |
| T6 | `dependency_analysis` | Planning | [02](./02-planning-tools.md) |
| T7 | `cpm_analysis` | Planning | [02](./02-planning-tools.md) |
| T8 | `risk_analysis` | Planning | [02](./02-planning-tools.md) |
| T9 | `role_skill_requirement` | Resource & Schedule | [03](./03-resource-schedule-tools.md) |
| T10 | `skill_match` | Resource & Schedule | [03](./03-resource-schedule-tools.md) |
| T11 | `employee_capacity` | Resource & Schedule | [03](./03-resource-schedule-tools.md) |
| T12 | `capacity_schedule` | Resource & Schedule | [03](./03-resource-schedule-tools.md) |
| T13 | `plan_evaluation` | Evaluation | [04](./04-evaluation-tools.md) |
| T14 | `constraint_validation` | Evaluation | [04](./04-evaluation-tools.md) |
| T15 | `wbs_quality` | Evaluation | [04](./04-evaluation-tools.md) |

Mapping sang 11 job hiện tại: [05-mapping-current-code.md](./05-mapping-current-code.md).

## 9. Biên LLM ↔ Tool

```text
Allowed LLM outputs (không phải Fact):
  - narrative explanation, trade-off text, alternative labels
  - WBS rename / merge-split *proposals* (phải chạy lại T5 skeleton + T15)

Forbidden LLM outputs (phải đến từ Tool):
  - coverage %, complexity score/band, ES/EF/LS/LF, float
  - P×I score/band, effort hours, FTE, match score
  - schedule dates, utilization %, canPublish, qualityScore
```
