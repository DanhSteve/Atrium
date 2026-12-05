# AI Project — WHAT / HOW: cơ chế, I/O tool & LLM, exception

> **SoT as-is** (runtime hiện tại). Cập nhật khi đổi DAG, catalog tool, hoặc contract container.  
> Ownership: `ai-project-planning-service` (compute) · `project-service` (pack, Gate HTTP, materialize).

---

## 1. Cơ chế hoạt động (end-to-end)

### 1.1 Hai pha + hai cổng HITL

```text
Intake / Snapshot
    → Phase WHAT (SRS-oriented: BG…FR…UC/Data)
    → Gate 1 (BA → [Tech] → PO) trên project-service HTTP
    → Phase HOW (WBS → Dep → Risk → Quality → Schedule → finalize plan)
    → Gate 2 (PM → [Tech] → PO) trên project-service HTTP
    → Materialize / execution (ngoài phạm vi graph)
```

| Lớp | Trách nhiệm |
|-----|-------------|
| **FE** | Wizard / HITL workspace; poll phase run; Gate UI |
| **project-service** | Pack, snapshot bind, `startRun` S2S, apply callback, stamp Gate lanes, materialize WHAT artifacts |
| **ai-project-planning-service** | Hydrate input, LangGraph `whatPhaseGraph` / `howPhaseGraph`, tool/LLM, callback kết quả |
| **Infra LLM** | OpenAI-compatible / Ollama (qua `@enterprise/shared` + `runtime/ollamaGenerate`) |

**Nguyên tắc:**

- Start run: project → APS **202** + `runId`; **không** await LLM trên HTTP user.
- Điều phối phase: **chỉ** LangGraph (`runWhatPhaseLangGraph` / `runHowPhaseLangGraph`). Không còn vòng JS phase song song.
- Gate 1/2 **approve** = HTTP trên project-service — **không** stamp trong graph.
- HITL **in-run** (ví dụ `wbs_confirm`, clarify) = interrupt/resume APS + facade project — khác Gate approve.

### 1.2 Sequence runtime

```mermaid
sequenceDiagram
  participant FE as Client
  participant PS as project_service
  participant APS as ai_project_planning_service
  participant LG as LangGraph

  FE->>PS: Start AI phase WHAT/HOW
  PS->>PS: phaseRuns pending + remoteRunId
  PS->>APS: POST /internal/runs
  APS-->>PS: 202 runId
  APS->>APS: hydrate snapshot/pack/toolData
  APS->>LG: whatPhaseGraph / howPhaseGraph
  LG-->>APS: container + srsProposal + stopReason
  APS->>PS: job-result callback
  PS->>PS: merge pack + Gate side effects
```

### 1.3 Vòng trong một phase (ReAct + Pattern B)

**WHAT**

1. `prepareWhat` — corpus từ snapshot, context package, budget.  
2. `selectTools` — LLM (hoặc fallback eligibility) chọn tool trong catalog.  
3. **Send** song song: section subgraph (fact → propose → accept) hoặc `WhatFrTool`.  
4. `frCheckpoint` (sau FR) — revision / pin baseline.  
5. Lặp select cho đến đủ catalog / budget / deadlock.  
6. `metaGate` (CHECK, **không LLM**) → `scoreCompleteness` → `emitReady` | `emitIncomplete`.

**HOW**

1. `prepareHowContext` — context + catalog nhân sự (`toolData.employees`).  
2. `selectTools` — chỉ tool **eligible** (soft DAG).  
3. **Send**: Pattern B sec (`Dependency` / `Risk` / `Quality`) hoặc plain tools (`WbsTool`, `ScheduleTool`).  
4. `wbsCheckpoint` — optional interrupt xác nhận WBS.  
5. `finalizePlan` — **deterministic** ghép `executionPlan` / `planManifest` (không phải ReAct tool).  
6. `emitReady` | `emitIncomplete`.

### 1.4 Container & nguồn dữ liệu

| Khái niệm | Ý nghĩa |
|-----------|---------|
| **snapshot** | Ảnh freeze intake/docs — bind run; không phải “mọi thứ đưa vào LLM” |
| **pack** | Domain pack trên project-service; sau callback merge `planning` / `analyses` / `resource` / `phaseRuns` |
| **container** | Working state trong graph (merge sâu); authoritative sau callback thành công |
| **corpus / contextPackage** | Retrieval / prompt fragments (WHAT raw derive, HOW sec context) |
| **toolExecutions** | Nhật ký attempt/status/validation từng tool — SoT eligibility & completeness |
| **srsProposal.generated.*** | Output WHAT theo section (items có prefix BG/BR/FR/…) |

---

## 2. Phase WHAT — từng sec / tool / LLM

### 2.1 Catalog & DAG

**Thứ tự peer (ReAct catalog / Kahn):**  
`WhatBGTool` → `WhatBRTool` → `WhatNFRTool` → `WhatScopeTool` → `WhatBPMTool` → `WhatActorsTool` → **`WhatFrTool`** → `WhatUCTool` → `WhatDataTool`.

**Phụ thuộc cứng:**

- `WhatUCTool`, `WhatDataTool` ← **`WhatFrTool`** thành công.
- BG / BR / NFR / Scope / BPM / Actors / FR: **deps = []** (có thể chạy song song với FR).

**Không còn trong registry active:** Glossary, Assumption, Traceability, Interface (wave-1 đã gỡ interface khỏi LLM catalog).

SoT: `orchestration/whatToolDag.js`, `whatSecs/sectionCatalog.js`, `semantic/sectionDeriveRegistry.js`.

### 2.2 Pipeline section (trừ FR) — Pattern B

Mỗi `What*Tool` (BG…Actors, UC, Data) qua subgraph:

| Bước | Hàm | LLM? | Input | Output |
|------|-----|------|-------|--------|
| **fact** | `prepareSectionDerive` | Không | `pack`, `snapshot`, `srsProposal`, `frUnderstanding`, `contextPackage`, `locale`, policy env | `prepared` (`mode`: `llm` \| `result`, bundle prompt hoặc kết quả sẵn) |
| **propose** | `proposeSectionJson` | **Có** nếu `mode=llm` | Bundle prompt + maxTokens/timeout | JSON thô section |
| **accept** | `acceptSectionDerive` + apply state | Không (validate/stamp) | prepared + proposed | Items chuẩn hoá → `srsProposal.generated.<section>` |

**Ý nghĩa các mode `prepare` (không gọi LLM):** ví dụ sheet đã có, LLM disabled, GROUNDED_FIRST, BRQ seed, `RAW_DERIVE_NOT_APPLICABLE` — trả `mode=result`.

### 2.3 Bảng I/O theo tool WHAT

| Tool | engine | Section / result key | LLM chỗ nào | Input chính (ý nghĩa) | Output chính (ý nghĩa) |
|------|--------|----------------------|-------------|------------------------|-------------------------|
| **WhatBGTool** | `bg` | `businessGoals` / `goals` | `proposeSectionJson` → semantic runtime | Pack Customer Raw + corpus: ngữ cảnh “khách muốn gì” | Danh sách mục tiêu kinh doanh (prefix BG) cho SRS |
| **WhatBRTool** | `br` | `businessRules` / `rules` | LLM; fallback field-seed từ FR nếu empty | Raw + FR signals | Quy tắc nghiệp vụ (BR) ràng buộc hệ thống |
| **WhatNFRTool** | `nfr` | `nonFunctionalRequirements` / `nfrs` | LLM | Raw + FR brief | NFR (hiệu năng, bảo mật, …) |
| **WhatScopeTool** | `scope` | `scope` / `scopeItems` | LLM (+ extract deterministic theo policy) | Raw | Phạm vi in/out (SC) |
| **WhatBPMTool** | `bpm` | `processes` / `processes` | LLM hoặc **GROUNDED_FIRST** (default) | Raw + FR brief | Quy trình nghiệp vụ (BPM) |
| **WhatActorsTool** | `actors` | `actors` / `actors` | LLM / deterministic-from-raw | Raw | Actor / vai trò (ACT) |
| **WhatFrTool** | `fr` | `functionalRequirements` + backlog | Xem §2.4 | Snapshot/pack/corpus/`frOpts` | FR items + epic/backlog structure + integrity gates |
| **WhatUCTool** | `uc` | `useCases` / `useCases` | LLM hoặc GROUNDED_FIRST; **cần FR** | FR understanding + proposal | UC gắn FR (UC) |
| **WhatDataTool** | `data` | `entities` / `entities` | LLM hoặc GROUNDED_FIRST; **cần FR** | FR + raw | Entity miền (ENT) |

### 2.4 WhatFrTool — nhiều bước LLM / deterministic

Entry: `semantic/frSectionHooks.js` → `runFrSemanticTask.js`.

| Bước | LLM? | Input | Output | Ý nghĩa |
|------|------|-------|--------|---------|
| Facts / requirementAnalysis | Chủ yếu deterministic | Snapshot, pack | Fragments phân tích | Chuẩn bị tín hiệu trước đề xuất FR |
| **proposeFrFromCrWithLlm** | **Có** | Customer requirements / CR slices, context | FR candidates | CR → đề xuất Functional Requirements |
| RAG / assembleTaskContext (optional) | Retrieval | Query từ task FR | Chunks bổ sung prompt | Giảm ảo giác khi có corpus |
| **assignFrEpicsWithLlm** | **Có** | FR list | Epic assignment | Nhóm FR thành epic (Story ≠ FR) |
| buildBacklogStructureFromFr | Deterministic | FR + epics | `backlogStructure` | SoT Gate1 / HOW WBS đọc stories |
| Integrity / conflictAmbiguity | Deterministic | Graph quan hệ FR | `requirementIntegrityGate`, `conflictAmbiguityGate` | Chặn lỗi cấu trúc; ambiguity “mềm” không hard-block |

Sau tool: **`frCheckpoint`** ghi revision / baseline FR trên planning revision.

### 2.5 LLM ngoài tool section (WHAT)

| Chỗ | Vai trò | Input | Output |
|-----|---------|-------|--------|
| **`selectTools` (ReAct)** | Agent planner chọn tool tiếp | State messages + eligible tools | Tool calls |
| Fallback `decideWhatByEligible` | Khi LLM off | Eligibility set | Tool tiếp theo theo thứ tự |

**`metaGate`:** không LLM — chỉ CHECK sẵn sàng Gate1 (`readyForGate1`).

---

## 3. Phase HOW — từng sec / tool / LLM

### 3.1 Catalog & DAG (soft)

**ReAct catalog:**  
`WbsTool` → `DependencyTool` → `RiskTool` → `QualityPlanTool` → `ScheduleTool`.

| Tool | Soft deps |
|------|-----------|
| WbsTool | — (đọc Gate1 `approvedBacklogStructure`) |
| DependencyTool | ← WbsTool |
| RiskTool | ← DependencyTool |
| QualityPlanTool | ← RiskTool |
| ScheduleTool | ← DependencyTool |

**Không còn phase node:** BacklogMap, Architecture, Effort, Deploy, Sequencing, EmployeeMatching riêng (Matching gập vào Schedule trước CPM).  
**ProjectPlan:** node graph **`finalizePlan`** — không chọn được từ ReAct.

SoT: `orchestration/howToolDag.js`, `orchestration/jobToToolsMap.js`.

### 3.2 Pattern sec HOW (Dependency / Risk / Quality)

Graph típ: **semantic → fact → propose (LLM) → accept**.

| Bước | Ý nghĩa | LLM? |
|------|---------|------|
| semantic | Chuẩn hoá tín hiệu từ container/upstream | Không |
| fact | Đóng gói facts/allow-list cho prompt | Không |
| propose | Gọi LLM sec (`invokeHowSemanticLlm` / propose*) | **Có** (khi `HOW_SEC_TOOL_LLM*` on) |
| accept | Validate schema, stamp `analyses.*` / `planning.*` | Không |

Cờ: `howSecs/howSecToolLlmFlag.js` (`HOW_SEC_TOOL_LLM`, per-sec override). Default: bật khi planning LLM enabled — **không** fallback heuristic engine.

### 3.3 Bảng I/O theo tool HOW

| Tool | Graph | LLM chỗ nào | Input chính (ý nghĩa) | Output chính (ý nghĩa) |
|------|-------|-------------|------------------------|-------------------------|
| **WbsTool** | plainTools → `wbsCheckpoint` | **`wbsProposeLlm`** (+ chunk orchestrator nếu waiting_external) | Stories Gate1 / approved backlog; pack; toolData | `planning.tasks[]`, `planning.wbs` — cây việc Story→Task |
| **DependencyTool** | `dependencyGraph` | **`dependencyPropose`** one-shot edges | Tasks WBS, FR brief, evidence allow-list, `wbsVersion` | `analyses.dependency`: edges, `scheduleReady`, `executionTerminal`, status |
| **RiskTool** | `riskGraph` | Propose LLM từ triggers (cap/gap/dep…) | Upstream dep + FR brief (`howToolContext`) | `analyses.risk`: items, severity, openQuestions |
| **QualityPlanTool** | `qualityGraph` | Propose scenarios theo FR/UC | WBS leaves + SRS UC/AC/NFR | `planning.qualityPlan` — kế hoạch kiểm thử gắn coverage |
| **ScheduleTool** | plainTools | Matching + CPM **deterministic**; **sprint LLM** (`enrichScheduleWithSprintPlanning`) khi có plan | Employees, calendar, deps FS, tasks | `resource.*` (assignments, schedule, conflicts); task dates; sprint meta |
| **finalizePlan** | graph node | **Không LLM** | Container sau các sec bắt buộc | `planning.executionPlan`, `planSummary`, `planManifest` |

### 3.4 LLM `selectTools` (HOW)

Giống WHAT: chỉ bind tool **eligible**; có rewrite unmet soft-dep (`resolveHowToolOrUnmetDep`). Deadlock → `HOW_NO_ELIGIBLE_PROGRESS` (không injectGap vô hạn).

---

## 4. Exception & stop / lỗi hiện có

### 4.1 Budget (`agentBudget.js` — `STOP_REASONS`)

| Code | Ý nghĩa |
|------|---------|
| `CONTINUE` | Chưa dừng (internal) |
| `BUDGET_ITERATION` | Vượt `AGENT_MAX_ITERATIONS` (default 50) |
| `BUDGET_WALL` | Vượt `AGENT_WALL_MS` (default 20 phút) |
| `BUDGET_TOOLS` | Vượt `AGENT_MAX_TOOL_CALLS` (default 40) |
| `EVALUATE_CONTINUE` | Nhánh evaluate |
| `COMPLETE` | Emit thành công đường ready |

### 4.2 Deadlock / incompleteness / tool fail

| Code | Phase | Khi nào |
|------|-------|---------|
| `WHAT_NO_ELIGIBLE_PROGRESS` | WHAT | Catalog chưa xong; không tool eligible/running |
| `HOW_NO_ELIGIBLE_PROGRESS` | HOW | Tương tự HOW |
| `HOW_DEPENDENCY_NOT_SCHEDULE_READY` | HOW | Legacy / mapper deadlock (eligibility mới ít emit) |
| `GRAPH_RECURSION_LIMIT` | WHAT/HOW | LangGraph đụng `AGENT_CORE_RECURSION_LIMIT` |
| `INCOMPLETE_ARTIFACT` | WHAT/HOW | Completeness score → emit incomplete |
| `WHAT_INTERRUPTED` | WHAT | Graph interrupted (HITL in-run) |
| `TOOL_FAILED` / `TOOL_FAILED:*` | HOW | Tool hard-fail |
| `WHAT_TOOL_FAILED` | WHAT | Callback hard stop từ failure WHAT |

### 4.3 Feasibility & integrity

| Loại | Ví dụ | Hành vi |
|------|-------|---------|
| Soft feasibility | `FEAS_RESOURCE`, `FEAS_SCHEDULE`, `AC_COVERAGE_GAP` | Ghi nhận Gate2; không luôn hard-block |
| Hard feasibility | Coverage / architecture / risk / quality fail trong `checkFeasibility` | `pass: false` |
| **requirementIntegrityGate** | `REL_CIRCULAR`, `REL_TARGET_MISSING`, `data_integrity`… | Hard-block cấu trúc |
| **conflictAmbiguityGate** | Ambiguity FR | Mềm — không hard-block (RULE-RIG) |

WHAT emit: `checkFeasibility({ coverageOk: ready })`.  
HOW emit: `signalToG13Candidate` → PS `analyses.g13Feasibility`.

### 4.4 Derive / LLM skip reasons (WHAT section)

Ví dụ map từ failure LLM / policy: `LLM_DISABLED`, `LLM_QUOTA_EXHAUSTED`, `LLM_ERROR`, `DERIVE_EMPTY`, `SHEET_PRESENT`, `GROUNDED_FIRST`, `BRQ_SEED`, `RAW_DERIVE_NOT_APPLICABLE`.

### 4.5 Lỗi HTTP / S2S / serialize

| Nguồn | Codes ví dụ |
|-------|-------------|
| APS start | `RUN_IDENTIFIERS_REQUIRED`, `PHASE_ONLY_RUNS`, `RUN_INPUT_INVALID`, `RUN_INPUT_TOO_LARGE`, `NO_PROJECT_URL` |
| Phase throw | `AGENT_PHASE_FAILED`, `AGENT_PHASE_AGGREGATE` (+ `errors[]` lồng) — `serializeAgentPhaseError.js` |
| PS callback | `REMOTE_RESULT_SNAPSHOT_STALE`, `REMOTE_RUN_ID_MISMATCH`, `STALE_GENERATION`, `S2S_START_FAILED` |

### 4.6 Retry / force re-run (HOW)

- Mỗi tool: tối đa attempts (default **3**) → block `retry_exhausted:N`.
- `forceRerunSet`: tool ngoài set coi như done (reuse); tool trong set phải chạy lại validated success.

---

## 5. LangGraph — Node, Edge, Conditional Edge, State, Checkpointer

> Docs §1–4 mô tả nghiệp vụ I/O; mục này là **topology as-is** của Agent Core.  
> SoT code: `whatPhaseGraph.js`, `howPhaseGraph.js`, `phaseOrchestratorGraph.js`, `langGraphCheckpointer.js`, `artifactCompleteness.js` (`routeAfterCompleteness`), `toolSelectNodes.js`.

### 5.1 Parent orchestrator (`phaseOrchestratorGraph`)

Pattern B: phase WHAT/HOW là **compiled subgraph**; **parent sở hữu checkpointer** (RULE-LG-CP-01). Child compile với `asSubgraph: true` → **không** gắn checkpointer riêng.

```mermaid
flowchart LR
  START --> routePhase{routePhase}
  routePhase -->|what| whatSub[what subgraph]
  routePhase -->|how| howSub[how subgraph]
  whatSub --> projectOutput
  howSub --> projectOutput
  projectOutput --> END
```

| Thành phần | Chi tiết |
|------------|----------|
| **Nodes** | `what` = `buildWhatPhaseGraph(childHooks)`, `how` = `buildHowPhaseGraph(childHooks)`, `projectOutput` (project SharedChannels → `output`) |
| **Conditional Edge** | `START` → `routePhase(state)` → `what` \| `how` (`state.phase === 'how' ? 'how' : 'what'`) |
| **Edges** | `what`→`projectOutput`→`END`; `how`→`projectOutput`→`END` |
| **State** | `PhaseOrchestratorState`: `phase`, `threadId`, `output` + shared annotations (`spreadInputToShared`) |
| **Invoke** | `configurable.thread_id` = `runId` (durable); `recursionLimit` default **200** (`AGENT_CORE_RECURSION_LIMIT`) |
| **Recursion** | Bắt `GraphRecursionError` → `stopReason: GRAPH_RECURSION_LIMIT` |

---

### 5.2 WHAT phase graph — nodes

| Node | Vai trò |
|------|---------|
| `prepareWhat` | Build corpus từ snapshot, context; khởi tạo budget / startedAt |
| `selectTools` | ReAct: LLM (hoặc fallback eligible) ghi `messages` + tool_calls; cập nhật budget/`stopReason` |
| `WhatBGTool` … `WhatActorsTool`, `WhatUCTool`, `WhatDataTool` | Pattern B **compiled section subgraph** (`buildWhatSectionToolSubgraph`) |
| `WhatFrTool` | Subgraph FR (`frSectionHooks` / engine `fr`) |
| `plainTools` (`PLAIN_TOOLS_NODE`) | ToolNode cho plain WHAT tools (nếu có trong catalog plain) |
| `frCheckpoint` | Sau `WhatFrTool`: stamp FR revision + **auto-pin** baseline (không interrupt human FR) |
| `metaGate` | CHECK `readyForGate1` — **không LLM**; score completeness |
| `scoreCompleteness` | Chuẩn hoá `completeness` score |
| `injectGap` | Tăng `enrichLoop`, inject gap message → quay `selectTools` |
| `emitReady` / `emitIncomplete` | Feasibility + payload callback; `onCheckpoint` status `callback_pending` |

**Nested section subgraph** (mỗi What* trừ đường FR riêng): `fact` → `propose` → `accept` (`whatSecs/sectionGraph.js` / adapter Pattern B).

---

### 5.3 WHAT — edges & conditional edges

```mermaid
flowchart TD
  START --> prepareWhat --> selectTools
  selectTools -->|Send tool nodes| toolsFanout[WhatStar / WhatFrTool / plainTools]
  selectTools -->|complete or deadlock path| metaGate
  selectTools -->|deadlock incomplete| emitIncomplete
  WhatFrTool --> frCheckpoint --> selectTools
  WhatStar[WhatBG..Data except FR] --> selectTools
  plainTools --> selectTools
  metaGate --> scoreCompleteness
  scoreCompleteness -->|injectGap| injectGap --> selectTools
  scoreCompleteness -->|emitReady| emitReady --> END
  scoreCompleteness -->|emitIncomplete| emitIncomplete --> END
```

#### Conditional: `selectTools` → `routeAfterSelectToolsWhat`

| Điều kiện | Đích |
|-----------|------|
| `stopReason` deadlock WHAT **hoặc** `BUDGET_*` / `TOOL_FAILED*` | `metaGate` nếu catalog complete, else `emitIncomplete` |
| Helper `routeAfterSelectTools` = `assemble` (không còn tool_calls / budget) | `metaGate` nếu complete; else deadlock? → `emitIncomplete` : `metaGate` |
| Có tool_calls hợp lệ | **`Send[]`** song song tới node tool / `WhatFrTool` / một lần `plainTools` |
| Calls rỗng hoặc không map được tên | Giống nhánh assemble: `metaGate` \| `emitIncomplete` |

`Send` dùng `stateForToolSend` (xoá `history`/`toolResults`, optional clear `messages`) để subgraph không echo append-list vào parent reducer.

#### Fixed edges

- `START` → `prepareWhat` → `selectTools`
- `WhatFrTool` → `frCheckpoint` → `selectTools`
- Mọi section tool khác → `selectTools`
- `plainTools` → `selectTools`
- `metaGate` → `scoreCompleteness`
- `injectGap` → `selectTools`
- `emitReady` / `emitIncomplete` → `END`

#### Conditional: `scoreCompleteness` → `routeAfterCompleteness`

Map đích: `{ injectGap, emitReady, emitIncomplete }`.

| Điều kiện | Đích |
|-----------|------|
| `completeness.ready` và không hard tool stop | `emitReady` |
| Hard tool fail / `BUDGET_*` / deadlock / `enrichLoop >= maxEnrich` | `emitIncomplete` |
| Còn thiếu artifact, còn budget enrich | `injectGap` |

---

### 5.4 HOW phase graph — nodes

| Node | Vai trò |
|------|---------|
| `prepareHowContext` | Corpus + `contextPackage` (how backlog query); log ctx |
| `selectTools` | ReAct HOW — chỉ bind tool **eligible** |
| `DependencyTool` / `RiskTool` / `QualityPlanTool` | Pattern B: invoke compiled **howSecs** subgraph; bảo vệ `ADAPTER_RESULT_LOST` |
| `plainTools` | ToolNode: **`WbsTool`**, **`ScheduleTool`** (và plain khác nếu có) |
| `wbsCheckpoint` | Stamp WBS revision; optional **`interrupt` `wbs_confirm`** (HITL in-run) |
| `finalizePlan` | Deterministic ProjectPlan assemble → thường đi thẳng `emitReady` |
| `assemble` | Score completeness khi chưa finalize |
| `scoreCompleteness` / `injectGap` / `emitReady` / `emitIncomplete` | Tương tự WHAT (+ nhánh `finalizePlan`) |

---

### 5.5 HOW — edges & conditional edges

```mermaid
flowchart TD
  START --> prepareHowContext --> selectTools
  selectTools -->|Send| secTools[Dep Risk Quality]
  selectTools -->|Send| plainTools
  selectTools -->|ready| finalizePlan
  selectTools -->|assemble path| assemble
  selectTools -->|deadlock| emitIncomplete
  secTools --> selectTools
  plainTools --> wbsCheckpoint --> selectTools
  finalizePlan --> emitReady --> END
  assemble --> scoreCompleteness
  scoreCompleteness -->|finalizePlan| finalizePlan
  scoreCompleteness -->|injectGap| injectGap --> selectTools
  scoreCompleteness -->|emitReady| emitReady
  scoreCompleteness -->|emitIncomplete| emitIncomplete --> END
```

#### Conditional: `selectTools` → `routeAfterSelectToolsHow`

| Điều kiện | Đích |
|-----------|------|
| Deadlock HOW / `BUDGET_*` / `TOOL_FAILED*` | `finalizePlan` nếu `isHowReadyForFinalize`, else `emitIncomplete` |
| `routeAfterSelectTools` = `assemble` | `finalizePlan` nếu ready; else deadlock → `emitIncomplete` : **`assemble`** |
| Có tool_calls | **`Send`** sec subgraph hoặc một `plainTools` |
| Không send được | `finalizePlan` \| `emitIncomplete` \| `assemble` |

#### Fixed edges

- `START` → `prepareHowContext` → `selectTools`
- Mỗi HOW sec tool → `selectTools`
- `plainTools` → **`wbsCheckpoint`** → `selectTools` (mọi lần plain chạy đều qua checkpoint; stamp idempotent)
- `finalizePlan` → `emitReady` → `END`
- `assemble` → `scoreCompleteness`
- `injectGap` → `selectTools`
- `emitIncomplete` → `END`

#### Conditional: `scoreCompleteness` (HOW)

| Điều kiện | Đích |
|-----------|------|
| `isHowReadyForFinalize` **và** `completeness.ready` | `finalizePlan` |
| Else | `routeAfterCompleteness` → `injectGap` \| `emitReady` \| `emitIncomplete` |

---

### 5.6 State channels (Annotation)

**Reducer chung:** `field()` = `preferRight` (LastValue an toàn khi parallel Send echo cùng channel).  
**Append:** `history`, `toolResults`, `messages` (`appendList` / `appendMessages`).  
**Merge đặc biệt:** `container` → `deepMergePlanningContainers`; `toolExecutions` → `reduceToolExecutions`; WHAT thêm `srsProposal` / `engineResultsById` / `semanticStatuses` / `stopReason` merge.

#### WhatPhaseState (chính)

| Channel | Ý nghĩa |
|---------|---------|
| `runId`, `snapshotId`, `snapshot`, `pack` | Định danh run + hydrate |
| `container` | Working planning/analyses merge |
| `corpus`, `contextPackage` | Retrieval / prompt pack |
| `messages` | ReAct transcript + tool_calls |
| `toolResults`, `toolExecutions` | Kết quả tool (legacy + contract) |
| `srsProposal`, `proposalFragment`, `frUnderstanding` | Output WHAT / FR |
| `conflictAmbiguityGate`, `requirementIntegrityGate` | Gate phân tích FR |
| `feasibility`, `feasibilitySignal`, `completeness`, `gapReport` | Đánh giá emit |
| `budget`, `agentIteration`, `startedAt`, `stopReason` | Vòng đời / dừng |
| `hitl`, `humanResume`, `paused` | In-run HITL (WHAT ít dùng interrupt FR) |
| `frOpts`, `env`, `enrichLoop`, `currentToolName`, `whatTiming` | Option / telemetry |

#### HowPhaseState (chính)

Giống WHAT về run/container/messages/tools/budget, **cộng**:

| Channel | Ý nghĩa |
|---------|---------|
| `toolData` | Employees / calendar catalogs |
| `planManifest` | Manifest sau finalize |
| `forceRerunSet`, `rerunTools`, `generationId` | Selective re-run HOW |
| (không có) `srsProposal` trên root | HOW đọc Gate1 từ container/pack |

`onCheckpoint` (telemetry Mongo khi bật): **không** thay LangGraph checkpointer — chỉ projection (`persistNode`).

---

### 5.7 Checkpointer & resume

| Mục | As-is |
|-----|--------|
| Factory | `getLangGraphCheckpointer()` — `orchestration/langGraphCheckpointer.js` |
| Ưu tiên | **RedisSaver** nếu Redis có **RedisJSON** (`JSON.SET`); URL: `LG_REDIS_URL` / `AGENT_CORE_LG_REDIS_URL` / `REDIS_URL` |
| Fallback | **MemorySaver** nếu thiếu RedisJSON, lỗi kết nối, hoặc `AGENT_CORE_LG_MEMORY=1` |
| TTL Redis | 7 ngày (`defaultTTL` phút × 60); `refreshOnRead: true` |
| Ai compile với CP | **Parent** `phaseOrchestratorGraph`; phase graph standalone cũng nhận hooks.checkpointer trừ khi `asSubgraph` |
| Thread id | `configurable.thread_id` = **`runId`** (durable) |
| Resume SoT | **LangGraph checkpointer** — checkpoint Mongo/`onCheckpoint` chỉ telemetry (`AGENT_CHECKPOINT_TELEMETRY`) |
| In-run HITL | `assertDurableCheckpointerForInRunHitl`: production interrupt cần Redis durable; `wbs_confirm` có soft-skip nếu interrupt flag off |
| Interrupt HOW | `wbsCheckpoint` → `awaitInRunHitl({ kind: 'wbs_confirm' })` → `interrupt()`; resume qua `humanResume` / Pack API |
| WBS chunk | Thread riêng `wbs-chunk:{runId}:{snapshotId}` — cùng factory checkpointer |

---

### 5.8 `Send` — fan-out / fan-in trong một lần run

Đây là cơ chế **map-reduce trong phase graph**: `selectTools` **fan-out** nhiều worker tool song song; mỗi worker **fan-in** lại vòng ReAct tại `selectTools` (WHAT) hoặc qua `wbsCheckpoint` → `selectTools` (HOW plain).

Không nhầm với soft DAG (`whatToolDag` / `howToolDag`): DAG chỉ quyết định **eligible**; **Send** quyết định **ai chạy song song trong bước này**.

#### Vì sao dùng `Send` (không `toolsCondition` stock)

- Pattern B cần đích **đặt tên** (`WhatBGTool`, `DependencyTool`, …) = compiled subgraph.
- Stock `toolsCondition` → một `ToolNode` chung **không** fan-out được sang nhiều subgraph tên khác nhau.
- SoT: custom `selectTools` + `addConditionalEdges(..., routeAfterSelectTools*)` trả về **`Send[]`** hoặc tên node scalar (`metaGate` / `finalizePlan` / …).  
  ADR: `orchestration/ADR-toolnode-hybrid-a.md`.

#### Fan-out (map) — từ `selectTools`

Trong một **super-step** LangGraph, router đọc `AIMessage.tool_calls` và dựng mảng:

```text
new Send(<nodeName>, stateForToolSend(state, { clearMessages }))
```

| Phase | Đích Send | Payload |
|-------|-----------|---------|
| WHAT | Mỗi section / `WhatFrTool` có trong calls | `stateForToolSend(..., { clearMessages: true })` |
| WHAT | Nhiều plain → **một** `Send(plainTools)` (cờ `plainQueued`) | `clearMessages: false` (ToolNode cần tool_calls trên messages) |
| HOW | Mỗi sec Pattern B (`DependencyTool` / `RiskTool` / `QualityPlanTool`) | `clearMessages: true` |
| HOW | Plain (`WbsTool` / `ScheduleTool`) → **một** `Send(plainTools)` | `clearMessages: false` |

**Quy tắc Hybrid A**

- Một **tool name** chỉ đi **một** đường: Pattern B **XOR** plain — không double-run cùng tool.
- Một turn có thể `Send` **song song** nhiều tool **khác nhau** (vd. `WhatBGTool` + `WhatBRTool`, hoặc `DependencyTool` + không cùng lúc plain nếu không có call).
- Nhiều plain calls trong cùng turn → gộp **một** lần vào `plainTools` (ToolNode xử lý batch `tool_calls`).

```mermaid
flowchart TD
  selectTools[selectTools]
  selectTools -->|"Send WhatBG"| bg[WhatBGTool]
  selectTools -->|"Send WhatBR"| br[WhatBRTool]
  selectTools -->|"Send WhatFr"| fr[WhatFrTool]
  selectTools -->|"Send plainTools once"| plain[plainTools]
  bg --> selectTools
  br --> selectTools
  fr --> frCheckpoint --> selectTools
  plain --> selectTools
```

HOW tương tự; nhánh plain: `plainTools` → **`wbsCheckpoint`** → `selectTools` (fan-in sau stamp/HITL).

#### Fan-in (reduce) — về lại vòng run

| Sau worker | Edge cố định | Ý nghĩa fan-in |
|------------|--------------|----------------|
| WHAT section tools | `→ selectTools` | Merge state → planner chọn tiếp / metaGate |
| WHAT `WhatFrTool` | `→ frCheckpoint → selectTools` | Fan-in qua checkpoint FR rồi mới select |
| WHAT `plainTools` | `→ selectTools` | |
| HOW sec tools | `→ selectTools` | |
| HOW `plainTools` | `→ wbsCheckpoint → selectTools` | Fan-in có cổng WBS confirm |

LangGraph chờ **mọi** `Send` của bước đó xong rồi mới tiếp tục — đây là **đồng bộ fan-in** theo super-step. Các cạnh về `selectTools` là điểm **join** nghiệp vụ của vòng ReAct.

#### Merge state khi fan-in (tránh `LastValue` / mất kết quả)

| Vấn đề | Cơ chế |
|--------|--------|
| Nhiều worker ghi cùng channel LastValue | `preferRight` / `lastWriteField` trên hầu hết scalar channels (`sharedPhaseChannels.js`) |
| Parallel patch SRS / container | `mergeSrsProposalPatches`, `deepMergePlanningContainers` |
| Parallel `toolExecutions` | `reduceToolExecutions` — **bắt buộc** trên parent (thiếu → `ADAPTER_RESULT_LOST`, loop re-pick) |
| Echo `history` / `toolResults` / `messages` từ subgraph | `stateForToolSend` **xoá** các list append trước khi Send; subgraph ghi mới; parent `appendList`/`appendMessages` gộp |

`whatTiming.sumWorkerMs` có thể **> wall clock** khi worker chạy song song — chứng fan-out thật.

#### Vòng đời một run (nhìn Send)

```text
prepare → selectTools
    │
    ├─ (optional) fan-out Send[toolA, toolB, …]     ← map
    │       │
    │       └─ workers chạy song song
    │               │
    │               └─ edges về selectTools / wbsCheckpoint  ← reduce / fan-in
    │
    ├─ lặp selectTools cho đến đủ catalog / budget / deadlock
    │
    └─ metaGate|finalizePlan → score → emit* → END
         (không Send; scalar route)
```

**Không fan-out:** nhánh `emitIncomplete` / `emitReady` / `metaGate` / `finalizePlan` / `assemble` — router trả **string** tên node, không phải `Send[]`.

#### WBS chunk (fan-in phụ, ngoài ReAct select)

Orchestrator chunk WBS có nhãn / lý do kiểu `wbs_chunk_fan_in` khi ghép kết quả wave chunk về parent WBS (`toolSelectNodes` / `wbsChunk/*`). Thread checkpointer: `wbs-chunk:{runId}:{snapshotId}` — **tách** khỏi thread phase `runId`, nhưng cùng ý tưởng map workers → join kết quả.

---

### 5.9 Helper routing dùng chung

| Helper | File | Trả về |
|--------|------|--------|
| `routeAfterSelectTools` | `toolSelectNodes.js` | `'tools'` \| `'assemble'` (có tool_calls? budget/hard fail?) — WHAT/HOW bọc thêm logic **Send[]** |
| `routeAfterCompleteness` | `artifactCompleteness.js` | `'injectGap'` \| `'emitReady'` \| `'emitIncomplete'` |
| `stateForToolSend` | `toolSelectNodes.js` | State sparse cho **mỗi** `Send` (tránh echo append channels khi fan-out) |

---

## 6. File SoT (đọc khi đổi contract)

| Chủ đề | Path |
|--------|------|
| WHAT graph | `services/ai-project-planning-service/src/orchestration/whatPhaseGraph.js` |
| HOW graph | `.../howPhaseGraph.js` |
| Parent orchestrator | `.../phaseOrchestratorGraph.js` |
| Checkpointer | `.../langGraphCheckpointer.js`, `hitlCheckpointerPolicy.js`, `hitlInterrupt.js` |
| Shared channels | `.../sharedPhaseChannels.js` |
| WHAT/HOW DAG | `.../whatToolDag.js`, `howToolDag.js` |
| Eligibility | `.../computeEligibleWhatTools.js`, `computeEligibleHowTools.js` |
| Completeness / route | `.../artifactCompleteness.js` |
| Section registry | `.../semantic/sectionDeriveRegistry.js` |
| Raw derive | `.../semantic/runRawSectionDerive.js` |
| FR pipeline | `.../semantic/frSectionHooks.js`, `runFrSemanticTask.js` |
| HOW sec graphs | `.../howSecs/**` |
| WBS LLM | `.../engines/wbsProposeLlm.js`, `tools/wbs.js` |
| Schedule / sprint | `.../tools/schedule.js`, `engines/enrichScheduleWithSprintPlanning.js` |
| Budget / errors | `.../agentBudget.js`, `run/serializeAgentPhaseError.js` |
| Integrity | `.../validation/requirementIntegrityGate.js` |
| S2S start + apply | `services/project-service/src/services/aiAnalysis.service.js`, `clients/aiProjectPlanning.client.js` |
| APS controller | `services/ai-project-planning-service/src/controllers/internalPlanning.controller.js` |

---

## 7. Ghi chú vận hành nhanh

1. **Snapshot ingest ≠ LLM input** — chỉ slice/policy whitelist vào prompt.  
2. **`frUnderstanding`** thường **không** persist trên Pack analyses sau merge.  
3. Env quan trọng: `AGENT_*` budget, `AGENT_CORE_RECURSION_LIMIT`, `LG_REDIS_URL` / `AGENT_CORE_LG_MEMORY`, `PHASE1_*_DERIVE_*`, `PHASE1_*_GROUNDED_FIRST`, `HOW_SEC_TOOL_LLM*`, `AGENT_CORE_HITL_INTERRUPT`, `OLLAMA_*` / OpenAI-compatible.  
4. Đổi tool catalog / deps / topology graph → cập nhật **cùng lúc** doc này (§2–5) + `artifactCompleteness` required sets.  
5. Đổi node/edge → sửa §5 trước khi merge.

---

*Tạo từ as-is code Atrium; không mô tả vendor JEV (deferred) hay pipeline AI chat đã gỡ.*
