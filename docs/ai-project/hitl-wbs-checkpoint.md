# HITL — WBS checkpoint + revision/audit (HOW)

SoT quy trình: **duyệt WBS trước downstream** + **revision bất biến**. Không thay Gate1; Gate2 = phê duyệt baseline **quy trình nội bộ** (PM→[Tech]→PO).

Liên kết: [hybrid-hitl-langgraph.md](./hybrid-hitl-langgraph.md) · [main-flow-3layer.md](./main-flow-3layer.md) · plan `hitl_wbs_staged`.

---

## 0. As-is blast radius (repo, 2026-10)

| Area | Keep / Extend / Do-not-break | Notes |
|------|------------------------------|--------|
| Gate2 collab (`gate2ChangeProposals`, track_submit, pm_confirm, po_approve) | Keep lane + SoD; Extend approve gắn planManifest revisions | Không đụng permission map |
| `resume_in_run` / `hitlInterrupt` clarify\|edit_draft | Keep; Extend kind `wbs_confirm` | Checkpoint ≠ Gate stamp |
| Gate1 `ArtifactRevision` | Keep template; HOW dùng module `planningRevision` (additive) | Không đổi Gate1 concurrency |
| HOW DAG + `WbsTool` plain tool (`autoConfirm` metadata unused) | Keep write path; Extend checkpoint node + eligibility gate | Rematch/stale Schedule vẫn chạy |
| `planManifest` trong `finalizePlanNode` | Extend artifact revision ids | Backward-compatible nếu thiếu field |
| G20 / `autoPromoteAfterGate2PoApprove` | Keep; pin approved manifest khi có | Không nhầm stub `materializeApprovedPlan` |
| FE Gate2 / HowMonitor | Extend WBS checkpoint bar + stale badges | WBS = section `tasks` |

**Không tồn tại as-is:** `wbsBaseline` / `wbsFrozen`. Có `planManifest` (execution refs).

---

## 1. Quyết định kiến trúc

- Case 2 (checkpoint WBS trước downstream) **được chọn** vì giảm rework — không phải “chuẩn HITL bắt buộc mọi hệ thống”.
- Case 1 (review cuối) vẫn HITL được nếu đủ change/impact/re-approve; đắt hơn.
- LangGraph checkpointer = tiếp tục workflow; **không** thay Change event / Approval.

---

## 2. RULE

### Checkpoint

- **RULE-WBS-01:** Sau WBS revision sẵn sàng → checkpoint trước tool phụ thuộc (trừ override audit), khi `AGENT_CORE_HITL_WBS_CHECKPOINT=1`.
- **RULE-WBS-02:** Confirm pin `wbsBaselineRevisionId`; mutate cấu trúc = revision mới + impact.
- **RULE-WBS-03:** Impact policy quyết định stale/recalc/regen — không chỉ khi mất `taskId`.
- **RULE-WBS-04:** Orphan: giữ lịch sử, `orphaned`, remap cần confirm.
- **RULE-WBS-05:** Checkpoint ≠ Gate2 approve.
- **RULE-WBS-06:** Tắt checkpoint **không** tắt stale/version/approval guards.

### Revision / approval

- **RULE-REV-01…09:** Immutable revision; `inputRevisionId`; stale xem được không approve; reopen giữ history; approval không tự áp dụng bản mới; G20 theo manifest; rollback = revision khôi phục; `baseRevisionId` → 409; in-flight tool không overwrite current mới hơn.

---

## 3. Bốn bản ghi

| Bản ghi | Module |
|---------|--------|
| Artifact revision | `planningRevision/artifactRevision.js` |
| Change event | `planningRevision/changeEvent.js` |
| Execution provenance | gắn trên revision + tool execution |
| Approval + plan manifest | `planningRevision/planManifest.js` + Gate2 stamp |

---

## 4. CTA UI

| CTA | Nghĩa |
|-----|--------|
| Lưu chỉnh sửa | Validate + change event + revision + impact |
| Xác nhận WBS để chạy tiếp | Pin baseline; resume downstream |
| Phê duyệt plan | Gate2 approve trên plan manifest |

---

## 5. Env

| Env | Default | Ý nghĩa |
|-----|---------|---------|
| `AGENT_CORE_HITL_WBS_CHECKPOINT` | `0` | Bật node interrupt sau WbsTool |
| `AGENT_CORE_HITL_INTERRUPT` | `0` | Checkpointer RedisJSON bắt buộc khi bật in-run |

Guards revision/impact **luôn** dùng được qua API policy kể cả khi checkpoint = 0.
