# ADR 0004 — Authz Contract Wave B (Permission AND Scope)

**Status:** Accepted  
**Date:** 2026-09-15

## Context

Atrium had multiple authorization sources for similar questions (Gateway→RPS, org `task-workspace-scope`, Project Role matrix, FE hints). In particular `project.project.create` existed in the RBAC V2 catalog but `POST /projects` only evaluated org `canCreateTaskInScope`, and the Create Project UI reused `canCreateTask`.

## Decision

### Create Project (Strict AND + migration)

```
ALLOW CreateProject =
  Authenticated
  AND master grant project.project.create
  AND canCreateProject (org scope / placement)
```

If the actor has org scope `canCreateProject` but lacks the grant, an **idempotent migration** binds a Permission Group pack that includes `project.project.create` (typically `project_admin`), then re-checks. Fail-closed if still missing. No OR / fail-open.

### Terminology (dimensions)

| Concept | Answers | Not |
|---------|---------|-----|
| **Permission** | WHAT action? | |
| **Permission Group (template)** | Which grant set? (named like roles; still a grant pack) | Not Org Role / Membership |
| **Membership.role** | **Account role** in org: `owner\|admin\|hr\|member` | **Not** Org Role catalog |
| **Org Role** | People Graph catalog / assignment | Not Membership |
| **Position** | HR placement fact | Not permission |
| **Project Role** | Role **inside a project** → project permission matrix | Not global PG at runtime |
| **Scope** | WHERE (visibility, dept/team/div ids) | Not a substitute for Permission |
| **FE capabilities** | UI hint only | Not security |

### Org scope service

Organization-service exposes **facts + named capability flags** (`canCreateTask`, `canCreateProject`, `scopeType`/`scopeIds`). It does not replace RPS for WHAT.

### Gateway

Routes that skip coarse RPS are **`downstream_authorized`** (project-service must enforce). Do not treat “bypass” as “no authz”.

### Project-scoped routes

Every `/api/projects/:projectId/*` user request MUST pass mandatory project authorization middleware (fail-closed).

## Consequences

- Catalog key `project.project.create` is evaluated at runtime for create.
- FE Create Project uses `capabilities.project.create` / `canCreateProject`, never `canCreateTask`.
- Follow-up (out of Wave B): deeper SoD for `organization_admin`; central policy engine; full FE capabilities migration.
