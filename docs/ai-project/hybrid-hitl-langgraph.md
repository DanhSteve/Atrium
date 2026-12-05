# Hybrid HITL + LangGraph (SoT)

Kiến trúc đã chốt: LangGraph điều phối **trong một phase**; Gate 1/2 pháp lý vẫn **HTTP trên project-service** + stamp Mongo Pack. **Không dùng Postgres** cho checkpointer.

## Ba lớp SoT

| Lớp | SoT | Không phải |
|-----|-----|------------|
| **In-run agent** (clarify / edit draft trong phase) | LangGraph checkpointer (**Redis + RedisJSON**) | Mongo “đã duyệt Gate” |
| **Governance Gate 1 & 2** | Mongo Pack stamp qua `project-service` (HTTP + JWT + SoD) | `interrupt()` / checkpointer |
| **Artifact** (SRS, WBS, tool results) | Mongo Pack | Graph state (chỉ `packId`, `runId`, `revisionId`, summary) |

### RULE-H1 … H4

- **RULE-H1:** Gate stamp Pack = quyết định pháp lý duy nhất.
- **RULE-H2:** LangGraph `interrupt()` không tạo baseline SRS / kế hoạch.
- **RULE-H3:** Một phase = một graph thread (WHAT và HOW tách; không treo WHAT→HOW nhiều ngày).
- **RULE-H4:** Graph state không chứa full SRS/WBS blob.

## Hai kênh HITL

| Kênh | Cơ chế | Ví dụ |
|------|--------|--------|
| **In-run** | `interrupt()` + checkpointer bền | Hỏi làm rõ (`clarify`), chỉnh draft cục bộ (`edit_draft`) |
| **Governance Gate** | HTTP `project-service` | Gate 1 BA→PO; Gate 2 PM→PO |

`AGENT_CORE_HITL_INTERRUPT=1` chỉ bật **in-run**. Tắt mặc định (`0`). Không dùng flag này để thay Gate stamp.

## Sequence (authz)

```mermaid
sequenceDiagram
  participant FE as Browser_FE
  participant GW as api_gateway
  participant PS as project_service
  participant AI as ai_project_planning_service
  participant CP as Redis_RedisJSON
  participant DB as Mongo_Pack

  Note over FE,DB: In-run resume
  FE->>GW: JWT + resume_in_run
  GW->>PS: forward user
  PS->>PS: RBAC SoD pack/run bind
  PS->>AI: S2S internal token resume
  AI->>CP: Command resume thread
  AI-->>PS: 202 run status
  PS-->>FE: pack/run view

  Note over FE,DB: Gate 1 approve then HOW
  FE->>PS: POST approve pack
  PS->>DB: stamp Gate1 Pack
  Note over FE,PS: PM later starts HOW
  FE->>PS: POST phase-run phase=how
  PS->>PS: assert pack approved
  PS->>AI: S2S start phase_how
```

- Browser **không** gọi AI service trực tiếp.
- HOW chỉ start sau khi Pack đã `approved` / `project_linked` (`assertHowJobsRequireApprovedPack`).

## Reject matrix

| Nơi | Hành vi |
|-----|---------|
| Gate HTTP reject | Stamp/reject trên Pack; enqueue / chạy lại phase theo as-is |
| In-run reject / edit | `Command(resume)` → conditional edge **trong cùng** graph phase |

## Checkpointer (không Postgres)

- Production in-run HITL: **RedisSaver** khi Redis hỗ trợ **RedisJSON** (`JSON.SET`) — probe trong `langGraphCheckpointer.js`.
- Swarm `redis:7-alpine` thường **không** có RedisJSON → MemorySaver. Khi `AGENT_CORE_HITL_INTERRUPT=1`, service **fail-fast** nếu checkpointer = `memory` (tránh mất thread khi scale/restart).
- `AGENT_CORE_LG_MEMORY=1` ép MemorySaver — **không** dùng cùng lúc với in-run HITL production.
- Mitigation: image Redis Stack / module RedisJSON, hoặc giữ `AGENT_CORE_HITL_INTERRUPT=0`.

### Deploy tiện (Redis Stack riêng — không đụng Redis app)

App vẫn dùng `redis:7-alpine` / Sentinel. Checkpointer HITL dùng hostname `redis-lg`:

```bash
# Bật Stack + (tuỳ chọn) wire AI planning
bash devops/swarm/redis-stack-lg/deploy-redis-stack-lg.sh --wire

# Chỉ kiểm tra RedisJSON
bash devops/swarm/redis-stack-lg/deploy-redis-stack-lg.sh --status

# Tắt khi không demo HITL (thu gọn dung lượng)
bash devops/swarm/redis-stack-lg/deploy-redis-stack-lg.sh --down
```

Env: `LG_REDIS_URL=redis://redis-lg:6379` (ưu tiên hơn `REDIS_URL` trong `langGraphCheckpointer.js`).

## Liên quan code

- Primer / RULE-F2-03: Gate HTTP trên project-service.
- In-run kinds: `services/ai-project-planning-service/src/orchestration/hitlInterrupt.js`
- Checkpointer: `…/langGraphCheckpointer.js`
- S2S resume facade: `project-service` `action=resume_in_run` trên phase-run → `aiProjectPlanning.client.resumeRun`
