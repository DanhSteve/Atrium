# Mapping: 11 AI Analysis jobs → 15 Tools + Gaps

> Mục tiêu: đường refactor từ pipeline hiện tại (`project-service` AI Analysis) sang tool registry deterministic.  
> **Update:** Nhóm A + B + standard envelope đã ship (`utils/tools/`). Roadmap C–J: [08-tool-catalog-groups-b-j-roadmap.md](./08-tool-catalog-groups-b-j-roadmap.md).

### Group A / B runtime status

| Tool | Status |
|------|--------|
| T1 / A1 traceability | **Shipped** |
| T2 / A2 coverage | **Shipped** |
| T3 complexity | **Shipped** (chưa thay `inferComplexity` trong capability job) |
| A3 completeness / A4 consistency / Gate A | **Shipped** |
| A5–A10 on-demand | **Shipped** (deterministic subset; no embedding / no historical P95) |
| T4 / B1 scope_analysis | **Shipped** |
| B2 scope_change_impact | **Shipped** (schedule delta optional) |
| B3 / T14 constraint_validation | **Shipped** (subset hard rules; SKIP khi thiếu data) |

**Remaining gaps:** G1–G4, G6 (T5–T15); G3 wire T3→effort; A5 embedding; A9 historical benchmarks; Groups C–J.

## 1. Bảng mapping job → tool

Nhãn refactor:

| Nhãn | Ý nghĩa |
|------|---------|
| `extract-as-is` | Logic engine đã deterministic → tách thành tool gần như nguyên vẹn |
| `extract-and-fix` | Có engine nhưng sai/thiếu (weights, calendar, performance…) → tách + sửa theo spec |
| `new-tool` | Chưa có tương đương trong code |
| `keep-llm` | Phần sinh nội dung/cấu trúc vẫn LLM; số liệu phải đi qua tool |

| Job hiện tại (`aiAnalysisJobs.constants.js`) | Engine / LLM hôm nay | Tool đích | Nhãn | Ghi chú |
|---------------------------------------------|----------------------|-----------|------|---------|
| `hierarchyDecomposition` | LLM + merge FR | — (projection input) | `keep-llm` | Không phải tool tính; output là canonical hierarchy cho T5 |
| `requirementAnalysis` | LLM + heuristic gap | T4 (+ một phần T2) | `extract-and-fix` / `keep-llm` | Gap text = LLM; scope class = T4 rules |
| `capabilityAnalysis` | LLM + `inferComplexity` | T3 | `extract-and-fix` | Bỏ length heuristic; complexity chỉ từ T3 |
| `wbsGeneration` | LLM tasks | T5 (+ T15) | `extract-and-fix` / `keep-llm` | Skeleton = T5; tên/gộp = LLM proposal qua T15 |
| `dependencyAnalysis` | Heuristic + cycle + LLM soft edges | T6 | `extract-and-fix` | Giữ DFS/Kahn/break; thêm transitive reduction; soft edges LLM optional ngoài tool |
| `architectureRiskAnalysis` | Heuristic P×I + LLM narrative | T8 | `extract-and-fix` | Score/band/exposure = T8; mitigation text = LLM |
| `effortRoleAnalysis` | Engine 8/16/32 + role matrix | T9 (+ hours từ T3 band) | `extract-and-fix` | Hours từ band T3; FTE dùng window capacity |
| `sequencingCpm` | Engine CPM pure | T7 | `extract-as-is` | Thêm `freeFloat`; giữ `FLOAT_EPSILON=1e-6` |
| `employeeMatching` | Engine additive score | T10 | `extract-and-fix` | Weights tổng 1; dùng `performance` |
| `scheduleCapacity` | Greedy pack 8h UTC | T12 (+ T11) | `extract-and-fix` | Capacity theo ngày org calendar; maxTasksPerUser=8 |
| `projectPlan` | Aggregate execution plan | T13 / T14 (một phần) | `extract-and-fix` / `new-tool` | Plan sheet = projection; so sánh/publish gate = T13/T14 |

### Tools mới hoàn toàn (`new-tool`)

| Tool | Lý do |
|------|-------|
| T1 `traceability_graph` | Chưa có graph SSOT đo orphan/dangling/chain |
| T2 `requirement_coverage` | Chưa đo weighted coverage FR leaf |
| T14 `constraint_validation` | Chưa có rule engine `canPublish` |
| T15 `wbs_quality` | Chưa có checklist 8/80 / 100% FR→task |
| T11 `employee_capacity` (như **tool trong pipeline**) | Math đã có ở `rangeCapacityMath` / pool nhưng **không** gắn vào AI Analysis schedule path |

`listOrgResourcePool` + `rangeCapacityMath` ≈ extract-as-is cho **T11** khi wire vào pipeline.

## 2. Gaps tính toán (G1–G6)

| ID | Mô tả | Chứng minh trong code | Tool sửa |
|----|--------|----------------------|----------|
| **G1** | Scheduler cap cứng 8h/ngày, weekday UTC; **không** đọc holiday / `availableHours` pool | `DAILY_CAP_HOURS = 8` — [aiAnalysisScheduleCapacity.js](../../services/project-service/src/utils/aiAnalysis/aiAnalysisScheduleCapacity.js) L11, L171; so với [rangeCapacityMath.js](../../services/project-service/src/utils/staffing/rangeCapacityMath.js) (calendar + holiday) | T11 + T12 |
| **G2** | `performance` 90 ngày có trên pool nhưng **không** vào score matching | [aiAnalysisMatching.js](../../services/project-service/src/utils/aiAnalysis/aiAnalysisMatching.js) `scorePoolItemForTask` — không đọc performance; `SHORTLIST_K = 5` L8 | T10 |
| **G3** | Complexity suy từ độ dài text rồi map 8/16/32h | `inferComplexity` — [aiAnalysisCapability.js](../../services/project-service/src/utils/aiAnalysis/aiAnalysisCapability.js) L216–221; `COMPLEXITY_HOURS` — [aiAnalysisEffort.js](../../services/project-service/src/utils/aiAnalysis/aiAnalysisEffort.js) L10–14 | T3 → T9 |
| **G4** | `maxTasksPerUser` lệch **8** vs **12** | Default 8 — [aiAnalysisAssignment.js](../../services/project-service/src/utils/aiAnalysis/aiAnalysisAssignment.js) L73; schedule dùng 12 — [aiAnalysisScheduleCapacity.js](../../services/project-service/src/utils/aiAnalysis/aiAnalysisScheduleCapacity.js) L318 | T12 (`maxTasksPerUser: 8`) |
| **G5** | ~~Không có coverage / traceability~~ → **partial closed** (Recipe T1/T2 trong `utils/tools/`; FR→TASK đủ khi có WBS/T15) | `analyses.requirementTools` trên snapshot create | T15 còn lại |
| **G6** | Không rule engine constraint + không MCDA evaluation → không chặn publish / so sánh phương án | Job `projectPlan` aggregate; không `canPublish` rule set | T13, T14 |

### Hằng số cần giữ khi extract

| Hằng số | Giá trị | File |
|---------|---------|------|
| `FLOAT_EPSILON` | `1e-6` | `aiAnalysisSequencingCpm.js` L5 |
| Risk band | ≤4 low, ≤9 medium, ≤15 high, else critical | `aiAnalysisRisk.js` `bandFromScore` L50+ |
| `RISK_TOP_N` | 40 | `aiAnalysisRisk.js` L23 |
| `COMPLEXITY_HOURS` | low 8 / medium 16 / high 32 | `aiAnalysisEffort.js` L10–14 |
| `LEVEL_FROM_COMPLEXITY` | 2 / 3 / 4 | `aiAnalysisEffort.js` L15–18 |
| `SHORTLIST_K` | 5 | `aiAnalysisMatching.js` L8 |
| `HOURS_PER_FTE` | 40 (chỉ fallback 1 tuần) | `aiAnalysisMatching.js` L9 — T9 ưu tiên capacity window |
| `DAILY_CAP_HOURS` | 8 (legacy) | `aiAnalysisScheduleCapacity.js` L11 — T12 thay bằng T11 `byDay` |

## 3. Thứ tự refactor đề xuất (ít rủi ro → nhiều)

Giữ nguyên shape `pack.aiAnalysis` v2 ([aiAnalysisContainer.js](../../services/project-service/src/utils/aiAnalysis/aiAnalysisContainer.js)); tool ghi đúng field hiện có trước, thêm field mới opt-in sau.

| Phase | Việc | Job ảnh hưởng | Rủi ro |
|-------|------|---------------|--------|
| **R0** | Tạo module `tools/` + adapter đọc/ghi container; không đổi API | — | Thấp |
| **R1** | Extract **T7** `cpm_analysis` từ `aiAnalysisSequencingCpm.js` (`extract-as-is` + freeFloat) | `sequencingCpm` | Thấp |
| **R2** | Wire **T11** từ `rangeCapacityMath` / pool vào pipeline (chưa đổi pack schedule) | input cho matching | Thấp |
| **R3** | Extract **T6** dependency (cycle/break/topo) + transitive reduction | `dependencyAnalysis` | Trung bình |
| **R4** | Extract **T8** risk scoring (P×I/band); LLM chỉ mitigation | `architectureRiskAnalysis` | Trung bình |
| **R5** | **T10** fix weights + performance; **T12** dùng T11 + `maxTasksPerUser=8` | `employeeMatching`, `scheduleCapacity` | Trung bình–cao (đổi số lịch) |
| **R6** | **T3** complexity rubric; effort đọc band T3 (G3) | `capabilityAnalysis`, `effortRoleAnalysis` | Trung bình |
| **R7** | **T5** skeleton WBS + **T15** quality gate; LLM proposal path | `wbsGeneration` | Cao (UX wizard) |
| **R8** | **T1/T2/T4** + Gate A; **T14** Gate D; **T13** multi-alt | mới + `projectPlan` | Cao (product policy) |

### Không làm trong refactor sớm

- Đổi semantics edge `from depends on to` (RULE-04).
- Đổi schema Mongo / API public `/ai-analysis/run`.
- Gắn OR-Tools bắt buộc (T12 giữ heuristic SSGS).

## 4. Job → Fact keys (adapter cheat sheet)

| Job / Tool | Fact keys chính | Container path hiện tại |
|------------|-----------------|-------------------------|
| T7 | `cpm.projectDurationHours`, `cpm.criticalPath` | `planning.theoreticalCpm`, `planning.criticalWorkIds`, `planning.sequence` |
| T6 | `dep.orderHint`, `dep.cycleCount` | `analyses.dependency.edges`, `orderHint` |
| T8 | `risk.countByBand`, `risk.totalExposure` | `analyses.risk.items` |
| T10 | `match.unmatchedCount` | `resource.recommendations`, `resource.fte` |
| T12 | `schedule.projectEnd` | `resource.schedule`, `planning.completion` |
| T2 | `coverage.weighted` | *(chưa có — thêm `analyses.coverage` hoặc `meta`)* |
| T14 | `constraints.canPublish` | *(chưa có — gate trước confirm/publish)* |

## 5. Liên kết tài liệu

- Contract & DAG: [00-pipeline-and-tool-contract.md](./00-pipeline-and-tool-contract.md)
- Nhóm 1–4: [01](./01-requirement-analysis-tools.md) · [02](./02-planning-tools.md) · [03](./03-resource-schedule-tools.md) · [04](./04-evaluation-tools.md)
- ADR workbook: [0003-phase1-four-workbooks.md](../adr/0003-phase1-four-workbooks.md)
- Job constants: [aiAnalysisJobs.constants.js](../../services/project-service/src/constants/aiAnalysisJobs.constants.js)
