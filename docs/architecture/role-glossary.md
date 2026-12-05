# Role glossary — ba bounded context

Tránh nhầm cùng từ “Role” giữa các service. **Không** gộp vào một database.

| Tên chuẩn | Service owner | Model / khái niệm | Ý nghĩa |
|-----------|---------------|-------------------|---------|
| **Org membership role** | organization-service | `Membership.role` (`owner`/`admin`/`member`/…) | Vai trò thành viên trong org |
| **Org role catalog** | organization-service | `OrgRoleCatalog` | Catalog chức danh / nhãn HR-org (master data) |
| **Permission role (RBAC)** | role-permission-service | `Role`, `UserRole`, permission groups | Quyết định *được phép làm gì* (PDP) |
| **Project role** | project-service | `ProjectRole`, board/project member roles | Vai trò giao việc trong dự án |

## Quy tắc PR

Khi sửa “Role”, PR phải ghi rõ context: `org | rbac | project`.

## Scale path

Facts ở Org/Project; projection + cache authorize ở role-permission (ADR-002). Không chuyển ownership DB sang một “God Role Service”.
