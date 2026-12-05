# Nhóm 3 — Resource & Schedule Tools

> Contract: [00-pipeline-and-tool-contract.md](./00-pipeline-and-tool-contract.md).  
> Canonical: org calendar ([GovernanceSettings](../../services/project-service/src/models/GovernanceSettings.js)), pool ([orgResourcePool.service.js](../../services/project-service/src/services/orgResourcePool.service.js)), range math ([rangeCapacityMath.js](../../services/project-service/src/utils/staffing/rangeCapacityMath.js)).

## Tổng quan nhóm

| Tool | Thuật toán | Bài toán |
|------|------------|----------|
| T9 `role_skill_requirement` | Mapping | Demand role/skill/FTE |
| T10 `skill_match` | Hard filter + weighted score | Shortlist ứng viên |
| T11 `employee_capacity` | Calendar sweep | Available hours theo ngày |
| T12 `capacity_schedule` | SSGS / min-slack RCPSP heuristic | Gán lịch + utilization |

Luồng: T7+T3 → T9 → T11 → T10 → T12 (T11 trước T10 để có `capacityFit`).

---

### T9 `role_skill_requirement`

**Version:** 1

#### Input

```json
{
  "tasks": [
    {
      "id": "T-01",
      "area": "be",
      "suggestedRoleKey": "backend_developer",
      "sourceFrIds": ["FR-01"],
      "sourceCapabilityIds": ["CAP-01"],
      "effortHours": 32
    }
  ],
  "complexity": {
    "items": [{ "frId": "FR-01", "band": "high" }]
  },
  "roleSkillMatrix": {
    "backend_developer": ["Node.js", "MongoDB"]
  },
  "capabilitySkills": {
    "CAP-01": ["Node.js", "JWT"]
  },
  "capacityPerFteInWindow": 160
}
```

`capacityPerFteInWindow` = gross hours 1 FTE trong planning window (từ T11 / calendar), **không** hardcode `HOURS_PER_FTE = 40` ([aiAnalysisMatching.js](../../services/project-service/src/utils/aiAnalysis/aiAnalysisMatching.js) L9) trừ khi window = 1 tuần và calendar 5×8.

#### Algorithm

1. Map mỗi task → `roleKey` (`suggestedRoleKey` hoặc matrix theo `area`).
2. `requiredLevel` từ band T3 của FR nguồn (max nếu nhiều FR):  
   `low→2`, `medium→3`, `high→4` — khớp `LEVEL_FROM_COMPLEXITY` ([aiAnalysisEffort.js](../../services/project-service/src/utils/aiAnalysis/aiAnalysisEffort.js) L15–18).
3. `requiredSkills` = union matrix role + capability skills; skill trong capability = `mustHave: true` mặc định; matrix = `mustHave: false` trừ khi đánh dấu.
4. Aggregate `demandHours` theo `roleKey`.
5. `fte = ceil(demandHours / capacityPerFteInWindow)` (min 1 nếu hours &gt; 0).

#### Output

```json
{
  "demandByRole": [
    {
      "roleKey": "backend_developer",
      "hours": 32,
      "fte": 1,
      "requiredSkills": [
        { "name": "Node.js", "mustHave": true, "minLevel": 4 }
      ],
      "requiredLevel": 4
    }
  ],
  "taskRoleMap": [
    {
      "taskId": "T-01",
      "roleKey": "backend_developer",
      "requiredLevel": 4,
      "requiredSkills": [{ "name": "Node.js", "mustHave": true, "minLevel": 4 }],
      "requiredHours": 32
    }
  ]
}
```

**Facts:** `demand.totalHours`, `demand.fteByRole`, `demand.roleCount`.

#### Failure modes

| Code | Hành vi |
|------|---------|
| `MISSING_ROLE` | `roleKey = "unassigned"` + warning |
| `ZERO_WINDOW_CAPACITY` | `fte = null`; warning; T10/T12 sẽ unmatched |

---

### T10 `skill_match`

**Version:** 1  
**Aligns / fixes:** [aiAnalysisMatching.js](../../services/project-service/src/utils/aiAnalysis/aiAnalysisMatching.js) — `SHORTLIST_K = 5`; **sửa** công thức additive (base 0.2 + deltas) thành weights tổng 1; **dùng** `performance` (G2).

#### Input

```json
{
  "taskRoleMap": ["...T9..."],
  "supply": [
    {
      "userId": "U1",
      "skills": [{ "name": "Node.js", "level": 4 }],
      "projectRoleKey": "backend_developer",
      "jobTitle": "Backend Dev",
      "seniorityLevel": 4,
      "capacity": { "availableHours": 40 },
      "performance": { "onTimeRate": 0.9, "qualityScore": 0.85 },
      "activeProjects": 1,
      "maxConcurrentProjects": 3
    }
  ],
  "shortlistK": 5
}
```

#### Algorithm

**Bước 1 — Hard filter** (loại + `blockers[]`):

- Thiếu bất kỳ skill `mustHave`.
- `activeProjects ≥ maxConcurrentProjects`.
- `availableHours === 0`.

**Bước 2 — Weighted score** (mọi component ∈ [0,1], **Σ weights = 1**):

```text
skillFit     = Σ (wSkill × min(empLevel/minLevel, 1)) / Σ wSkill
               (wSkill = 1.5 nếu mustHave else 1.0; không skill → 0)
roleFit      = exact match roleKey/jobTitle/inferred → 1.0
               adjacent (substring/family) → 0.6
               else → 0
seniorityFit = 1 − min(|empLevel − requiredLevel| / 3, 1)
               (phạt under và over)
capacityFit  = min(availableHours / requiredHours, 1)
historyFit   = 0.5 × onTimeRate + 0.5 × qualityScore
               (thiếu performance → 0.5 neutral + warning)

score = 0.35·skillFit + 0.20·roleFit + 0.15·seniorityFit
      + 0.20·capacityFit + 0.10·historyFit
```

Round score 3 chữ số thập phân. Sort `score desc`, `userId asc`; `slice(0, shortlistK)`.

Trả `components{}` để AI Reasoning giải thích **không tính lại**.

#### Output

```json
{
  "recommendations": [
    {
      "taskId": "T-01",
      "candidates": [
        {
          "userId": "U1",
          "score": 0.91,
          "components": {
            "skillFit": 1,
            "roleFit": 1,
            "seniorityFit": 1,
            "capacityFit": 1,
            "historyFit": 0.875
          },
          "eligible": true,
          "blockers": []
        }
      ]
    }
  ],
  "unmatched": []
}
```

**Facts:** `match.shortlistK`, `match.unmatchedCount`, `match.avgTopScore`.

#### Failure modes

| Code | Hành vi |
|------|---------|
| `EMPTY_POOL` | Mọi task → `unmatched` reason `NO_CANDIDATES` |
| `MISSING_PERFORMANCE` | `historyFit=0.5`; warning |

#### Worked example (2 người, 1 task)

| User | skillFit | roleFit | seniority | capacity | history | score |
|------|----------|---------|-----------|----------|---------|-------|
| U1 | 1.0 | 1.0 | 1.0 | 1.0 | 0.875 | 0.35+0.20+0.15+0.20+0.0875 = **0.9875** → 0.988 |
| U2 | 0.5 | 0.6 | 0.67 | 0.5 | 0.5 | ≈ **0.550** |

Shortlist K=5 giữ cả hai, U1 trước.

---

### T11 `employee_capacity`

**Version:** 1  
**Aligns with:** [rangeCapacityMath.js](../../services/project-service/src/utils/staffing/rangeCapacityMath.js), `isCapacityDay = working ∧ ¬holiday`.

#### Input

```json
{
  "userIds": ["U1", "U2"],
  "window": { "from": "2026-04-01", "to": "2026-04-30" },
  "calendar": {
    "workingDayIndexes": [1, 2, 3, 4, 5],
    "hoursPerDay": 8,
    "holidays": ["2026-04-30"]
  },
  "allocations": [
    { "userId": "U1", "from": "2026-04-01", "to": "2026-04-15", "pct": 50 }
  ],
  "leaves": []
}
```

#### Algorithm

Với mỗi user, mỗi ngày `d` trong `[from, to]`:

1. Skip nếu `¬isCapacityDay(d)` (không nằm `workingDayIndexes` hoặc là holiday hoặc leave).
2. `grossHours += hoursPerDay`.
3. `allocatedHours += (allocatedPctOnDay(d) / 100) × hoursPerDay`.
4. Cuối window: `availableHours = max(0, gross − allocated)`.
5. `availablePctAvg = 100 × available / gross` (gross=0 → null).
6. Classify: availablePct=100 → `available`; (0,100) → `partial`; allocated &gt; gross → `overallocated`.
7. Conflict: sweep-line trên segment allocation chồng nhau &gt; 100% trong một ngày.
8. **Bắt buộc** xuất `byDay[{ dateKey, availableHours }]` (và optional `byWeek`) cho T12 — **không** chỉ aggregate.

**Complexity:** O(U × D + S log S) với S = số segment.

#### Output

```json
{
  "capacity": [
    {
      "userId": "U1",
      "grossHours": 168,
      "allocatedHours": 40,
      "availableHours": 128,
      "availablePctAvg": 76.19,
      "classification": "partial",
      "byDay": [{ "dateKey": "2026-04-01", "availableHours": 4 }],
      "conflicts": []
    }
  ]
}
```

**Facts:** `capacity.totalAvailableHours`, `capacity.overallocatedCount`.

#### Failure modes

| Code | Hành vi |
|------|---------|
| `INVALID_WINDOW` | from &gt; to → empty + error warning |
| `EMPTY_CALENDAR` | Fallback Mon–Fri 8h **chỉ khi** `hoursPerDay` thiếu; vẫn tôn trọng `holidays` nếu có |

---

### T12 `capacity_schedule`

**Version:** 1  
**Baseline:** Serial Schedule Generation Scheme (SSGS), priority **minimum slack first**.  
**Fixes G1/G4:** dùng `availableHours` theo ngày từ T11 (không cap cứng UTC 8h như `DAILY_CAP_HOURS = 8` trong [aiAnalysisScheduleCapacity.js](../../services/project-service/src/utils/aiAnalysis/aiAnalysisScheduleCapacity.js)); `maxTasksPerUser` **một** giá trị cấu hình (đề xuất **8**, thống nhất với default [aiAnalysisAssignment.js](../../services/project-service/src/utils/aiAnalysis/aiAnalysisAssignment.js) L73 — không dùng 12).

#### Input

```json
{
  "tasks": [{ "id": "T-01", "effortHours": 16 }],
  "cpm": {
    "nodes": [{ "taskId": "T-01", "ls": 0, "es": 0, "isCritical": true, "totalFloat": 0 }]
  },
  "edges": [{ "from": "T-02", "to": "T-01", "type": "FS", "lagHours": 0 }],
  "recommendations": ["...T10..."],
  "assignments": [],
  "capacityByDay": ["...T11..."],
  "constraints": {
    "projectStart": "2026-04-01",
    "deadline": "2026-04-30",
    "dailyCapHours": null,
    "meetingHoursPerDay": 0,
    "maxTasksPerUser": 8
  }
}
```

`dailyCapHours` optional overlay; nếu null → chỉ giới hạn bởi `byDay.availableHours`.

#### Algorithm

1. Priority queue task chưa schedule: sort `LS asc`, rồi `isCritical desc`, rồi `effortHours desc`, rồi `taskId asc`.
2. Với mỗi task:
   - `earliest = max(finish(preds) + lag, projectStart)`.
   - Assignee: nếu đã có trong `assignments` dùng luôn; else chọn candidate shortlist score cao nhất còn `tasksAssigned < maxTasksPerUser` và còn capacity ngày (kế thừa `greedyAssignFromShortlists`).
   - Pack effort từ `earliest`: mỗi ngày lấy `cap = availableHours(user,d) − meetingHours − used(user,d)`; nếu `dailyCapHours` set thì `min(cap, dailyCapHours − …)`; chunk `min(remaining, cap)`.
3. Ghi `schedule[]`, `taskDates{startDate, dueDate}`.
4. Nếu `dueDate > deadline` → `violations[]` — **không** nén effort.
5. `utilization[user] = scheduledHours / grossHours`.
6. `overloads` khi used &gt; available trong một ngày.
7. Task không gán được → `unscheduled[{ taskId, reason }]`.

**Điểm mở rộng (không đổi schema):** đổi priority rule (critical weight, most successors); gắn MIP/CP-SAT solver.

#### Output

```json
{
  "schedule": [
    {
      "taskId": "T-01",
      "userId": "U1",
      "dateKey": "2026-04-01",
      "hours": 4
    }
  ],
  "taskDates": [
    { "taskId": "T-01", "startDate": "2026-04-01", "dueDate": "2026-04-03" }
  ],
  "projectEnd": "2026-04-10",
  "utilization": [{ "userId": "U1", "pct": 62.5 }],
  "overloads": [],
  "violations": [],
  "unscheduled": []
}
```

**Facts:** `schedule.projectEnd`, `schedule.violationCount`, `schedule.unscheduledCount`, `schedule.avgUtilization`.

#### Failure modes

| Code | Hành vi |
|------|---------|
| `NO_CAPACITY_DAYS` | Unscheduled `NO_CAPACITY` |
| `DEADLINE_MISS` | Vẫn trả schedule + `violations` |
| `NO_ASSIGNEE` | Unscheduled `NO_ASSIGNEE` |

---

## Worked example nhóm 3

- Window 5 ngày làm việc × 8h; U1 allocated 50% → 4h/ngày available.
- Task 16h, critical, shortlist U1 score 0.99.
- T12 pack: 4h × 4 ngày = 16h; `projectEnd` = ngày thứ 4; utilization = 16/40 = 40% trên gross tuần.
