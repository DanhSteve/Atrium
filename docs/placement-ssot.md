# Placement SSOT — dual-source audit

**Quyết định:** People Graph `Department.members` / `Team.members` là SSOT cho nghĩa “đã xếp phòng/nhóm” (Admin list + `memberReady` / shell `scope`).

RBAC hierarchy roles `dep_*` / `team_*` là **mirror** (dual-write khi gán/gỡ members) phục vụ channel ACL / `membershipPlacementSync` (roles → members).

Feature flag rollback: `STRUCTURE_MEMBERS_IN_SHELL_SCOPE=0` tắt merge members vào shell scope (display helper vẫn dùng members).

## Dual-source matrix

| Cặp | Mức | Trạng thái |
|-----|-----|------------|
| Admin cột phòng ban vs `memberReady` | Critical | **Fixed** — cùng helper `structurePlacement` + shell merge members |
| Gỡ `members[]` vs role `dep_` còn → sync kéo lại | Critical | **Fixed** — dual-write revoke trên departmentMembership / team members update |
| `Department.head` vs `OrgRoleAssignment.department_manager` | OK intentional | Mirror leadership — không đổi |
| TaskBoardMember vs ProjectMembership | Medium | Nợ — không migrate trong PR này |
| Channel ACL side-door `scoped*` từ kênh visible | Medium | Document only — không đổi hành vi |
| Membership.department / team fields | Low | Dead trên model Membership; placement không đọc các field này |

## Code map

| Concern | Module |
|---------|--------|
| Resolve placement from members | `services/organization-service/src/services/structurePlacement.service.js` |
| Shell gate / scope | `orgShellData.service.js` → `buildAccessibleChannelData` |
| Admin list PHONG BAN | `memberController` → `attachPlacementFromStructure` |
| Dual-write dep_/team_ | `clients/hierarchyRoleAssign.client.js` + `departmentMembership.service.js` + `hierarchyController.updateTeamByHierarchy` |

## Smoke checklist

1. User chỉ trong `Department.members` (không role `dep_`) → reload org → hết popup “chưa đủ điều kiện”.
2. Gỡ user khỏi members → role `Phòng ban: … · dep_*` bị revoke; sync không kéo lại vào members.
3. Assign Org / Dept Members user mới → Admin list có phòng + vào org được.
4. User có Trưởng phòng (RBAC) vẫn vào được (regression).
