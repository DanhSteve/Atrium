# Execution Control — Giám sát & Điều chỉnh sau Gate2

SoT vận hành: plan `.cursor/plans/execution_control_graph_6765436e.plan.md`.

## Ownership

| Concern | Service |
|---------|---------|
| Task B/A/F, Issue, Proposal, Risk, Incident, Outbox, Apply, HTTP approve | `project-service` |
| Analyze/propose LangGraph | `ai-project-planning-service` (`executionControlGraph.js`) |
| Outbox drain + scheduler overdue | `project-worker` (`executionControlWorker.js`) |

## Flag

| Env | Ý nghĩa |
|-----|---------|
| `EXECUTION_CONTROL=0` | Tắt enqueue + worker scan |
| `EXECUTION_CONTROL_WORKER=0` | Tắt loop drain/scheduler (vẫn có thể HTTP scan) |
| `EXECUTION_CONTROL_POLL_MS` | Chu kỳ claim outbox (mặc định 2000) |
| `EXECUTION_CONTROL_SCHEDULER_MS` | Chu kỳ enqueue overdue (mặc định 300000) |
| `EXECUTION_CONTROL_DEBOUNCE_MS` | Coalesce board mutate → 1 eventId (mặc định 30000) |
| `EXECUTION_CONTROL_DEFAULT_CAPACITY_TO_DUE` | Capacity mặc định khi worker scan AT_RISK (mặc định 8) |

## Triggers (as-is)

```text
Board updateCard / moveCard / updateTask / remaining_confirmed
  → Outbox execution.scan_requested (origin=board)
Scheduler (project-worker)
  → Outbox execution.scan_requested (origin=scheduler) cho task dueDate quá hạn
Manual incident / risk confirm
  → Issue ngay + outbox ack-only
HTTP POST …/execution-control/scan
  → Fallback thủ công (không phải SoT vận hành)
```

Worker: `claimPendingEvents` → `scanTask` (heuristic propose, `enqueueAnalyze:false`) → `markOutboxProcessed`.

## HTTP (project)

- `GET /projects/:id/execution-issues`
- `GET /projects/:id/execution-issues/:issueId?view=full`
- `POST .../proposals`, `POST .../follow-up`
- `POST .../execution-proposals/:id/decide` `{ decision: approved|rejected }`
- `POST .../execution-incidents`
- `GET|POST .../execution-risks`, `POST .../confirm-occurred`
- `POST .../execution-control/scan` (manual fallback)
- `PATCH .../tasks/:taskId/remaining` `{ remainingHours }`

## Rules (rút gọn)

- Remaining **confirmed** là SoT AT_RISK — không dùng estimate−worklog.
- NEEDS_DATA additive; không xóa OVERDUE.
- Impact FS FULL; SS/FF/SF → PARTIAL/UNSUPPORTED; chặn action phụ thuộc.
- Apply unknown → RECONCILING (lookup actionId) trước retry.
- Duyệt: HTTP domain → resume/apply; không interrupt-only SoT.
- Apply OK ≠ issue resolved — follow-up criteria trên actual.
