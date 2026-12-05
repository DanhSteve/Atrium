# JEV — Control layer (AI Project)

SoT mô tả **JEV 1 / 2 / 3** cho Atrium AI Project (Two-Phase HITL).  
**Trạng thái:** thiết kế docs — **chưa** implement runtime. Wave code **sau** [3 track C→A→B](pre-agent-core-3tracks.md) + Agent Core (LangGraph F2) + Step 5 Qdrant score thật (RULE-14).

**Liên kết:** [Build Spec G1–G20](../../.cursor/plans/ai-project-build-spec-groups.plan.md) · [main-flow 3-layer](main-flow-3layer.md) · [3 tracks](pre-agent-core-3tracks.md) · [ARCHITECTURE.md](../ARCHITECTURE.md) · [ai-project-primer](../../.cursor/skills/ai-project-primer/SKILL.md)

---

## 1. Mục tiêu

JEV là **lớp control** (chấm điểm / định tuyến / giám sát) trên cùng pipeline đã có:

- LangGraph / G8 điều phối
- G17 LLM suy luận
- G7 RAG kiến thức
- G18 Tools tính toán deterministic
- Human Gate 1 / Gate 2

JEV **không** thay Snapshot, Tools, RAG, Feasibility metrics, hay Project CRUD.

**Provider-agnostic:** SoT chỉ khóa *vai trò* và *primitive* (Choice / Score / Noul + confidence). Không pin vendor làm requirement runtime.

---

## 2. JEV 1 / 2 / 3

| JEV | Tên | Vai trò | Điểm gắn |
|-----|-----|---------|----------|
| **JEV 1** | Input Validator & Context Enricher | Confidence + RAG relevance trước Gate 1 | Sau G7 assemble Context Package; trước Gate 1 HITL |
| **JEV 2** | Model Router & Risk Gater | Risk/complexity → chọn Small vs Reasoning LLM | Trong G17, trước mỗi LLM call |
| **JEV 3** | Agent Supervisor & Validator | Yield / enough-info + confidence; kích Loop 2 (re-tool / re-plan / retrieve) | G8 evaluate loop; optional tool-guard *trước* G18 |

```mermaid
flowchart TB
  subgraph stable [KhongThayBoiJEV]
    Snap[Snapshot_bind]
    Tools[G18_Tools]
    RAG[G7_RAG]
    LLM[G17_LLM_calls]
  end
  subgraph jev [JEV_control_provider_agnostic]
    J1[JEV1_RAG_confidence]
    J2[JEV2_model_risk_route]
    J3[JEV3_supervisor]
  end
  RAG --> J1
  J1 -->|Gate1_HITL| Gate1[Gate1]
  J2 --> LLM
  Tools --> J3
  J3 --> Eval[G8_Evaluate_actions]
  Eval -.->|khong_thay| G13[G13_Feasibility]
```

---

## 3. Map sang G1–G20

| JEV | Map Atrium | Ghi chú |
|-----|--------------|---------|
| JEV 1 | G3 DQ + **G7** Context Package | Cần relevance score thật (Qdrant / keyword `stub: false`) |
| JEV 2 | **G17** `selectModel` / model policy | Mở rộng từ một model env sang route theo risk |
| JEV 3 | **G8** `evaluateLocal` / evaluate policy | Tư vấn CONTINUE \| RETRIEVE \| NEED_TOOL — **không** thay **G13** feasibility |
| (optional) | Trước **G18** | Tool-guard: allow / confirm / review / deny — vẫn execute chỉ qua registry |

**G13 Feasibility:** metric kế hoạch từ tool evidence (deterministic). JEV không được dùng để “pass plan”.

---

## 4. RULE-12

> **RULE-12:** JEV = control layer trên evidence / Context Package đã bind `snapshotId`; không execute tool; không đọc CURRENT; không thay G13 feasibility metrics; không auto-approve Gate 1 / Gate 2.

Giữ thêm: **RULE-FIX-03** — không implement JEV trong Step 5 RAG hay remediation waves A–H (sau Agent Core).

---

## 5. Primitives (agnostic)

| Primitive | Câu hỏi | Kết quả điển hình |
|-----------|---------|-------------------|
| **Choice** | Chọn option nào? | option + probabilities + confidence |
| **Score** | Mức trên thang có thứ tự? | score + probs (+ confidence) |
| **Noul** | Điều kiện có đúng không? | P(yes) ∈ [0, 1] |

Code APS (khi có wave) áp **threshold + authz + fallback deterministic**. JEV không tự side-effect.

---

## 6. Confidence ladder

| Mức | Hành động gợi ý |
|-----|-----------------|
| Cao | Auto trong policy (CONTINUE / small model / allow tool đã G18-ok) |
| Trung | Chạy + flag / sample review |
| Thấp | RETRIEVE / model mạnh hơn / HITL |
| Provider fail / timeout | Deterministic fallback hiện có — **không** mặc định high-confidence |

---

## 7. Sequencing (an toàn)

1. **Track C → A → B** (docs+contract) — [pre-agent-core-3tracks.md](pre-agent-core-3tracks.md) (RULE-14)  
2. Step 5 Qdrant / G7 score thật (`stub: false`) — nền JEV 1  
3. G17 production + G8 evaluate-driven JS (Track B) ổn  
4. **Agent Core F2** (LangGraph) ổn định  
5. Wave JEV riêng: **JEV 1 → JEV 2 → JEV 3** (cùng single-SNAP; không dual CURRENT)

Khi implement: client S2S trong `services/ai-project-planning-service/src/clients/` (không đặt business HTTP trong `shared/`). Không thêm REST public cho JEV.

---

## 8. Non-goals

- Không thay SoT Mongo / bind `snapshotId` / RULE-09  
- Không dual CURRENT để “boost confidence”  
- Không LLM in-process trong `project-service` (RULE-11)  
- Không pin vendor / API key trong repo  
- Không coi docs này là AC bắt buộc code ngay

---

## 9. Reference (không pin)

Pattern System One / decision API (ví dụ TypeSafe Jev, OpenRouter Decisions) — presets tương đương `model-route`, `route`, `tool-guard`, `completion` — chỉ để đọc khi thiết kế wave implement.

**Không** phải dependency bắt buộc của Atrium. SoT runtime sẽ chọn provider trong Build Contract wave JEV sau.

Observability (wave sau): log `runId`, `snapshotId`, primitive + confidence — không PII / secret.
