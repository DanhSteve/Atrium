# AI Project — Luồng chính 3 layer

SoT **đọc quy trình vận hành** theo Layer A / B / C.  
**Không** thay quy trình sản phẩm Two-Phase HITL; **không** thay đơn vị build G1–G20.

**Liên kết:** [Build Spec](../../.cursor/plans/ai-project-build-spec-groups.plan.md) · [3 tracks pre-Agent Core](pre-agent-core-3tracks.md) · [JEV](jev-control-layer.md) · [ARCHITECTURE](../ARCHITECTURE.md) · [primer](../../.cursor/skills/ai-project-primer/SKILL.md)

---

## 1. Backbone (giống nhau trước/sau vá lỗ)

```text
INPUT → G2 → G3 → SNAP → Phase1 WHAT → Gate1 → SRS Canonical
  → Phase2 HOW → G13 → Gate2 → G20 → Project Ready
```

Vá 8 lỗ = siết ràng buộc và vài nút giữa — **không** tạo pipeline mới.

---

## 2. Layer A — Workflow Orchestration

Luồng chính tuyến tính. **Không** vẽ vòng Agent bên trong sơ đồ này.

```mermaid
flowchart TD
  Input[INPUT]
  G2[G2_Input_Import]
  G3[G3_Normalize_DQ]
  Snap[G19_Snapshot_immutable]

  Input --> G2 --> G3 --> Snap

  G1[G1_Catalog_Projection]
  G7[G7_Context_Projection]
  G4[G4_Understanding]

  Snap --> G1
  Snap --> G7
  Snap --> G4

  Bind[Evidence_Provenance_Binding]
  Val[Validation_Conflict_Ambiguity]

  G1 --> Bind
  G7 --> Bind
  G4 --> Bind
  Bind --> Val

  Gate1[Gate1_Human_SRS_Review]
  Val --> Gate1

  Fb1[G16_Requirement_Feedback]
  Srs[G6_SRS_Canonical_Version_Freeze]
  Ctx[Planning_Context_Projection]

  Gate1 -->|Reject_or_Edit| Fb1
  Fb1 --> G4
  Gate1 -->|Approve| Srs
  Srs --> Ctx

  AgentBox[Phase2_Agent_Execution_see_LayerB]
  G13[G13_Feasibility_Whole_Plan]
  Ctx --> AgentBox --> G13

  Gate2[Gate2_Human_Plan_Review]
  Fb2[G16_Planning_Feedback]
  G20[G20_Project_Init]
  InitVal[Initialization_Validation]
  Ready[Project_Ready]

  G13 -->|Pass| Gate2
  G13 -->|Fail| AgentBox
  G13 -->|Override_audited| Gate2

  Gate2 -->|Reject_or_Edit| Fb2
  Fb2 --> AgentBox
  Gate2 -->|Approve| G20
  G20 --> InitVal --> Ready
```

**Quy tắc Layer A**

- Snapshot = **boundary** — G1/G7/G4 chỉ projection sau SNAP (lỗ #1).
- Evidence binding + Conflict/Ambiguity **trước** Gate1 (lỗ #3, #4).
- G13 = validator **toàn plan** sau khi Agent trả về — không nhập với G8 Evaluate (lỗ #6).
- Override/`force` chỉ qua audit (Layer C), không bypass im lặng (lỗ #7).
- **G7 RAG (shared WHAT+HOW):** sau SNAP — prepare CP nền; per-generate = **required bind** (CR/chunk) + retrieve supplement (2-step). Wave 2: Agentic `retrieve_more` giới hạn (progress theo span/gap, không theo số lần gọi). `retrievalStatus` ⊥ `evidenceStatus`.

---

## 3. Layer B — Agent Execution (bên trong HOW)

Chi tiết vòng lặp Phase 2. G13 **không** nằm trong vòng này.

```mermaid
flowchart TD
  StartState[Load_AgentState_Goal_Constraints_Evidence]
  Context[Assemble_Context_from_Snapshot]
  LLM[G17_LLM_Reason_Select]
  Tool[G18_Execute_Tool]
  Ev[Attach_Evidence]
  LocalVal[G8_Evaluate_Local]
  Update[Update_State_Checkpoint_G15]
  Decide[Decide_Next_Action]

  StartState --> Context --> LLM --> Tool --> Ev --> LocalVal --> Update --> Decide

  Decide -->|RETRIEVE| Context
  Decide -->|NEED_TOOL| LLM
  Decide -->|CONTINUE_or_BudgetStop| ExitToG13[Return_to_LayerA_G13]
```

**Quy tắc Layer B**

- G8 Evaluate = đủ thông tin / bước tiếp (lỗ #5: state + budget + stop).
- Early feasibility chỉ là **signal trong state** — không thay G13 (lỗ #6).
- Wave F JS evaluate ∈ prep; **LangGraph F2 = Agent Core** — sau [3 tracks](pre-agent-core-3tracks.md).

---

## 4. Layer C — Governance (xuyên suốt)

Không thành bước tuần tự trên Layer A. Áp dụng mọi mũi tên A/B:

| Concern | Ý nghĩa |
|---------|---------|
| Version / freeze | SRS Canonical, snapshot, skill/tool versions |
| Provenance / evidence | Mọi claim có `evidence[]` (RULE-10); confidence ≠ correctness (lỗ #2) |
| RBAC / policy | Gateway + membership; không tin `x-user-id` thiếu internal token |
| Budget / timeout / stop | Iteration cap, LLM/tool timeout |
| Idempotency / retry / recovery | G15 checkpoint, G19 run, G20 init (lỗ #8) |
| Audit / override | `force` có lý do + role + log |
| Observability | `runId`, `snapshotId`, iteration, toolName |
| Human decision | Chỉ Gate1 / Gate2 |

---

## 5. Tám lỗ — delta trên cùng backbone

| # | Lỗ | Sau vá (delta) | Layer |
|---|-----|----------------|-------|
| 1 | G1 trước Snapshot | SNAP boundary rồi mới projection | A |
| 2 | Confidence = correctness | Evidence + Validation tách; confidence chỉ route | C (+ JEV sau) |
| 3 | Artifact thiếu provenance | Evidence/Provenance binding | A + C |
| 4 | Thiếu conflict/ambiguity | Gate trước Gate1 | A |
| 5 | Agent thiếu state/stop | AgentState + budget + stop | B |
| 6 | Feasibility chỉ cuối / lẫn Evaluate | G13 SoT sau loop; early = signal | A + B |
| 7 | `force` bypass | Override + audit | C |
| 8 | Version/recovery/idempotency | Version + retry + recovery + idempotency | C |

**Sau vá vẫn cùng quy trình sản phẩm** — xem [pre-agent-core-3tracks.md](pre-agent-core-3tracks.md) để thứ tự vá C→A→B trước Agent Core.

---

## 6. Map nhanh G1–G20

| Layer | Nhóm chính |
|-------|------------|
| A | G2, G3, G19 SNAP, G5/G6 Gate1+SRS, G14 Gate2, G20, G16 feedback |
| B | G8, G17, G18, G9–G12, G15 |
| C | Evidence cross-cut, RULE-09/10/11/12, force+audit, idempotency |
| A+C | G13 Feasibility (validator; không phải Agent) |
| Deferred | JEV 1/2/3 — sau 3 track + Agent Core |

---

## 7. Non-goals

- Không thay G1–G20 bằng “chỉ 3 layer”
- Không dual CURRENT
- Không coi docs này là AC bắt buộc code Agent Core ngay
