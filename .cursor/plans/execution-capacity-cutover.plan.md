---
name: Cutover Capacity Execution Ledger
overview: "Gate tiếp theo: API view=execution + UI Resource Allocation; cắt bỏ số capacity cũ (forecast estimate-spread, Department FTE song song, hoursCapacityGuard 8h/40h). Một SoT Available = Allocation − Actual − RemainingCommitted từ TaskWeekCommitment."
todos:
  - id: read-api
    content: GET capacity?view=execution + refactor forecast/dept/guard/forecastLoad sang ledger; bỏ công thức cũ trên các surface này.
    status: completed
  - id: ui-allocation
    content: Màn Resource Allocation (tuần theo người) trong Admin Projects Ops + gắn client API.
    status: completed
  - id: cutover-clients
    content: Đổi DepartmentCapacityPanel, ForecastWorkloadBreakdown, Hub forecastLoad, Planning capacity calendar, soft-warn hours sang số ledger.
    status: completed
  - id: tests
    content: Unit + regression tests cho execution capacity read và guard; FE build.
    status: completed
isProject: false
---

# Cutover Capacity → Execution Ledger (loại bỏ số cũ)

## 1. Mục tiêu & phạm vi

### 1.1 Objective

- **Type:** Architecture + Feature (cutover)
- **Business reason:** PM/RM nhìn và assert đúng giờ khả dụng sau khi task xong sớm; không còn hai bộ số mâu thuẫn (forecast giữ full estimate / guard nhả hết estimate).
- **Technical reason:** Sổ `TaskWeekCommitment` + `capacityMath` đã có. Cần read API + UI, và **thay** (không song song) các surface execution đã liệt kê.
- **Expected outcome:** Mọi màn/guard trong scope đọc Available từ ledger. Không còn `view=forecast` estimate-spread làm SoT Available; không còn Department metric `planned_allocation` FTE làm SoT capacity giờ; không còn soft-warn 8h/40h độc lập.

### 1.2 Success Criteria

- [ ] `GET /api/projects/resources/capacity?view=execution&userId&weekStart` trả whitelist: `allocationHours`, `actualHours`, `remainingCommittedHours`, `availableHours`, `commitments[]`, `ledgerRecent[]` — đúng công thức ledger.
- [ ] Task estimate 12 / actual 6 / done → Available tăng đúng phần released; Allocation không đổi.
- [ ] `GET …/capacity` (department, mặc định) và `view=forecast` / `forecast-capacity` / `members?view=forecastLoad` **không** còn trả breakdown Working−Leave−Meeting hay taskPlannedHours-as-Available; cùng nguồn ledger (aggregate theo phòng / người / tuần).
- [ ] `hoursCapacityGuard` assert `availableHours` ledger (sau seed commitment đề xuất); bỏ daily 8h / weekly 40h spread từ estimate mở.
- [ ] Admin có màn Resource Allocation: mỗi người một tuần — Allocation / Actual / Remaining / Available + danh sách task commitments (+ released).
- [ ] Unit: `node --test services/project-service/tests/executionCapacity*.test.js` (hoặc tên tương đương) pass.
- [ ] `cd client && npm run build` pass.

### 1.3 In-Scope

- Read service từ `TaskWeekCommitment` (+ Allocation trần người-tuần từ calendar gross × không nhân dự án; lát cắt % chỉ để hiển thị staffing nếu cần).
- Cutover:
  - `forecastCapacity.service` / `capacity?view=forecast` / `forecast-capacity`
  - Department capacity (đổi metric giờ theo tuần, không FTE % làm SoT)
  - `hoursCapacityGuard`
  - `projectMemberForecastLoad` / Hub badge
  - Utilization Planned → Allocation_w (Actual giữ worklog = ledger Actual)
- UI: panel Resource Allocation mới + sửa panel đang hiển thị số cũ trong scope.
- Client `projectAPI` + admin nav item.

### 1.4 Out-of-Scope

- AI planning (`ai-project-planning-service` schedule/match/DAILY_CAP) — không đổi packing LLM.
- Đổi nghĩa ghi `ProjectMember.allocations[].allocationPct` (vẫn input staffing %).
- LLM tự tính released hours / tự assign.
- PTO thật (vẫn MVP calendar).
- Gate planner ranking `planned_allocation` **có thể giữ % để add-member** nhưng **không** được gắn nhãn Available giờ — nếu UI planner đang show “available hours” thì chuyển badge ledger; ranking % giữ.
- Role Effort Budget residual / meeting demand numerator cho matching AI.
- Auth / gateway policy mới (reuse `project.report.view`).

---

## 2. Files Affected

### 2.1 CREATE

- [services/project-service/src/services/executionCapacity.service.js](services/project-service/src/services/executionCapacity.service.js) — đọc sổ: person-week, department aggregate, list commitments
- [services/project-service/tests/executionCapacity.test.js](services/project-service/tests/executionCapacity.test.js)
- [client/src/features/adminTasks/ResourceAllocationPanel.jsx](client/src/features/adminTasks/ResourceAllocationPanel.jsx) (+ subcomponents nhỏ nếu cần)
- Locale keys trong file i18n admin domains hiện có (không invent domain HR)

### 2.2 MODIFY

- [services/project-service/src/controllers/resource.controller.js](services/project-service/src/controllers/resource.controller.js) — `view=execution`; default department → ledger aggregate
- [services/project-service/src/services/resourceCapacity.service.js](services/project-service/src/services/resourceCapacity.service.js) — department từ ledger
- [services/project-service/src/services/forecastCapacity.service.js](services/project-service/src/services/forecastCapacity.service.js) — Available/Actual/Remaining từ ledger; **xóa** path SoT estimate-spread cho Available
- [services/project-service/src/services/projectMemberForecastLoad.service.js](services/project-service/src/services/projectMemberForecastLoad.service.js) + [projectAllocationUtilization.js](services/project-service/src/engines/allocation/projectAllocationUtilization.js) — badge Hub từ ledger
- [services/project-service/src/services/hoursCapacityGuard.service.js](services/project-service/src/services/hoursCapacityGuard.service.js) — assert Available ledger
- [services/project-service/src/services/utilization.service.js](services/project-service/src/services/utilization.service.js) — planned = Allocation_w
- [services/project-service/src/controllers/roleEffortBudget.controller.js](services/project-service/src/controllers/roleEffortBudget.controller.js) — `getForecastCapacity` gọi execution read
- [client/src/services/api/projectAPI.js](client/src/services/api/projectAPI.js)
- [client/src/config/adminDomainsConfig.js](client/src/config/adminDomainsConfig.js) — nav Resource Allocation
- [client/src/pages/Admin/AdminDomainPage.jsx](client/src/pages/Admin/AdminDomainPage.jsx) — map implementation
- Panels: `DepartmentCapacityPanel`, `ForecastWorkloadBreakdown`, `PlanningResourcesCapacityCalendarPanel`, `ProjectHubMembersPanel` / utils overload, `UtilizationPanel`

### 2.3 DELETE / gỡ SoT cũ

- Không xóa file engine calendar (`capacity.js`) nếu còn dùng `grossHoursForWeek` / `weekKeyFromDate` làm **Allocation trần**.
- **Gỡ khỏi read path execution:**
  - `loadTaskPlannedForUser` estimate-spread làm Available/demand SoT trong forecast response
  - `projectAllocationUtilization` Working−Leave−Meeting làm Available Hub
  - Soft limits `DAILY_LIMIT=8` / `WEEKLY_LIMIT=40` + `spreadCardHours` trong guard
- `view=forecast` trở thành alias **deprecated** của `view=execution` (cùng payload ledger) hoặc redirect logic nội bộ — **không** trả `taskPlannedHours` như Available.

### 2.4 DO NOT MODIFY

- [services/project-service/src/models/ProjectMember.js](services/project-service/src/models/ProjectMember.js) semantics %
- [services/project-service/src/services/effortRelease/capacityMath.js](services/project-service/src/services/effortRelease/capacityMath.js) công thức (chỉ gọi lại)
- `ai-project-planning-service` matching/schedule
- Auth, gateway, organization-service
- `Task.remainingHours` confirmed (AT_RISK)

### 2.5 Dependency / Impact

```text
TaskWeekCommitment + Worklog + calendar gross
  ↓
executionCapacity.service (read)
  ↓
resource.controller view=execution | department | forecast alias
hoursCapacityGuard | forecastLoad | utilization
  ↓
Admin ResourceAllocationPanel + Hub/Dept/Forecast UI
```

Blast: mọi chỗ PM nhìn “còn bao nhiêu giờ”. Planner % add-member giữ. AI match không đổi.

### 2.6 Nguồn dữ liệu

| Loại | Kết luận |
|------|----------|
| HTTP public mới | **Không** path mới — mở rộng `GET /api/projects/resources/capacity?view=execution&userId&weekStart` (và optional `projectId`) |
| Query | `view=execution` opt-in rõ; default department đổi sang aggregate ledger theo `weekStart` (thay `asOf` FTE) |
| S2S | Không |

```http
GET /api/projects/resources/capacity?organizationId=&view=execution&userId=&weekStart=YYYY-MM-DD
GET /api/projects/resources/capacity?organizationId=&weekStart=YYYY-MM-DD
  → department rows từ ledger
```

**Response whitelist `view=execution`:**

```json
{
  "metric": "execution_capacity",
  "weekStart": "...",
  "userId": "...",
  "allocationHours": 40,
  "actualHours": 6,
  "remainingCommittedHours": 18,
  "availableHours": 16,
  "commitments": [
    {
      "taskId": "...",
      "projectId": "...",
      "plannedHours": 12,
      "actualHours": 6,
      "remainingHours": 0,
      "releasedHours": 6,
      "overrunHours": 0
    }
  ],
  "ledgerRecent": [{ "idempotencyKey": "...", "reason": "complete", "createdAt": "..." }]
}
```

- Không nested full Task.
- FE cache key: gồm `view` + `weekStart` + `userId`.
- Compat: `view=forecast` trả **cùng shape** (hoặc wrapper `{ ...execution, deprecatedView: "forecast" }`) — cấm trả `actualWorkloadPct: null` + demand cũ làm SoT.

**Allocation_w:** `grossHoursForWeek` (calendar). Không `× số dự án`. Lát cắt dự án = `allocationPct × gross` chỉ để cột phụ / filter project — tổng Available vẫn người-tuần.

---

## 3. Thiết kế & trách nhiệm

### 3.1 Architecture

```text
Route resource.controller
  → executionCapacity.service (aggregate TaskWeekCommitment + ledger)
  → capacityMath.availableCapacityHours / summarizePersonWeek
hoursCapacityGuard
  → executionCapacity.service.getPersonWeek + proposed remaining delta
  → 409 nếu available < delta (override giữ OtOverrideLog nếu đã có)
```

### 3.2 Business rules

- **RULE-EC-01** Available = Allocation − Actual − RemainingCommitted (ledger). Cấm trừ Planned+Actual.
- **RULE-EC-02** Cutover: surface in-scope chỉ đọc ledger. Không flag “dual mode”.
- **RULE-EC-03** Department row = Σ người trong phòng (Allocation / Actual / Remaining / Available tuần). Bỏ `metric: planned_allocation` trên API department capacity.
- **RULE-EC-04** Guard: khi assign/đổi estimate/ngày, seed/ensure commitment rồi kiểm `availableHours >= additionalRemaining`. Không soft-warn 8/40 từ spread.
- **RULE-EC-05** Review status không đổi sổ (đã có). UI không hiện “released” khi kéo QA.
- **RULE-EC-06** AI không ghi ledger; UI chỉ đề xuất sau (out of scope).

### 3.3 UI Resource Allocation

- Nav: Admin → Projects → Ops, cạnh Capacity — path `/admin/projects/resource-allocation`, grant `project.report.view`.
- Layout: chọn tuần + người (hoặc list org); card:
  - 40h Allocation · Actual · Remaining · Available
  - Task commitments (status/estimate/actual/released)
- Copy: PM phân công; **không** nút “nhả giờ thủ công”.
- DepartmentCapacityPanel: đổi cột sang giờ ledger tuần (không FTE % SoT).
- ForecastWorkloadBreakdown / calendar: map field mới; bỏ placeholder `insufficient_data` nếu Actual đã có từ sổ.

```mermaid
flowchart LR
  ledger[TaskWeekCommitment]
  read[executionCapacity.service]
  api[GET capacity view=execution]
  ui[ResourceAllocationPanel]
  guard[hoursCapacityGuard]
  ledger --> read
  read --> api
  read --> guard
  api --> ui
```

---

## 4. Thứ tự triển khai

### Bước 1 — Read service + API

- **Objective:** `getPersonWeekCapacity`, `getDepartmentWeekCapacity`; wire `view=execution`; default department → ledger; `view=forecast` alias.
- **Files:** `executionCapacity.service.js`, `resource.controller.js`, tests
- **Expected:** curl/unit: 40/6/18 → available 16
- **Validation:** `node --test services/project-service/tests/executionCapacity.test.js`
- **Review gate:** Implement step 1 only. Stop for review.

### Bước 2 — Cutover forecastLoad + forecast-capacity + utilization

- **Objective:** Thay SoT Available trên Hub và forecast endpoints; utilization planned = Allocation_w.
- **Files:** forecastCapacity, projectMemberForecastLoad, projectAllocationUtilization (hoặc bypass), utilization.service, roleEffortBudget.controller
- **Expected:** Response không còn `capacityMode: project_allocation_v1` với Working−Leave−Meeting; dùng `metric: execution_capacity` / tương đương.
- **Validation:** unit + smoke shape response
- **Review gate:** Stop for review.

### Bước 3 — hoursCapacityGuard

- **Objective:** Assert ledger Available; gỡ 8h/40h spread SoT.
- **Files:** `hoursCapacityGuard.service.js`, call sites taskBoard (giữ override path)
- **Expected:** Assign vượt Available → 409 với payload available/remaining; không `daily[]`/`weekly[]` từ spread.
- **Validation:** unit guard với fixture commitment
- **Review gate:** Stop for review.

### Bước 4 — UI Resource Allocation + panel cutover

- **Objective:** Panel mới + sửa Department/Forecast/Hub/Utilization client.
- **Files:** ResourceAllocationPanel, adminDomainsConfig, AdminDomainPage, projectAPI, panels listed
- **Expected:** Màn tuần theo người đúng 4 cột; Dept không còn FTE % làm headline capacity.
- **Validation:** `cd client && npm run build`
- **Review gate:** Stop for review.

---

## 5. Test plan

| Id | Layer | Command / check | Pass |
|----|-------|-----------------|------|
| T1 | Unit math/read | `node --test services/project-service/tests/executionCapacity.test.js` | 40−6−18=16; complete early; dept sum |
| T2 | Unit guard | `node --test services/project-service/tests/hoursCapacityGuard*.test.js` (hoặc gộp) | over-available → throw; under → ok |
| T3 | Unit regression effort | `node --test services/project-service/tests/effortRelease.test.js` | vẫn 21 pass |
| T4 | Smoke shape | assert `metric === 'execution_capacity'`; không field `planned_allocation` trên dept capacity | pass |
| T5 | FE build | `cd client && npm run build` | pass |
| T6 | Manual | Admin Resource Allocation + Hub badge sau Done sớm | Available tăng đúng released |
| T7 | Skip | Gateway full stack nếu Swarm down — ghi blocker | skip có lý do |

**Regression:** login/bootstrap không 500; không đụng chat/voice.

---

## 6. Risk & trade-off

| Risk | Impact | Prob | Mitigation | Fallback |
|------|--------|------|------------|----------|
| Task chưa bao giờ seed commitment → Available = full Allocation (under-commit) | Cao | Trung bình | Guard + read: ensure/seed từ open tasks estimate khi thiếu hàng; backfill lazy on read | Job backfill one-shot |
| Dept đổi từ FTE% → giờ làm RM “mất” dashboard quen | Trung bình | Cao | Copy metric mới; giữ planner % riêng | Link sang Planner cho staffing % |
| Guard chặt hơn 8/40 → nhiều 409 | Trung bình | Trung bình | Giữ hoursOverride + rationale | Tạm nới threshold chỉ qua override |
| AI match vẫn dùng forecast cũ | Thấp (OOS) | Chắc | Ghi rõ debt; không đổi AI | Gate AI sau |
| `view=forecast` client cũ | Trung bình | Cao | Alias cùng payload execution | FE cập nhật cùng PR |

**Decision:** Cutover cứng (không dual-run) trên forecast / department capacity / hoursCapacityGuard / forecastLoad / utilization planned — theo yêu cầu. **Alternative** dual-run bị từ chối.

**Allocation:** trần người-tuần từ calendar; % chỉ lát cắt / staffing planner.

**Security:** không nhận `availableHours`/`releasedHours` từ client; chỉ đọc sổ server.

**Rollback:** revert controller sang service cũ **chỉ nếu** giữ branch git — không để flag dual trong code sau merge gate này.

**Observability:** log `view=execution` + weekStart + userId; guard log available vs requested.
