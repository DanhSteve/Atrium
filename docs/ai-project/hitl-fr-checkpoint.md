# HITL — FR checkpoint (WHAT, always-on)

SoT: **chốt draft FR trước UC/Data**. Không thay Gate 1; Gate 1 = duyệt SRS baseline (BA→PO).

Liên kết: [hitl-wbs-checkpoint.md](./hitl-wbs-checkpoint.md) · [hybrid-hitl-langgraph.md](./hybrid-hitl-langgraph.md).

---

## Khác WBS (HOW)

| | FR (WHAT) | WBS (HOW) |
|--|-----------|-----------|
| Product flag | **Không** — luồng chính luôn bật | `AGENT_CORE_HITL_WBS_CHECKPOINT` (default off) |
| Pin field | `aiAnalysis.requirements.frBaselineRevisionId` | `aiAnalysis.planning.wbsBaselineRevisionId` |
| Kind resume | `fr_confirm` | `wbs_confirm` |
| Dependents blocked | `WhatUCTool`, `WhatDataTool` | Tool HOW sau Wbs (khi flag on) |
| Governance sau phase | Gate 1 | Gate 2 |

`AGENT_CORE_HITL_INTERRUPT` chỉ quyết định **interrupt bền vs soft-wait** — **không** tắt yêu cầu pin FR trước UC/Data.

---

## RULE

- **RULE-FR-01:** Sau FR revision sẵn sàng → checkpoint trước UC/Data (luôn).
- **RULE-FR-02:** Confirm pin `frBaselineRevisionId`; mutate FR = revision / change event mới.
- **RULE-FR-03:** Checkpoint ≠ Gate 1 approve / SRS Canonical.
- **RULE-FR-04:** Peer không phụ thuộc FR (BG/BR/NFR/…) không bị block.
- **RULE-FR-05:** Không có `AGENT_CORE_HITL_FR_CHECKPOINT`.

---

## CTA UI

| CTA | Nghĩa |
|-----|--------|
| Lưu chỉnh sửa | Change event trên Pack (`requirements.changeEvents`) |
| Xác nhận FR để chạy tiếp | Pin baseline; resume UC/Data |
| (Gate 1) | Tab Duyệt — không nằm trên FrCheckpointBar |

---

## Module

| Bản ghi | Module |
|---------|--------|
| Stamp / needs / pin / apply resume | `planningRevision/frCheckpoint.js` |
| Pack pin | `project-service/.../frBaselinePin.js` |
| Graph node | `whatPhaseGraph` → `frCheckpoint` |
| Eligible | `computeEligibleWhatTools.js` |
| FE | `FrCheckpointBar.jsx` + `frCheckpointState.js` |
