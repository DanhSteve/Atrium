# AI Project — tài liệu

**Sản phẩm:** AI Project — Two-Phase Human-in-the-Loop Planning (WHAT → Gate 1 → HOW → Gate 2).

## Sơ đồ quy trình hoạt động

![Sơ đồ quy trình hoạt động AI Project — LangGraph, Two-phase HITL](./diagrams/ai-operating-flow.jpg)

Kiến trúc đề xuất: vòng đời nghiệp vụ, LangGraph runtime WHAT/HOW (kể cả subgraph), Hybrid RAG, độ tin cậy và cổng duyệt / materialize. Chi tiết as-is nằm ở các doc bên dưới và poster SVG [`diagrams/00-overview-poster.svg`](./diagrams/00-overview-poster.svg).

| Doc | Nội dung |
|-----|----------|
| **[langgraph-pipeline-presentation.md](./langgraph-pipeline-presentation.md)** | **Trình bày pipeline:** Overview → Architecture → Core Components → HITL/Retry → Demo happy/edge → Eval |
| **[what-how-io-tools-llm.md](./what-how-io-tools-llm.md)** | **SoT as-is:** cơ chế; I/O WHAT/HOW; exception; **§5 LangGraph** (node/edge/state/checkpointer; **§5.8 Send fan-out/fan-in**) |
| [ARCHITECTURE.md](../ARCHITECTURE.md) (mục AI Project) | Vị trí service trong hệ thống |
| `services/ai-project-planning-service/REVIEW_GATES.md` | Gate implement bước Build Spec |

**Runtime ownership:** LLM / LangGraph / tools sống trong `ai-project-planning-service`. `project-service` = pack domain, Gate HTTP, materialize, start-run **202** qua S2S.
