# STEP 0 — RAG HOW closed-board audit (read-only)

Date: 2026-11-06  
Scope: Historical Project Experience / `employee_history`  
Code changes in this step: **none**

## Checklist

| Item | Finding | Severity |
|------|---------|----------|
| `employee_history` in `VECTOR_DOC_TYPES` | **Yes** — [catalogSchemas.js](../../services/ai-project-planning-service/src/knowledge/catalogSchemas.js) includes `employee_history`; `validateVectorDocument` allows embed | OK (P0 clear) |
| Keyword + vector tenant/snapshot scope | Keyword: `retrieveKeyword` → `filterDocsByScope` + `filterDocsForGenerate`. Qdrant payload has `snapshotId`/`tenantId`/`projectId`. | OK; history metadata still thin |
| `fieldProjection` history fields | Forwards `role`, `domain`, `months`, `projectName`, `work`, `year`, `technologies`, `summary`, `source` — **not** `status` | Gap P1 |
| Corpus `employee_history` text | Only `role + domain + months` — drops projectName/work/tech | Gap P0 (product) |
| Corpus metadata | `metaBase({ spanId })` + origin `SYSTEM` + approval `DRAFT` always — no role/tech/domain arrays, no PE status, no `corpusVersion`/`empKey` | Gap P0/P1 |
| Ingest `contentHash` / idempotency | `computeDocumentContentHash` + skip if prior hash match in [ingestSnapshotToQdrant.js](../../services/ai-project-planning-service/src/retrieval/ingestSnapshotToQdrant.js) | OK |
| Context budget | `formatRetrievedContext`: maxItems=6, maxChars=900, snippetMax=200 | OK; enrich must cap text ≤280 |
| Intent map | `history_snippet` → `employee_history` only; no role/tech/domain logical intents | Gap P1 |
| Authority vs relevance | `filterDocsForGenerate` drops rejected/superseded; **keeps draft**; no verified-only path for planning evidence | Gap P1 |
| Required inputs vs topK | `bindRequiredInputs` exists — history must stay supplementary | OK (guard in tests) |
| PE close path `domain` | Not set in `boardCloseExperience` | Gap STEP 1 |
| PE `work` | Fact line with done/total + due — progress KPI, not specialty | Gap STEP 1 |
| Quality summary in embed | Not in corpus today (good); must stay out of text after enrich | Guard |
| Isolation tests | No fixture asserting cross-tenant drop for history | Gap STEP 3/4 |
| Retrieval eval fixtures | None for history Precision@K | Gap STEP 4 |

## P0 (must before merge feature)

1. Enrich PE: domain from real project field only; specialty `work` (no done/total).
2. Enrich corpus text + structured metadata; assert vector allowlist still passes.
3. Forward PE `status` → SNAP → approvalStatus (verified→approved, suggested→draft).

## P1

1. Logical intents `role_experience` / `technology_experience` / `domain_experience`.
2. Provenance filter for planning evidence (approved only).
3. Context dedupe by `empKey`.
4. Ingest payload forward new metadata fields.
5. Retrieval fixtures + isolation.

## P2

- Quality signals in PE remain structured-only; never default ranking.
- Production backfill out of scope.

## Non-negotiable (confirmed)

- No new collection / `employee_history_rich`
- No Closure Report index
- WHAT excludes `employee_history`
- Soft-cap ≤ 0.1
- No live UserProfile at retrieve
