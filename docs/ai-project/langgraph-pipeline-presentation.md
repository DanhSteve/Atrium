# Trình bày Pipeline AI — LangGraph Two-Phase HITL Planning

> **Mục đích:** Tài liệu thuyết trình kiến trúc Agent Core (as-is).  
> **Sản phẩm:** Atrium AI Project — pha **WHAT** (làm rõ yêu cầu) → **Gate 1** → pha **HOW** (lập kế hoạch) → **Gate 2**.  
> **Chi tiết kỹ thuật (tên biến / code):** [what-how-io-tools-llm.md](./what-how-io-tools-llm.md) · HITL: [hybrid-hitl-langgraph.md](./hybrid-hitl-langgraph.md).  
> **Ownership:** AI planning service = LangGraph / LLM / tools; project service = Pack, Gate HTTP, materialize.

**Quy ước thuật ngữ:** giữ nguyên từ công nghệ quen thuộc (`loop`, `state`, `node`, `edge`, `interrupt`, `fan-out`…). Chỉ diễn giải **chức năng** cho tên node/biến nội bộ (ví dụ “Agent chọn bước tiếp” thay vì tên hàm trong code).

---

## 1. Tổng quan & Mục tiêu (Overview & Objective)

### 1.1 Vấn đề / Yêu cầu (Problem Statement)

Atrium cần một **trợ lý lập kế hoạch dự án có human-in-the-loop** (Two-Phase HITL Planning):

| Pha | Nhiệm vụ nghiệp vụ | Ai tham gia |
|-----|-------------------|-------------|
| **WHAT** | Từ intake/snapshot đã freeze → sinh đề xuất kiểu SRS: mục tiêu kinh doanh, business rules, NFR, scope, BPM, actors, **FR**, use case, data entities | BA phân tích → PO duyệt Gate 1 |
| **HOW** | Từ backlog đã duyệt Gate 1 → WBS, dependency, risk, quality plan, schedule & assignment → **execution plan** hoàn chỉnh | PM lập kế hoạch → PO duyệt Gate 2 |

Đây **không** phải chatbot chat tự do: mỗi phase là **background job** (client nhận ACK ngay, không await LLM trên một request). Output là **artifact có schema** gắn Pack; materialize task nằm **sau** graph.

### 1.2 Mục tiêu (Goal)

| Mục tiêu | Kết quả mong muốn |
|----------|-------------------|
| Sinh artifact có cấu trúc, đã validate | Mục SRS có mã (BG/BR/FR/…); WBS & tasks; analyses; feasibility signal |
| Xử lý luồng phức tạp | Agent chọn bước tiếp; **fan-out** nhiều tools; hard/soft dependency; **enrich loop** khi thiếu; **retry** khi lỗi |
| Tách **AI compute** khỏi **quyết định pháp lý** | Graph chỉ đề xuất; BA/PM/PO stamp Gate trên Pack qua HTTP (SoD) |
| Dừng an toàn khi thiếu / lỗi / hết **budget** | Emit “đủ lên Gate” **hoặc** “incomplete + stop reason” rõ |
| Cho phép người can thiệp **in-run** khi cần | **Interrupt** chờ xác nhận (ví dụ WBS) — **khác** Gate approve |

### 1.3 Lý do chọn LangGraph (không dùng Chain tuần tự)

| Nhu cầu hệ thống | Chain tuần tự thuần | LangGraph |
|------------------|---------------------|-----------|
| **Loop** — agent chọn tool đến khi đủ catalog artifact | Khó biểu diễn loop + stop condition | Loop: chọn bước → chạy tools → chọn lại |
| **State** — working pack, messages agent, tool log, budget | State thường “điểm đến điểm” | Shared **state** giữa các **node**, merge an toàn khi parallel |
| **Conditional branch** — đủ thì emit ready; thiếu thì enrich; lỗi thì incomplete | if/else rải ngoài framework | **Conditional edges** gắn tên bước rõ |
| **Fan-out** nhiều tools trong một bước | Phải tự viết orchestration | **Send** map-reduce trong một **super-step** |
| **Subgraph** — mỗi section SRS: fact → propose LLM → accept | Chain phẳng khó tái sử dụng | Compiled **subgraph** (Pattern B) |
| **Persistence + HITL in-run** | Không có chuẩn thread/checkpoint | **Checkpointer** theo thread = mã lần chạy + **interrupt/resume** |
| **Budget / recursion guard** | Tự viết | Giới hạn loop iterations, wall-clock, số tool calls, recursion limit |

**Tóm lại:** hệ thống cần **loop + state + conditional edges + fan-out + HITL** — đúng điểm mạnh của LangGraph so với Chain tuyến tính.

---

## 2. Thiết kế Kiến trúc Tổng quan (High-Level Architecture)

### 2.1 Ba lớp runtime

```text
Wizard UI (browser)
    → API Gateway (JWT)
        → Project service          # Pack, start background run, Gate stamp, merge callback
            → AI planning service  # Hydrate → LangGraph → callback
                → LLM (OpenAI-compatible / Ollama)
                → Graph checkpointer (Redis durable | in-memory)
```

| Lớp | Làm gì |
|-----|--------|
| **UI** | Wizard / HITL workspace; poll trạng thái run; Gate UI |
| **Project service** | Bind snapshot, theo dõi phase run, S2S start AI, merge callback vào Pack, Gate BA→PO / PM→PO |
| **AI planning service** | Hydrate context; chạy **graph** WHAT hoặc HOW; tools + LLM; **callback** kết quả |
| **LLM infra** | Endpoint model dùng chung |

**Nguyên tắc cứng:**

- User **không** await LLM trên một HTTP — start → ACK ngay, poll sau.
- **Trong một phase**, chỉ LangGraph điều phối (không còn JS loop song song với graph).
- **Gate 1 / 2 approve** = HTTP trên Pack — **không** stamp pháp lý bên trong graph.
- **In-run HITL** (ví dụ xác nhận WBS) = **interrupt/resume** graph — **khác** Gate approve.

### 2.2 Sơ đồ khối Graph

#### Parent orchestrator (chọn phase)

```mermaid
flowchart LR
  START --> RoutePhase{Chọn phase}
  RoutePhase -->|WHAT| What[Graph WHAT]
  RoutePhase -->|HOW| How[Graph HOW]
  What --> ProjectOut[Đóng gói output]
  How --> ProjectOut
  ProjectOut --> END
```

**Checkpointer** gắn ở **parent graph**. Phase **subgraph** không gắn checkpointer riêng — tránh lệch checkpoint.

#### Phase WHAT (tóm tắt)

```mermaid
flowchart TD
  START --> Prepare[Chuẩn bị corpus & budget]
  Prepare --> Select[Agent chọn bước / tool tiếp]
  Select -->|fan-out Send| Tools[Sinh section SRS / FR / plain tools]
  Select -->|Đủ catalog| MetaGate[Kiểm tra sẵn sàng Gate 1]
  Select -->|deadlock / hết budget| Incomplete[Emit incomplete]
  FR[Sinh FR] --> FrPin[Neo FR baseline]
  FrPin --> Select
  Tools --> Select
  MetaGate --> Score[Chấm completeness]
  Score -->|Thiếu + còn enrich budget| InjectGap[Inject gap → chọn lại]
  InjectGap --> Select
  Score -->|Đủ| Ready[Emit ready]
  Score -->|Hard fail / hết enrich| Incomplete
  Ready --> END
  Incomplete --> END
```

#### Phase HOW (tóm tắt)

```mermaid
flowchart TD
  START --> PrepareHow[Chuẩn bị context + catalog nhân sự]
  PrepareHow --> Select[Agent chọn bước / tool tiếp]
  Select -->|Send| Sec[Dependency / Risk / Quality]
  Select -->|Send| Plain[Sinh WBS / Schedule]
  Select -->|Đủ để finalize| Finalize[Ghép execution plan]
  Select -->|Chưa finalize| Assemble[Assemble & chấm completeness]
  Select -->|deadlock| Incomplete[Emit incomplete]
  Sec --> Select
  Plain --> WbsCp[Stamp WBS ± interrupt xác nhận]
  WbsCp --> Select
  Assemble --> Score[Chấm completeness]
  Score -->|Đủ| Finalize
  Score -->|Gap + còn budget| InjectGap[Inject gap → chọn lại]
  InjectGap --> Select
  Score -->|Không đủ| Incomplete
  Finalize --> Ready[Emit ready]
  Ready --> END
  Incomplete --> END
```

### 2.3 Workflow — Input → Nodes → Output

```mermaid
sequenceDiagram
  participant UI as UI
  participant PS as Project service
  participant APS as AI planning service
  participant LG as LangGraph

  UI->>PS: Start phase WHAT hoặc HOW
  PS->>PS: Ghi phase run pending + remote run id
  PS->>APS: S2S tạo run
  APS-->>PS: ACK + run id
  APS->>APS: Hydrate snapshot / Pack / tool data
  APS->>LG: Invoke parent → subgraph phase
  LG-->>APS: Working state + SRS proposal hoặc plan + stop reason
  APS->>PS: Result callback
  PS->>PS: Merge Pack + side effects sau Gate (nếu có)
  Note over UI,PS: Gate approve là HTTP flow riêng — BA/PM/PO
```

**Data path:**

1. **Input:** snapshot freeze + Pack + (HOW) catalog nhân sự / calendar.  
2. **Working state trong graph:** planning container đang merge; agent messages; tool execution log; output từng section.  
3. **Callback output:** payload ready hoặc incomplete → project service ghi Pack (planning, analyses, resource, phase run status).  
4. **Sau graph:** Gate UI → approve → materialize artifacts / plan khi đủ Gate 2.

### 2.4 Chi tiết từng bước trong sơ đồ (Input · Mục đích · Chức năng · Output)

> Đọc kèm sơ đồ §2.2: mỗi ô dưới đây = một **node** (hoặc nhóm node cùng vai trò).  
> **Input** = lấy dữ liệu từ đâu · **Mục đích** = vì sao có bước này · **Chức năng** = làm gì bên trong · **Output** = để lại gì cho bước sau.

#### A. Parent orchestrator

| Bước trên sơ đồ | Input (từ đâu) | Mục đích | Chức năng | Output |
|-----------------|----------------|----------|-----------|--------|
| **Chọn phase** | Lệnh start run: phase = WHAT hoặc HOW | Một entry point, hai pipeline | Router: nhánh WHAT hay HOW | Gọi đúng subgraph |
| **Graph WHAT / HOW** | Snapshot + Pack (+ tool data nếu HOW) đã hydrate | Chạy hết logic một phase | Invoke subgraph tương ứng | Working state + proposal/plan + stop reason |
| **Đóng gói output** | State sau subgraph | Chuẩn hóa payload callback | Project shared channels → output | Gói gửi project service |

---

#### B. Phase WHAT — từng ô trên sơ đồ

| Bước trên sơ đồ | Input (từ đâu) | Mục đích | Chức năng | Output |
|-----------------|----------------|----------|-----------|--------|
| **Chuẩn bị corpus & budget** | Snapshot freeze (intake/docs đã đóng băng), Pack hiện tại, locale/policy env | Không nhét cả snapshot thô vào LLM; có trần chi phí/thời gian trước khi loop | Rút **corpus** / context package (fragment whitelist); khởi tạo **budget** (số vòng, wall-clock, số tool calls) | State sẵn sàng để agent chọn bước |
| **Agent chọn bước / tool tiếp** | State messages + danh sách tool **eligible** (theo DAG cứng: UC/Data cần FR) + budget còn lại | Quyết định “làm gì tiếp” trong ReAct loop | LLM planner (hoặc fallback theo thứ tự eligible) sinh **tool calls**; cập nhật budget / stop reason | (a) **Send fan-out** tới workers, hoặc (b) đủ catalog → kiểm tra Gate 1, hoặc (c) deadlock/hết budget → emit incomplete |
| **Sinh section SRS** (BG, BR, NFR, Scope, BPM, Actors, UC, Data) | Xem bảng **B1** bên dưới | Sinh từng khối nội dung SRS có mã (BG/BR/…) | Subgraph Pattern B: fact → propose → accept (chi tiết **B2**) | Items ghi vào SRS proposal theo section; tool log success/fail |
| **Sinh FR** | Xem **ví dụ sâu §2.4-C** | Biến yêu cầu khách → Functional Requirements + backlog cho Gate 1 / HOW | Subgraph nhiều bước (CR→FR, epic, integrity) | FR items + backlog structure + integrity/ambiguity gates |
| **Neo FR baseline** | Kết quả vừa sinh từ Sinh FR | Chốt phiên bản FR làm mốc (baseline) trước khi làm UC/Data hoặc lên Gate | Deterministic: stamp revision + **auto-pin** — **không** interrupt người mặc định | FR baseline trên planning revision; quay lại agent chọn bước |
| **Kiểm tra sẵn sàng Gate 1** | Catalog section + tool log + SRS proposal | Biết đã đủ điều kiện đưa Pack lên cổng BA→PO chưa | Check **không LLM** (`readyForGate1`) | Cờ sẵn sàng → sang chấm completeness |
| **Chấm completeness** | Artifact đã có + gap report + budget enrich còn lại | Quyết định emit / bổ sung / dừng thiếu | Score “đủ / thiếu”; xét hard fail & enrich ceiling | Nhánh: emit ready · inject gap · emit incomplete |
| **Inject gap → chọn lại** | Danh sách phần còn thiếu (gap) | **Enrich loop**: cho agent cơ hội bổ sung trước khi bỏ cuộc | Ghi message gap vào hội thoại agent; tăng bộ đếm enrich | Quay **Agent chọn bước** với gợi ý thiếu gì |
| **Emit ready** | Completeness ready + không hard stop | Kết thúc WHAT thành công để lên Gate 1 | Tính feasibility; đóng payload callback | Pack nhận SRS proposal đủ; stop reason hoàn thành |
| **Emit incomplete** | Deadlock / hết budget / hard fail / hết enrich | Kết thúc an toàn, không treo loop | Đóng payload kèm stop reason & phần đã có | Pack nhận trạng thái incomplete; UI/ops biết vì sao dừng |

##### B1. Từng loại “Sinh section SRS” — input & mục đích

| Section | Input chính (sinh từ đâu) | Mục đích nghiệp vụ | Output |
|---------|---------------------------|--------------------|--------|
| **Business goals (BG)** | Customer Raw / corpus: khách muốn gì | Mục tiêu kinh doanh của dự án | Danh sách BG |
| **Business rules (BR)** | Raw + tín hiệu FR (nếu đã có) | Quy tắc nghiệp vụ ràng buộc hệ thống | Danh sách BR |
| **NFR** | Raw + brief FR | Phi chức năng: hiệu năng, bảo mật… | Danh sách NFR |
| **Scope** | Raw (+ extract deterministic theo policy) | In-scope / out-of-scope | Mục scope |
| **BPM** | Raw + brief FR (có thể grounded-first, ít LLM) | Quy trình nghiệp vụ | Processes |
| **Actors** | Raw (LLM hoặc deterministic-from-raw) | Vai trò / actor hệ thống | Actors |
| **Use cases (UC)** | **Bắt buộc có FR** + FR understanding + proposal | Kịch bản sử dụng gắn FR | UC gắn FR |
| **Data entities** | **Bắt buộc có FR** + FR + raw | Thực thể miền dữ liệu | Entities |

##### B2. Bên trong mỗi section (trừ FR) — 3 bước Pattern B

```text
fact (chuẩn bị) → propose (LLM, nếu cần) → accept (validate & ghi)
```

| Micro-bước | Input | Mục đích | Chức năng | Output |
|------------|-------|----------|-----------|--------|
| **fact / prepare** | Pack, snapshot, SRS đã có, context package, policy | Quyết định có cần LLM không; đóng gói đúng evidence | Không LLM: nếu sheet đã có / LLM off / grounded-first… → trả sẵn `result`; không thì dựng prompt bundle | `prepared` (mode = llm \| result) |
| **propose** | Prompt bundle từ fact | Sinh JSON thô cho section | Gọi LLM (chỉ khi mode = llm) | JSON đề xuất |
| **accept** | prepared + proposed | Đảm bảo schema & ghi nhận chính thức | Validate, normalize, stamp vào SRS proposal | Items chuẩn trong `srsProposal.generated.<section>` |

---

#### C. Ví dụ sâu — “Sinh FR” là gì?

**Sinh FR** = pipeline biến **yêu cầu / mô tả của khách (Customer Requirements — CR)** trong snapshot/Pack thành **Functional Requirements (FR)** có cấu trúc, rồi nhóm thành epic/backlog để Gate 1 duyệt và HOW dựng WBS.

```mermaid
flowchart LR
  CR[CR / raw trong snapshot-Pack] --> Facts[Chuẩn bị facts]
  Facts --> ProposeFR[LLM: CR → FR candidates]
  ProposeFR --> RAG[RAG bổ sung corpus — optional]
  RAG --> Epics[LLM: gán FR → epic]
  Epics --> Backlog[Deterministic: backlog structure]
  Backlog --> Gates[Integrity + ambiguity gates]
  Gates --> Out[FR + backlog + gates]
```

| Micro-bước trong Sinh FR | Input (sinh từ đâu) | Mục đích | Chức năng | Output |
|--------------------------|---------------------|----------|-----------|--------|
| **Chuẩn bị facts / requirement analysis** | Snapshot + Pack (intake, raw sheets, ngữ cảnh đã hydrate) | Có tín hiệu sạch trước khi nhờ LLM | Chủ yếu **deterministic**: cắt/ghép fragment phân tích | Fragments / tín hiệu cho propose |
| **Propose FR từ CR (LLM)** | Customer requirements / CR slices + context | Biến “khách nói gì” → danh sách FR ứng viên | LLM đề xuất Functional Requirements | FR candidates |
| **RAG / assemble context (optional)** | Query gắn task FR + corpus đã index | Giảm ảo giác khi có tài liệu | Retrieval chunks bổ sung prompt | Context giàu hơn cho bước LLM |
| **Gán epic (LLM)** | Danh sách FR vừa có | Nhóm FR thành epic (Story ≠ FR) | LLM assign epic | FR kèm epic |
| **Build backlog structure** | FR + epics | SoT cho Gate 1 và HOW WBS đọc **stories** | Deterministic: dựng cấu trúc backlog | `backlogStructure` |
| **Integrity / ambiguity gates** | Đồ thị quan hệ giữa các FR | Chặn lỗi cấu trúc; ghi nhận mơ hồ mềm | Deterministic: circular / missing target = hard; ambiguity = soft | `requirementIntegrityGate`, `conflictAmbiguityGate` |

**Sau Sinh FR trên sơ đồ WHAT:** luôn qua **Neo FR baseline** (stamp + auto-pin) rồi mới quay agent chọn bước — UC/Data mới **eligible**.

**Tóm một câu khi thuyết trình:**  
*“Sinh FR lấy CR/raw từ snapshot & Pack → LLM đề xuất FR → gắn epic → dựng backlog → kiểm tra toàn vẹn → neo baseline; đó là xương sống để Use Case, Data và sau này WBS HOW bám vào.”*

---

#### D. Phase HOW — từng ô trên sơ đồ

| Bước trên sơ đồ | Input (từ đâu) | Mục đích | Chức năng | Output |
|-----------------|----------------|----------|-----------|--------|
| **Chuẩn bị context + catalog nhân sự** | Pack đã Gate 1 (approved backlog/stories), snapshot bind, **tool data** employees/calendar | Đủ ngữ cảnh lập kế hoạch & phân công | Build context package; nạp catalog nhân sự | State sẵn cho agent chọn bước HOW |
| **Agent chọn bước / tool tiếp** | Messages + tools **eligible** theo soft DAG + budget | Chọn bước HOW đúng thứ tự phụ thuộc mềm | LLM planner chỉ bind tool đủ điều kiện (WBS trước → Dependency → …) | Send tới sec/plain, hoặc finalize / assemble / incomplete |
| **Dependency / Risk / Quality** | Xem bảng **D1** | Sinh analyses / quality plan phục vụ lịch & Gate 2 | Section subgraph: semantic → fact → propose (LLM) → accept | Ghi `analyses.*` / `planning.qualityPlan` |
| **Sinh WBS / Schedule** | Xem **D1** | Cây việc + lịch & phân công | Plain tools: WBS LLM; Schedule = matching + CPM (+ sprint LLM) | `planning.tasks/wbs`, `resource.*` |
| **Stamp WBS ± interrupt xác nhận** | Kết quả vừa chạy plain (thường sau WBS) | Chốt phiên bản WBS; tùy cấu hình chờ người | Luôn stamp revision; optional **interrupt** `wbs_confirm` rồi **resume** | WBS version ổn định; quay agent chọn bước |
| **Assemble & chấm completeness** | Tool log + artifact HOW đã có | Khi chưa finalize: biết còn thiếu gì | Score completeness HOW | Nhánh finalize / inject gap / incomplete |
| **Inject gap → chọn lại** | Gap report HOW | Enrich loop giống WHAT | Nhắc thiếu → agent chọn lại | Quay select với gợi ý |
| **Ghép execution plan (Finalize)** | Container sau các sec bắt buộc (WBS, dep, …) | Có bản kế hoạch thực thi thống nhất để lên Gate 2 | **Deterministic, không LLM**: lắp execution plan + plan manifest | `executionPlan`, `planManifest`, plan summary |
| **Emit ready / incomplete** | Completeness / stop reason | Đóng phase HOW | Payload callback + feasibility (Gate 2 soft/hard signals) | Pack nhận plan đủ hoặc incomplete |

##### D1. Từng tool HOW — input & mục đích

| Tool / ô | Input (sinh từ đâu) | Mục đích | Output chính |
|----------|---------------------|----------|--------------|
| **Sinh WBS** | Stories / **approved backlog** sau Gate 1; Pack; tool data | Story → cây Task (WBS) | `planning.tasks[]`, `planning.wbs` |
| **Dependency** | Tasks WBS + FR brief + evidence allow-list + wbs version | Cạnh phụ thuộc FS; biết đã schedule-ready chưa | `analyses.dependency` (edges, scheduleReady, …) |
| **Risk** | Upstream dependency + FR brief | Rủi ro, mức độ, câu hỏi mở | `analyses.risk` |
| **Quality** | WBS leaves + SRS UC/AC/NFR | Kế hoạch kiểm thử gắn coverage | `planning.qualityPlan` |
| **Schedule** | Employees, calendar, deps FS, tasks | Phân công + CPM (+ sprint LLM khi có) | `resource.*`, ngày task, sprint meta |
| **Finalize** | Toàn bộ container sau sec bắt buộc | Một execution plan thống nhất | `planning.executionPlan`, manifest |

##### D2. Bên trong Dependency / Risk / Quality (section HOW)

| Micro-bước | Input | Mục đích | Chức năng | LLM? |
|------------|-------|----------|-----------|------|
| **semantic** | Container / upstream sec | Chuẩn hóa tín hiệu trước prompt | Map field, lọc nhiễu | Không |
| **fact** | Semantic output + allow-list | Đóng gói evidence cho LLM | Bundle facts | Không |
| **propose** | Fact bundle | Sinh JSON phân tích | Gọi LLM sec (khi flag bật) | Có |
| **accept** | Proposed JSON | Validate & ghi chính thức | Stamp analyses/planning | Không |

---

## 3. Thành phần cốt lõi của Graph (Core Components)

### 3.1 State của Graph

**State** = bộ nhớ dùng chung giữa các **node**. Khi **fan-out** parallel: scalar lấy write mới nhất an toàn; list thì append; planning container thì **deep merge**; tool log thì reduce theo contract (tránh mất kết quả lúc **fan-in**).

#### State WHAT — nhóm chức năng

| Nhóm | Làm gì trong pipeline |
|------|----------------------|
| **Định danh run & nguồn** | Biết run nào, snapshot nào, Pack nào |
| **Working container** | Nơi merge dần planning / analyses trong lúc chạy |
| **Corpus & context package** | Fragment đưa vào prompt (không nhét cả snapshot thô) |
| **Agent messages** | Transcript ReAct + tool calls tiếp theo |
| **Tool results / executions** | Ai đã chạy, success/fail — phục vụ eligibility bước sau |
| **SRS proposal & FR understanding** | Output các mục WHAT; tín hiệu sau bước FR |
| **Integrity / ambiguity gates** | Hard-block quan hệ FR lỗi; soft ghi nhận ambiguity |
| **Feasibility & completeness** | Quyết định emit ready hay còn gap |
| **Budget & stop reason** | Giới hạn loop / wall-clock / tool calls; vì sao dừng |
| **In-run HITL** | Cờ paused, dữ liệu **resume** sau khi người xác nhận |
| **Enrich loop & timing** | Đếm lần inject gap; đo parallel worker vs wall-clock |

#### State HOW — bổ sung

| Nhóm | Làm gì |
|------|--------|
| **Tool data lập kế hoạch** | Catalog nhân sự, calendar… cho matching & CPM |
| **Plan manifest** | Bản kê sau khi finalize execution plan |
| **Force re-run set** | Chỉ bắt buộc chạy lại một số tools; còn lại reuse |
| **Không giữ SRS proposal ở root HOW** | HOW đọc backlog Gate 1 từ Pack / working container |

Parent state chỉ cần: phase nào, thread id, và output đã đóng gói.

### 3.2 Nodes / Actions

> Bảng dưới là **tóm tắt vai trò**. Input / mục đích / chức năng / output từng ô sơ đồ: xem **§2.4** (ví dụ sâu **Sinh FR** ở §2.4-C).

#### Parent graph

| Node (chức năng) | Việc làm |
|------------------|----------|
| Subgraph WHAT / HOW | Chạy toàn bộ logic một phase |
| Đóng gói output | Project shared channels → output callback |

#### WHAT

| Node (chức năng) | Loại | Việc làm (một dòng) |
|------------------|------|---------------------|
| **Chuẩn bị corpus** | Data prep | Rút corpus từ snapshot; khởi tạo **budget** |
| **Agent chọn bước** | LLM planner / fallback | Chọn tool/section tiếp; cập nhật budget & stop reason |
| **Sinh section SRS** | Subgraph Pattern B | fact → propose → accept (input từng loại: §2.4-B1) |
| **Sinh FR** | Subgraph nhiều bước | CR/raw → FR + epic + backlog + gates (§2.4-C) |
| **Plain tools** | ToolNode | Tools không đi đường section subgraph (nếu có) |
| **Neo FR baseline** | Deterministic | Stamp + auto-pin FR — không interrupt người mặc định |
| **Kiểm tra sẵn sàng Gate 1** | Check, **không LLM** | `readyForGate1`? |
| **Chấm completeness** | Deterministic | Score đủ / thiếu → ready · gap · incomplete |
| **Inject gap** | Control | Enrich loop: nhắc thiếu → chọn bước lại |
| **Emit ready / incomplete** | Emit | Payload callback + stop reason |

**Catalog WHAT (peer order):**  
Business goals → Business rules → NFR → Scope → BPM → Actors → **FR** → Use cases → Data entities.  

**Hard dependency:** UC & Data chỉ chạy sau khi **FR success**.

#### HOW

| Node (chức năng) | Loại | Việc làm (một dòng) |
|------------------|------|---------------------|
| **Chuẩn bị context HOW** | Data prep | Context backlog Gate 1 + catalog nhân sự |
| **Agent chọn bước** | LLM planner | Chỉ bind tools **eligible** (soft DAG) |
| **Dependency / Risk / Quality** | Section subgraph | semantic → fact → propose → accept (§2.4-D1/D2) |
| **Sinh WBS / Schedule** | Plain tools | Stories→WBS; matching + CPM (+ sprint LLM) |
| **WBS checkpoint** | Stamp + optional HITL | Stamp revision; optional **interrupt** xác nhận |
| **Finalize execution plan** | Deterministic, **không LLM** | Lắp execution plan + plan manifest |
| **Assemble / Completeness / Inject gap / Emit** | Control | Như WHAT; thêm nhánh “đủ thì finalize” |

**Soft DAG HOW:** WBS → Dependency → Risk / Schedule; Quality sau Risk; **finalize** chỉ khi đủ bộ bắt buộc.

### 3.3 Edges & Conditional Edges

#### Normal edges — luôn đi đường này

| Phase | Path |
|-------|------|
| WHAT | START → Chuẩn bị corpus → Agent chọn bước |
| WHAT | Sau mỗi section → Agent chọn bước; sau FR → Neo FR baseline → Agent chọn bước |
| WHAT | Kiểm tra Gate 1 → Chấm completeness; Inject gap → Agent chọn bước; Emit → END |
| HOW | START → Chuẩn bị context → Agent chọn bước |
| HOW | Sau section → Agent chọn bước; sau WBS/Schedule → WBS checkpoint → Agent chọn bước |
| HOW | Finalize → Emit ready → END; Assemble → Chấm completeness |

#### Conditional edges — router rẽ nhánh

**Sau Agent chọn bước (WHAT)**

| Nếu… | Đi tới… |
|------|---------|
| Có tool calls hợp lệ | **Send[] fan-out** tới các node section / FR / một lần plain tools |
| Deadlock / hết budget / tool hard-fail | Kiểm tra Gate 1 nếu catalog đủ; không thì **Emit incomplete** |
| Không còn tool calls (nhánh assemble) | Kiểm tra Gate 1 hoặc Emit incomplete tùy catalog |

**Sau Chấm completeness**

| Nếu… | Đi tới… |
|------|---------|
| Completeness ready + không hard stop | **Emit ready** |
| Hard fail / hết budget / deadlock / hết enrich loop | **Emit incomplete** |
| Còn thiếu + còn enrich budget | **Inject gap** → chọn bước lại |

**Sau Agent chọn bước (HOW)**

| Nếu… | Đi tới… |
|------|---------|
| Có tool calls | **Send** tới section hoặc WBS/Schedule |
| Ready finalize | **Finalize execution plan** |
| Chưa finalize — cần chấm | **Assemble & completeness** (sau đó có thể finalize) |
| Deadlock / hết budget / tool fail | Finalize nếu vẫn đủ điều kiện; không thì **Emit incomplete** |

**Vì sao dùng Send fan-out thay một ToolNode chung?**  
Mỗi section là **subgraph có tên riêng**. Một ToolNode chung không fan-out được sang nhiều subgraph cùng lúc — agent trả danh sách đích → hệ thống **map** workers → **fan-in / reduce** về loop chọn bước.

---

## 4. Cơ chế kiểm soát đặc biệt (Advanced Features)

### 4.1 Persistence & Memory

| Khía cạnh | Cách làm |
|-----------|----------|
| **Thread id** | Mỗi phase run = một thread; key = **run id** |
| **Checkpointer** | Ưu tiên Redis + RedisJSON; fallback in-memory |
| **TTL** | ~7 ngày; refresh on read |
| **Ai gắn checkpointer** | Parent graph; phase subgraph không gắn riêng |
| **SoT khi resume** | LangGraph checkpointer; Mongo chỉ telemetry |
| **WBS chunk** | Thread phụ khi fan-in kết quả các đợt chunk WBS |

Một phase = một thread. WHAT và HOW **tách thread** — không treo interrupt WHAT→HOW nhiều ngày trên cùng session.

### 4.2 Human-in-the-loop

Hai kênh — **không trộn** khi thuyết trình:

```text
┌──────────────────────────────────────────────────────────────┐
│ Governance Gate 1 & 2  =  HTTP project service + Pack stamp  │
│   BA → [Tech?] → PO    |    PM → [Tech?] → PO                │
│   KHÔNG dùng interrupt() để thay quyết định pháp lý          │
└──────────────────────────────────────────────────────────────┘

┌──────────────────────────────────────────────────────────────┐
│ In-run HITL  =  LangGraph interrupt + durable checkpointer   │
│   Ví dụ: sau sinh WBS → interrupt chờ xác nhận               │
│   Default có thể off; production cần Redis durable           │
└──────────────────────────────────────────────────────────────┘
```

| Điểm dừng | Cơ chế | Ai duyệt / xác nhận |
|-----------|--------|---------------------|
| Sau WHAT ready | Gate 1 UI | BA / Tech / PO (SoD) |
| Sau HOW ready | Gate 2 UI | PM / Tech / PO |
| Trong HOW (optional) | **Interrupt** xác nhận WBS | Người xác nhận rồi **resume** (qua project service) |
| Sau sinh FR | Auto-pin revision | **Không** interrupt human FR mặc định |

### 4.3 Validation & Retry Loops

| Cơ chế | Hành vi |
|--------|---------|
| **Accept section** | Validate schema / stamp; LLM lỗi → skip reason (LLM off, empty, call error…) |
| **FR integrity** | Lỗi cấu trúc quan hệ → hard-block; ambiguity → soft, không luôn chặn emit |
| **Tool retry (HOW)** | ~3 attempts / tool rồi `retry exhausted` |
| **Inject gap (enrich loop)** | Completeness chưa ready → nhắc gap → agent chọn lại (có **ceiling** số vòng) |
| **Force re-run** | Chỉ tools trong set bắt buộc success mới; ngoài set = reuse |
| **Budget** | ~50 agent iterations; ~20 phút wall-clock; ~40 tool calls |
| **Recursion limit** | ~200 super-steps → stop `GRAPH_RECURSION_LIMIT` |
| **Deadlock** | Không còn tool eligible mà catalog chưa xong → **không** inject gap vô hạn |

---

## 5. Demo & Kịch bản chạy thử (Demo & Use Cases)

> Trình bày **luồng chạy thực tế** và các **edge / branch**. Stop reason chi tiết: SoT kỹ thuật.

### 5.1 Kịch bản 1 — Happy Path

#### A. End-to-end nghiệp vụ

```text
Intake / snapshot sẵn
  → Start WHAT (project → AI: ACK)
  → Graph WHAT: prepare → select → tools (fan-out khi eligible) → …
       → kiểm tra Gate 1 → emit ready
  → Callback merge Pack
  → Gate 1: BA → [Tech] → PO approve
  → Start HOW
  → Graph HOW: WBS → dependency → risk / quality / schedule
       → finalize → emit ready
  → Gate 2: PM → [Tech] → PO approve
  → Materialize (ngoài graph)
```

#### B. Bên trong WHAT — một loop “đẹp”

1. **Prepare** corpus & budget.  
2. **Agent chọn bước** — ví dụ cùng lúc Business goals + Business rules.  
3. **Fan-out Send:** hai subgraph chạy fact → propose LLM → accept.  
4. **Fan-in** về agent chọn bước; **loop** đến đủ catalog (FR xong mới UC / Data).  
5. Sau FR: **neo baseline** rồi chọn tiếp.  
6. Catalog đủ → kiểm tra Gate 1 → chấm completeness → **emit ready**.  
7. Callback: SRS proposal + stop reason hoàn thành.

#### C. Bên trong HOW — một loop “đẹp”

1. **Prepare** context + nhân sự.  
2. Agent chỉ gọi tools **eligible** — thường **WBS** trước.  
3. Qua **WBS checkpoint** (stamp; interrupt chỉ khi bật flag) → chọn tiếp.  
4. Dependency → risk / quality / schedule theo soft DAG.  
5. Đủ bộ → **finalize** (không LLM) → **emit ready**.  
6. Pack có execution plan, plan manifest, assignments & schedule.

```mermaid
flowchart LR
  subgraph happy [Happy Path]
    I[Input đủ] --> W[WHAT ready]
    W --> G1[Gate 1 — PO]
    G1 --> H[HOW ready]
    H --> G2[Gate 2 — PO]
    G2 --> M[Materialize]
  end
```

---

### 5.2 Kịch bản 2 — Edge cases & nhánh rẽ

Mỗi case: **trigger → branch → outcome**.

#### EC-1 — Deadlock: còn thiếu mục nhưng không còn tool eligible (WHAT)

| | |
|--|--|
| **Trigger** | Tool fail / gọi UC trước FR / eligible rỗng |
| **Branch** | Agent chọn bước **không** Send worker mới; ghi nhận không tiến được |
| **Outcome** | Emit incomplete (hoặc vẫn sang kiểm tra Gate nếu policy coi catalog đủ) |
| **Ý nghĩa** | Graph **không** loop chọn tool vô hạn |

#### EC-2 — Thiếu artifact nhưng còn enrich budget (inject gap)

| | |
|--|--|
| **Trigger** | Completeness chưa ready, vẫn còn enrich loop |
| **Branch** | Inject gap → nhắc phần thiếu → **agent chọn lại** |
| **Outcome** | Thêm ReAct loop; hết ceiling → emit incomplete |
| **Ý nghĩa** | **Enrich loop có trần** — khác tool **retry** đơn |

#### EC-3 — Hết budget (iterations / wall-clock / tool calls)

| | |
|--|--|
| **Trigger** | Vượt trần agent iterations, wall-clock, hoặc số tool calls |
| **Branch** | Ưu tiên **đóng run** thay vì mở thêm workers |
| **Outcome** | Emit incomplete + stop reason hết budget (WHAT có thể qua kiểm tra Gate nếu catalog đã đủ) |
| **Ý nghĩa** | Bảo vệ latency & cost LLM |

#### EC-4 — Recursion limit

| | |
|--|--|
| **Trigger** | Quá nhiều LangGraph **super-steps** |
| **Branch** | Catch recursion error |
| **Outcome** | Stop với lý do recursion limit |
| **Ý nghĩa** | Safety net ngoài agent budget |

#### EC-5 — Tool HOW hard-fail / hết retry

| | |
|--|--|
| **Trigger** | Fail lặp → retry exhausted |
| **Branch** | Không còn bước eligible; thường không đủ để finalize |
| **Outcome** | Emit incomplete — trừ khi phần còn lại vẫn đủ finalize |
| **Ý nghĩa** | Soft DAG + **retry** có hạn; **không** lấy inject gap thay hard fail |

#### EC-6 — Dependency chưa schedule-ready (HOW)

| | |
|--|--|
| **Trigger** | Analyses dependency chưa đủ tín hiệu cho schedule / finalize |
| **Branch** | Chặn schedule & finalize; có thể deadlock HOW |
| **Outcome** | Emit incomplete; soft feasibility có thể ghi nhận cho Gate 2 |
| **Ý nghĩa** | Branch theo **upstream data**, không chỉ theo text LLM |

#### EC-7 — FR integrity hard-block vs ambiguity soft

| | |
|--|--|
| **Trigger** | Quan hệ vòng / thiếu target… vs FR viết mơ hồ |
| **Branch** | Integrity → hard; ambiguity → soft, không luôn chặn emit |
| **Outcome** | Incomplete / blocked; hoặc ready kèm cảnh báo soft |
| **Ý nghĩa** | Validation **có tầng** — không mọi lỗi AI đều stop giống nhau |

#### EC-8 — Skip LLM ở một section

| | |
|--|--|
| **Trigger** | Sheet có sẵn, grounded-first, LLM off, derive không áp dụng… |
| **Branch** | Prepare trả result sẵn → **skip propose LLM** → accept deterministic |
| **Outcome** | Section vẫn có thể hoàn thành, tiết kiệm token |
| **Ý nghĩa** | Node “có LLM” **không** đồng nghĩa luôn gọi model |

#### EC-9 — Interrupt chờ xác nhận WBS

| | |
|--|--|
| **Trigger** | WBS checkpoint + flag interrupt on + durable checkpointer |
| **Branch** | Graph **interrupt**; run paused |
| **Resume** | UI → project service (RBAC) → AI **resume** cùng thread |
| **Outcome** | Quay agent chọn bước trên cùng run id |
| **Fallback** | Flag off → soft-skip interrupt; vẫn stamp revision; dependents chờ pin qua Pack/API |

#### EC-10 — Fan-out nhiều section vs gộp plain tools

| | |
|--|--|
| **Trigger** | Một turn agent nhiều tool calls |
| **Branch** | Nhiều section → nhiều **Send** parallel; nhiều plain → **một** Send vào plain ToolNode |
| **Đã xử lý** | State gửi đi được rút gọn (không echo list cũ); reduce tool log đúng — tránh mất kết quả / re-pick loop cùng tool |
| **Ý nghĩa** | Branch về **execution topology**, không chỉ if/else nghiệp vụ |

#### EC-11 — Callback bị từ chối (snapshot stale / run id / generation lệch)

| | |
|--|--|
| **Trigger** | Snapshot đã đổi, run id không khớp, Pack generation cũ |
| **Branch** | Project service **không** merge |
| **Outcome** | Pack không “success ảo” dù graph đã emit ready |
| **Ý nghĩa** | Pipeline = graph **+** callback contract |

```mermaid
flowchart TD
  Select{Agent chọn bước}
  Select -->|tool calls| FanOut[Send fan-out]
  Select -->|deadlock / hết budget| Incomplete[Emit incomplete]
  Select -->|WHAT — đủ catalog| Meta[Kiểm tra Gate 1]
  Select -->|HOW — ready finalize| Finalize[Finalize execution plan]
  FanOut --> Workers[Section / FR / WBS-Schedule]
  Workers --> FanIn[Fan-in: chọn bước lại hoặc WBS checkpoint]
  FanIn --> Select
  Meta --> Score[Chấm completeness]
  Score -->|ready| Ready[Emit ready]
  Score -->|gap| Gap[Inject gap]
  Score -->|fail| Incomplete
  Gap --> Select
  Finalize --> Ready
```

### 5.3 Gợi ý kể chuyện khi demo live

1. Mở Pack → start WHAT → poll status (UI không block).  
2. Chỉ log: thấy agent chọn bước và nhiều section **fan-out** (tổng worker time có thể **> wall-clock**).  
3. Sau callback → Gate 1 → approve đúng từng role (logout–login, SoD).  
4. Start HOW → (optional) bật WBS interrupt để show **interrupt/resume**.  
5. Cố tình thiếu dependency / tắt LLM / cắt budget → chỉ thấy **emit incomplete** + stop reason — chứng minh nhánh an toàn.

---

## 6. Đánh giá & Định hướng (Evaluation & Future Work)

### 6.1 Latency & Cost

| Khía cạnh | Quan sát / trần hiện tại |
|-----------|--------------------------|
| **Wall-clock một phase** | Trần ~**20 phút** (có thể cấu hình thấp hơn) |
| **Agent loop iterations** | Trần ~**50** |
| **Tool calls** | Trần ~**40** |
| **Graph recursion** | Trần ~**200** super-steps |
| **Token** | Không cố định: mỗi section propose + FR multi-step + agent select + (HOW) WBS/sprint; nhánh skip LLM / grounded **giảm** token |
| **Fan-out** | Giảm wall-clock nhưng **tăng** token đồng thời; sum worker ms có thể > wall-clock |
| **Đo thực tế** | Timing telemetry theo phase; log theo run id |

**Gợi ý số liệu thuyết trình:** đo 1 WHAT “đủ catalog” và 1 HOW “đã finalize” trên cùng snapshot — ghi wall-clock, số tool success, stop reason (chưa cần claim token tuyệt đối nếu chưa có usage meter).

### 6.2 Hạn chế hiện tại

| Hạn chế | Giải thích ngắn |
|---------|-----------------|
| Chất lượng phụ thuộc corpus whitelist vào prompt | Snapshot ingest ≠ mọi field vào LLM |
| Dễ emit incomplete khi intake nghèo hoặc sai dependency order | Cần hiểu eligibility — không chỉ “bấm chạy lại” |
| In-run HITL production cần RedisJSON durable | Swarm Redis thường thiếu module → in-memory / fail-fast khi bật interrupt |
| Gate pháp lý nằm **ngoài** graph | Dễ nhầm WBS interrupt với PO Gate approve |
| Enrich / retry có ceiling | Hết trần → incomplete; không phải “AI sửa mãi đến đúng” |
| Một số soft feasibility chỉ ghi nhận Gate 2 | Không luôn hard-block emit HOW |
| Token cost chưa lên dashboard chuẩn | Cần usage metering nếu muốn tối ưu cost có số |

### 6.3 Kế hoạch nâng cấp

| Hướng | Ý tưởng |
|-------|---------|
| **Prompt / derive** | Siết whitelist field; mở rộng grounded/skip-LLM có kiểm soát; giảm ảo giác FR/UC |
| **Tools mới** | Chỉ thêm khi cập nhật đồng bộ DAG, completeness set, và SoT |
| **Subgraph** | Tiếp tục tách section / HOW secs / WBS chunk — tránh phình parent ReAct loop |
| **Observability** | Meter token & latency theo node; dashboard theo stop reason |
| **HITL** | Chuẩn hóa UX resume; Redis Stack riêng cho checkpointer khi bật interrupt |
| **Eval** | Golden snapshots: happy path + EC-1…EC-8; so ready rate & wall-clock |

---

## Phụ lục — Đọc thêm khi cần tên mã nguồn

| Chủ đề | Tài liệu / khu vực code |
|--------|-------------------------|
| I/O & topology đầy đủ (có tên biến) | `docs/ai-project/what-how-io-tools-llm.md` |
| Graph WHAT / HOW | `services/ai-project-planning-service/src/orchestration/` |
| HITL | `docs/ai-project/hybrid-hitl-langgraph.md` |
| Completeness & budget | modules completeness / budget trong orchestration |

---

*Thuật ngữ công nghệ giữ nguyên tiếng Anh; tên node/biến nội bộ diễn giải theo chức năng. Ánh xạ code chi tiết nằm ở SoT kỹ thuật.*
