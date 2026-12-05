# Admin domain Projects — phân tích & blueprint

Tài liệu phân tích domain quản lý Project trong Admin Atrium, đối chiếu sản phẩm thực tế (Jira / Linear / Azure DevOps / Asana / Monday) và taxonomy hiện có trong repo.

**Trạng thái hiện tại:** phần project đang gói trong **Admin → Tasks** (+ Project Role nằm ở **RBAC**), chưa có domain **Projects** tách riêng.

**Tham chiếu code:**

- `client/src/config/adminDomainsConfig.js` — domain `tasks` (projects, boards, project-team, delegation, …)
- `shared/config/roleTaxonomy.js` — 4 lớp + Responsibility
- `services/task-service/src/config/projectRoleDefaults.js` — catalog Project Role + Delegation templates
- Models: `TaskBoard`, `TaskCard`, `ProjectRole`, `ProjectMembership`, `DelegationEdge`, `WorkflowDefinition`, `Sprint`, `ProjectBrief`, …

---

## 0. Phân tầng đối tượng

```
Org (công ty)
 └─ Project          ← container delivery
     └─ Board / Space
         └─ Sprint / Milestone (tuỳ)
             └─ Epic / Feature (optional)
                 └─ Task / Card
                     └─ Subtask / Checklist
```

| Khái niệm Atrium | Không nhầm với |
|---|---|
| **Project Role** (PM, Tech Lead, Dev…) | Position HR / Org Role phòng ban |
| **Responsibility** (backend, qa…) | Quyền; chỉ gợi ý assignee |
| **System Role / Permission** | Quyền thao tác cụ thể (CRUD…) |
| **Delegation Graph** | Ai được giao việc cho ai |

Theo `roleTaxonomy.js`:

- **Position / HR Role** — hồ sơ nhân sự; cấm dùng phân quyền / assign.
- **Organization Role** — People Graph (department_manager, team_manager, director).
- **Project Role** — trong Project; Delegation Graph / CanAssign.
- **Permission** — gắn qua System Role.
- **Responsibility** — chuyên môn/module; gợi ý assignee; không grant permission.

---

## 1. Các mục quản lý trong Project (thực tế)

| # | Mục (domain con) | Ví dụ thực tế | Atrium hôm nay |
|---|------------------|---------------|------------------|
| A | **Project identity** | Tên, mã, loại, trạng thái, owner, ngày, budget | Một phần qua boards / briefs |
| B | **Membership & Project Roles** | Invite, role trên project/board | Project Team + Project Role catalog |
| C | **Delegation / CanAssign** | Ai giao được cho ai | Delegation + `canAssign` |
| D | **Boards & views** | Kanban, backlog, calendar | Boards / lists |
| E | **Work items (Task/Card)** | Issue, story, bug | TaskCard / Task |
| F | **Workflow & status** | Transition rules | Workflow + status/priority |
| G | **Sprint / iteration** | Sprint planning, capacity | Sprints (admin later) |
| H | **Briefs / requirements** | PRD, epic brief | ProjectBrief |
| I | **Labels / components / types** | Bug/Story/Task, component | Labels (partial) |
| J | **Estimates & capacity** | Story point, time tracking | Thường thiếu / mỏng |
| K | **Docs & attachments** | Spec, design link | Files domain riêng |
| L | **Notifications & watchers** | Subscribe, mention | Watcher model có |
| M | **Integrations** | Git, CI, chat | Chưa là admin project |
| N | **Reports & audit** | Burndown, activity log | Reports tasks (mỏng) |
| O | **Policies / rules engine** | Auto-assign, WIP limit, DoD | Rải rác, chưa domain |
| P | **Archive / transfer / templates** | Clone project, handoff | Transfer panel |

**Đề xuất:** Admin domain mới `Projects` (tách khỏi `Tasks` thuần ops), hoặc đổi `Tasks` → `Projects & Delivery` với sections rõ như bảng trên.

---

## 2. Luật lệ có thể cài — theo cấp

### 2.1 Cấp Org (template mặc định)

- Catalog Project Role + Delegation template (`product` / `outsourcing` / `startup` — đã có trong `projectRoleDefaults.js`)
- Status / priority / label mặc định
- Policy: project mới inherit template nào

### 2.2 Cấp Project

- Ai được tạo board / invite / archive project
- Visibility: private / org-visible
- Default board workflow
- WIP limit, required fields khi tạo task
- Definition of Done (checklist bắt buộc trước Done)
- Auto-suggest assignee theo Responsibility
- Retention / archive sau X ngày

### 2.3 Cấp Board / List

- Cột status map workflow
- Ai được move card vào cột nào (ví dụ chỉ QA → Done)
- WIP per column
- Default assignee / default Responsibility

### 2.4 Cấp Sprint / Milestone

- Ai được start / complete sprint
- Chỉ task thuộc sprint mới được Done trong cửa sổ sprint
- Capacity / commitment rules

### 2.5 Cấp Task / Card

- Required: assignee, estimate, Responsibility, due date
- Ai được đổi priority / reassign
- Subtask: chỉ assignee chính tạo?
- Comment / attach quyền
- Transition: từ status A → B cần role nào / field nào
- Block: không Done nếu checklist / review chưa xong

### 2.6 Cấp Subtask / Checklist (nếu có)

- Inherit quyền từ task cha hoặc override hẹp hơn

---

## 3. Chức năng quản lý theo từng mục

### A. Project identity

- CRUD project, mã (`VH-…`), loại (product / internal / client)
- Lifecycle: draft → active → on-hold → done → archived
- Owner, dates, description, linked org units (dept/team)
- Template khi tạo mới

### B. Membership & roles

- Add / remove member; gán **Project Role** (không Position)
- Role theo board (đã có “Project Role theo board” trong RBAC)
- Bulk invite; guest / external (nếu cần sau)

### C. Delegation

- Graph role→role + scope (`*`, `bug`, `deploy`…)
- Preview “user A có giao được cho B không?”
- Áp template org → override per project

### D. Boards

- Tạo / sửa / xóa board, list / column
- Views: board / backlog / list
- Watchers theo list

### E. Tasks

- CRUD, move, assign, labels, due, priority
- Parent / epic link, dependency (blocks)
- Suggest assignee by Responsibility
- Bulk edit / archive

### F. Workflow

- Định nghĩa status + allowed transitions
- Guard theo Project Role
- Automation nhẹ (ví dụ assign → In Progress)

### G. Sprints

- Create / start / complete; backlog pull
- Capacity view (optional)

### H. Briefs

- Brief ↔ project / board; version; approve

### I. Taxonomy delivery

- Issue types, labels, components
- Map type → default Responsibility

### O. Policies (admin cốt lõi còn thiếu)

- Form builder “rule”: when / if / then
- Presets: WIP, required fields, DoD, reassign lock

### P. Governance

- Transfer ownership, export, soft-delete
- Audit log thay đổi role / policy / task nhạy cảm

---

## 4. Ma trận quyền theo Project Role × cấp

Gợi ý mặc định bám catalog Atrium (`project_manager` … `watcher`).

Ký hiệu: `R` = đọc, `W` = ghi, `A` = approve/admin cấp đó, `—` = không.

### 4.1 Cấp Project / Board

| Quyền | PM | Tech Lead | Architect | Senior Dev | Dev / Junior / Intern | QA / Tester | Reviewer | Release Mgr | Watcher |
|--------|:--:|:---------:|:---------:|:----------:|:---------------------:|:-----------:|:--------:|:-----------:|:-------:|
| Xem project/board | R | R | R | R | R | R | R | R | R |
| Sửa settings project | A | — | — | — | — | — | — | — | — |
| Quản lý members / roles | A | W* | — | — | — | — | — | — | — |
| Sửa Delegation | A | W* | — | — | — | — | — | — | — |
| Tạo/sửa board & columns | A | W | — | — | — | — | — | — | — |
| Quản lý sprint | A | W | — | — | — | — | — | W | — |
| Sửa workflow / policies | A | W* | — | — | — | — | — | — | — |
| Archive / transfer project | A | — | — | — | — | — | — | — | — |
| Export | A | R | R | R | — | R | — | R | — |

\*Tech Lead chỉ khi PM ủy quyền hoặc policy project cho phép.

### 4.2 Cấp Task (và gắn Delegation)

| Quyền | PM | TL / Architect | Senior | Dev/Jr/Intern | QA/Tester | Reviewer | Release | Watcher |
|--------|:--:|:--------------:|:------:|:-------------:|:---------:|:--------:|:-------:|:-------:|
| Tạo task | ✓ | ✓ | ✓ | ✓* | ✓ | — | ✓ | — |
| Sửa task mình | ✓ | ✓ | ✓ | ✓ | ✓ | comment | ✓ | — |
| Sửa mọi task | ✓ | ✓ | limited | — | bug fields | — | deploy fields | — |
| Assign (theo Delegation + canAssign) | ✓ | ✓ | ✓ | — | bug→dev | — | deploy | — |
| Đổi status theo workflow | ✓ | ✓ | ✓ | own | QA columns | review | release cols | — |
| Comment / attach | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | R |
| Xóa / archive task | ✓ | ✓ | — | — | — | — | — | — |

\*Intern có thể chỉ tạo subtask / cần approve.

### 4.3 Quy tắc chồng lớp (khi implement)

1. **System Permission** (RBAC org) quyết định vào được Admin / API hay không.
2. **Project Membership + Project Role** quyết định trong project.
3. **Delegation + canAssign** quyết định **giao việc**, không thay permission CRUD.
4. **Responsibility** chỉ ảnh hưởng **gợi ý**, không mở quyền.
5. Policy cấp thấp hơn **không nới** quyền cấp cao hơn (chỉ thắt thêm).

---

## 5. Gợi ý cấu trúc Admin domain `Projects`

```
Projects
├─ Overview / danh sách project
├─ Settings (identity, lifecycle, visibility)
├─ Members & Project Roles
├─ Delegation
├─ Boards & Workflow
├─ Sprints
├─ Policies & rules          ← mục còn thiếu rõ nhất
├─ Briefs
├─ Taxonomy (types/labels)
└─ Audit / Transfer / Templates
```

`Tasks` Admin có thể thu hẹp thành **ops trên work item** (manage, export, labels nhanh); governance project chuyển sang domain này.

---

## 6. Ưu tiên triển khai (gợi ý pha)

| Pha | Nội dung | Trạng thái |
|-----|----------|------------|
| 1 | Domain shell `Projects & Delivery` + Settings + Members UX + redirect `/admin/tasks` | **Done** (2026-07-23) — `/app/admin/projects`, PATCH board identity, AdminUserPicker Members |
| 2 | **Policies** (required fields, WIP, transition guards) | Pending (nav stub) |
| 3 | **Permission matrix** gắn Project Role (thay ad-hoc) | Pending |
| 4 | Sprint / reports / integrations polish | Sprint UI đã có; reports/integrations pending |

**Pha 1 done criteria:** Admin IA khớp §5; Settings sửa `title`/`projectCode`/`description`/`dueDate`/`visibility`; Members không nhập ObjectId; legacy `/app/admin/tasks/*` → `/app/admin/projects/*`.

---

## 7. Catalog Project Role mặc định (tham chiếu)

Từ `DEFAULT_PROJECT_ROLE_KEYS` / `DEFAULT_PROJECT_ROLES`:

| Key | Label | canAssign (mặc định) |
|-----|-------|----------------------|
| `project_manager` | Project Manager | true |
| `tech_lead` | Tech Lead | true |
| `architect` | Architect | true |
| `senior_developer` | Senior Developer | true |
| `developer` | Developer | false |
| `junior` | Junior | false |
| `intern` | Intern | false |
| `qa` | QA | true |
| `tester` | Tester | true |
| `reviewer` | Reviewer | false |
| `release_manager` | Release Manager | true |
| `watcher` | Watcher | false |

Delegation templates sẵn có: `product`, `outsourcing`, `startup`.

---

## Placement / dual-source (org)

Xem [`docs/placement-ssot.md`](./placement-ssot.md) — People Graph `members[]` là SSOT “đã xếp phòng”; TaskBoardMember vs ProjectMembership vẫn là nợ riêng.

---

*Cập nhật: 2026-07-23 — Pha 1 domain shell đã implement; Policies để Pha 2; placement SSOT org.*
