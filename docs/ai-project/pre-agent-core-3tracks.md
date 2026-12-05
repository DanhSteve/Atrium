# AI Project — 3 track vá lỗ trước Agent Core

SoT **thứ tự vá** 8 lỗ theo Layer C → A → B, **trước** khi build Agent Core (LangGraph F2) và **trước** JEV runtime.

Cùng quy trình sản phẩm: xem [main-flow-3layer.md](main-flow-3layer.md).  
G1–G20 vẫn là đơn vị build: [Build Spec](../../.cursor/plans/ai-project-build-spec-groups.plan.md).

**RULE-14:** Không bắt đầu Agent Core (F2) / JEV runtime trước khi Track C + A + B đạt DoD docs + contract gate.

---

## 1. Boundary: Agent Core là gì?

| Thuộc | Không thuộc Agent Core |
|-------|-------------------------|
| **LangGraph F2** (graph + saver) | Wave F **pure-JS** evaluate (Track B prep) |
| | Step 5 Qdrant / G7 |
| | Wave E G17 production |
| | Wave H G20 idempotent |

**JEV 1/2/3 runtime:** sau Agent Core ổn + Step 5 score thật — [jev-control-layer.md](jev-control-layer.md).

---

## 2. Thứ tự bắt buộc

```text
Track C (Governance)
  → Track A (Workflow)
  → Track B (Agent prep, JS)
  → [contract gate: 3 tracks closed]
  → Agent Core F2 (LangGraph)
  → JEV runtime (optional wave)
```

```mermaid
flowchart LR
  TC[TrackC_Governance]
  TA[TrackA_Workflow]
  TB[TrackB_AgentPrep]
  Gate[Contract_Gate]
  F2[AgentCore_F2]
  Jev[JEV_runtime]
  TC --> TA --> TB --> Gate --> F2 --> Jev
```

---

## 3. Track C — Governance

**Lỗ:** #2 Confidence ≠ correctness · #3 Provenance · #7 force+audit · #8 version/idempotency

### DoD docs / contract (trước implement) → **runtime Track C (2026-09)**

- [x] Spec §3.8 Evidence: confidence không đủ để pass validator — `checkFeasibility` ignores confidence; `assertToolOutputHasEvidence`
- [x] Provenance binding bắt buộc trên tool claim (RULE-10) — enforce trong `runHowToolLoop` / `runToolsSequence` (`EVIDENCE_ENFORCE`, default on)
- [x] `force` / override: Gate2 G13 fail → `forceApprove` + `overrideReason` + `gate2Override` audit — `assertGate2FeasibilityOrOverride`
- [x] Version freeze SRS (as-is G6); run idempotency (callback); G20 `idempotencyKey` replay (Wave H) — giữ; promote persist override audit

**Env:** `EVIDENCE_ENFORCE=1` (default) · `GATE2_FEASIBILITY_ENFORCE=1` (default) · `GATE2_FEASIBILITY_REQUIRE=0` (legacy missing G13 allow)

### Map implement sau (tham chiếu)

| Hạng mục | Wave / chỗ |
|----------|------------|
| Evidence contract | Build Spec §3.8 |
| G20 idempotent + Spec §3.6 | Remediation **Wave H** |
| force+audit AC | G13 / G14 / G20 AC trong Spec |

---

## 4. Track A — Workflow

**Lỗ:** #1 SNAP boundary · #4 Conflict/Ambiguity gate

### DoD docs / contract → **runtime Track A (2026-09)**

- [x] Mọi projection G1/G7/G4 **sau** G19 Snapshot immutable — `assertSnapshotBoundary` trong `runAgentPhase` (+ G7 non-stub)
- [x] Conflict + Ambiguity validation **trước** Gate1 — `evaluateConflictAmbiguityGate` + `assertGate1ConflictAmbiguityOrOverride`
- [x] Layer A mermaid không nhét Agent cycle (RULE-13) — giữ docs `main-flow-3layer.md`
- [x] G13 chỉ sau Phase2 agent return — không đổi (Track C Gate2)

**Env:** `GATE1_CONFLICT_AMBIGUITY_ENFORCE=1` (default)

### Map implement sau

| Hạng mục | Wave / chỗ |
|----------|------------|
| SNAP bind | RULE-09; G19; attachG1 trên snapshot |
| Ambiguity / conflict | G4 + gate mới (contract Phase1) |
| Step 5 Qdrant | Remediation **Wave D** (không chặn Track A docs; score cần cho JEV1 sau) |

---

## 5. Track B — Agent prep (chưa LangGraph)

**Lỗ:** #5 State/budget/stop · #6 Feasibility feedback signal

### DoD docs / contract → **runtime Track B (2026-09)**

- [x] AgentState: goal, constraints, evidence, toolResults, iteration — `buildInitialAgentFields` + `normalizeAgentState`
- [x] Budget + timeout + stop condition — `resolveAgentBudget` / `evaluateStopCondition` trong HOW tool loop (`AGENT_BUDGET_ENFORCE`, `AGENT_MAX_*`, `AGENT_WALL_MS`)
- [x] G8 Evaluate ≠ G13; early feasibility = signal vào state only — `buildFeasibilitySignal` (`notG13`) + Gate2 vẫn SoT G13
- [x] Wave F = **JS** evaluate RETRIEVE/NEED_TOOL — `decideEvaluateAction` (không LangGraph F2)

**Env:** `AGENT_BUDGET_ENFORCE=1` (default) · `AGENT_MAX_ITERATIONS=50` · `AGENT_WALL_MS=300000` · `AGENT_MAX_TOOL_CALLS=40`

### Map implement sau

| Hạng mục | Wave / chỗ |
|----------|------------|
| G17 production | Remediation **Wave E** |
| Evaluate-driven JS | Remediation **Wave F** ✅ Track B |
| Checkpoint | G15 |
| **F2 LangGraph HOW** | ✅ runtime (flag `AGENT_CORE_F2`) |

---

## 5b. Agent Core F2 — LangGraph HOW (sau Track C→A→B)

**DoD runtime (2026-09):**

- [x] HOW `StateGraph` — `howPhaseGraph.js` / `runHowPhaseLangGraph.js`
- [x] Facade `runAgentPhase` dispatch — `AGENT_CORE_F2=0` JS SoT; `=1` LangGraph
- [x] MemorySaver + dual-write G15 qua `onCheckpoint`
- [x] `feasibilitySignal.notG13` + Gate2 vẫn đọc `phase_how.feasibility`
- [x] Không `interrupt()` Gate1/2 mặc định; WHAT + HOW LangGraph khi `AGENT_CORE_F2=1`
- [x] G15 LangGraph RedisSaver (`getLangGraphCheckpointer`) + dual-write G15; fallback MemorySaver
- [x] Optional `AGENT_CORE_HITL_INTERRUPT=1` → `awaitHuman` interrupt node
- [x] JEV advisory (`JEV_CONTROL=1`) — JEV1/2/3; không thay G13

**Env:** `AGENT_CORE_F2=1` · `G7_RAG_MODE=hybrid` · `AGENT_CORE_HITL_INTERRUPT=0` · `JEV_CONTROL=0`

---

## 6. Checklist chặn F2 / JEV

Trước khi mở plan/wave **Agent Core F2** hoặc **JEV runtime**:

- [x] Track C DoD docs + contract gate signed
- [x] Track A DoD docs + contract gate signed
- [x] Track B DoD docs + contract gate signed
- [x] Agent Core F2 HOW (flag) — available; default off
- [x] Step 5 Qdrant đạt nếu JEV1 cần score thật (`stub: false`) — `G7_RAG_MODE=hybrid` + Compose `qdrant`; soft-degrade keyword nếu Qdrant down
- [x] Phase 1 COMPLETE closeout — `markPhaseWhatGate1Approved` (no jobs); FE HITL+force conflict; G3 `ingestionRunId` + G6 `approvedSrsVersion`
- [ ] Remediation A–H không bị plan này xóa — chỉ thêm gate F2
- [x] JEV runtime (advisory) — `jevControl.js`; bật `JEV_CONTROL=1`; không pin vendor

---

## 7. Map 8 lỗ → track

| Lỗ | Track |
|----|-------|
| 1 SNAP boundary | A |
| 2 Confidence ≠ correctness | C |
| 3 Provenance | C (+ binding trên A) |
| 4 Conflict/Ambiguity | A |
| 5 State/budget/stop | B |
| 6 Feasibility signal / G13 SoT | B + A |
| 7 force+audit | C |
| 8 Version/idempotency | C |

---

## 8. Non-goals

- Plan docs này **không** implement APS/project code
- Không pin vendor JEV
- Không dual CURRENT
- Không bắt đầu F2 “cho chắc” khi Track B chưa đóng
