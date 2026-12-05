# Phase Gate Sign-off — TEMPLATE

> Copy file này thành `docs/phase-gate-YYYY-MM-DD-<gate-id>.md` (ví dụ `g3`, `g4`).  
> **Không** ghi secrets, password, token, hay nội dung `.env`.

## Metadata

| Field | Value |
|-------|-------|
| Gate ID | G3 / G4 / … |
| Date (UTC) | YYYY-MM-DD |
| Environment | staging / production / **1-node-dev** |
| Plan gate | link tới `.cursor/plans/phase-gates/gates/gate-*.plan.md` |
| Approver | name / role |

## Result

- [ ] **PASS**
- [ ] **PASS with conditions** (list below)
- [ ] **FAIL**
- [ ] **WAIVE** (Dev lead + ticket + ETA)

## Plan completion matrix

| Plan | Status | Notes |
|------|--------|-------|
| | done / waived / n/a | |

## Validation commands run

```bash
# paste commands — no secrets
```

| Check | Result |
|-------|--------|
| | pass / fail |

## Bug triage

| ID | Severity | Summary | Status |
|----|----------|---------|--------|
| | P0/P1/P2 | | open / waived / fixed |

## WAIVE items (if any)

| Item | Reason | Ticket | ETA |
|------|--------|--------|-----|
| managed Redis/Rabbit | 1-node dev cap | — | khi có VPS |
| gateway 3+ / multi-node voice | insufficient resources | — | VPS |
| CF origin lockdown | Windows Desktop | — | VPS |

## Regression notes

- Phase trước (P2/P3/…): …
- Infra stateful: …

## Decision

**Approved to start next phase:** yes / no

**Next phase folder:** link master index

## Sign-off checklist

- [ ] Validation script/checklist executed on real Swarm (not code-only)
- [ ] No open P0 bugs (or waived with ticket)
- [ ] Baseline doc updated (`docs/ha-baseline-*`)
- [ ] Rollback path documented if partial cutover

---

*Generated from [docs/phase-gate-TEMPLATE.md](./phase-gate-TEMPLATE.md)*
