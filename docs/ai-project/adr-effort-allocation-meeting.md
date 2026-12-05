# ADR: Effort, Allocation & Meeting

**Status:** Accepted (design SoT)  
**Date:** 2026-10-12  
**Scope:** project-service AllocationEngine + MeetingPlan/Event; AI HOW hydrate only

## Context

As-is: effort heuristic hardcode; `meetingHoursByUserDay` aliases booked Planned Allocation %; no MeetingPlan. PM needs forecast meeting effort in Planning without creating all calendar events.

## Decision

1. **MeetingPlan** — demand hours by week/role|user (entity, versioned).  
2. **MeetingEvent** — concrete schedule; internal status ≠ customer exchange status.  
3. **ExternalParticipant** — no Atrium account; excluded from capacity.  
4. **AllocationEngine** — \(Alloc_W = D_W / A_W\); meeting demand only in numerator.  
5. **Commitment %** (`ProjectMember.allocations`) ⊥ **workload %** (engine).  
6. **Dedup:** `forecastDemandMeet = unallocatedForecast + scheduledHours`.  
7. **Config:** org EffortEstimationConfig Draft/Published/Archived; baseline snapshot freezes Plan.  
8. **AI:** propose Plan after Gate 2 path; never auto-confirm customer meetings.

## Capacity (MVP)

- \(G_W\): working calendar + holidays (org TZ).  
- \(U_W\): MVP holidays only; `ptoExcluded: true` in `calculationBasis`.  
- Never use ProjectMember.`leaveDate` as PTO.

## Lifecycle

| Phase | Meeting |
|-------|---------|
| `requirement_analysis` | Optional BA/PO workshop effort; no Gate 1 block |
| `delivery_planning` | MeetingPlan required for quality allocation; Event optional |
| Baseline / Gate 2 | Snapshot Plan; AI materialize after approve |
| `development`+ | Event CRUD, soft warn exceed/conflict |

## Locked micro-rules

- Cross-week event → entire duration on **startAt weekKey** (org TZ).  
- Cancel (still need) → default return forecast.  
- Exceed plan → soft warn; suggest change control if >20% week plan.  
- Feature flag: `MEETING_ALLOCATION_V1` (default on when shipped).

## Consequences

- New models in project-service; AI reads via snapshot/toolData.  
- Deprecate semantic alias `meetingHoursByUserDay` = booked (dual-read one wave).
