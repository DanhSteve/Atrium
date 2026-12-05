# Luồng trí tuệ nhân tạo

Chat đề xuất diễn giải yêu cầu và work package. Engine ghép SRS đề xuất. Chỉ sau khi người duyệt, bản đó mới thành baseline.

## Mục lục

- [Sơ đồ tổng](#sơ-đồ-tổng)
- [Nguồn, xử lý, kết quả](#nguồn-xử-lý-kết-quả)
- [Chuyển phase](#chuyển-phase) — vào phân tích, Planning, Phase 2, Phase 3, Phase 4
  - [Phân tích yêu cầu — chi tiết](#phân-tích-yêu-cầu--chi-tiết)
  - [Lập kế hoạch — chi tiết](#lập-kế-hoạch--chi-tiết)
- [Nút và form](#nút-và-form)
- [Cấu hình hiện tại](#cấu-hình-hiện-tại)
- [Khi nào · Ai](#khi-nào--ai)
- [Sơ đồ](#sơ-đồ) — chat/embedding, giao diện
- [Chỗ LLM đọc và viết](#chỗ-llm-đọc-và-viết)
- [Không gian ứng -dụng khác](#không-gian-ứng-dụng-khác)
- [Ví dụ yêu cầu — đăng ký học phần](#ví-dụ-yêu-cầu--đăng-ký-học-phần)



## Sơ đồ tổng

```mermaid
flowchart TD
  start["Tạo dự án bằng AI · chọn nguồn"]
  law["Chuẩn hóa FR · luật"]
  emb["Truy hồi ngữ nghĩa · Embedding · Ollama"]
  chat["Diễn giải / mâu thuẫn / tóm tắt hiểu yêu cầu · Chat · Alibaba"]
  asm["SRS đề xuất · engine ghép"]
  g1["Gate 1: BA → PO"]
  srs["SRS baseline"]
  wbs["WBS · Chat · Alibaba · lỗi thì luật"]
  rest["8 bước còn lại · luật"]
  g2["Gate 2: PM → PO"]
  plan["Baseline kế hoạch"]
  next["Development / board · không LLM"]

  start --> law --> emb --> chat --> asm --> g1
  g1 -->|Duyệt| srs --> wbs --> rest --> g2
  g1 -->|Từ chối| chat
  g2 -->|Duyệt| plan --> next
  g2 -->|Từ chối| wbs
```



Chat = Alibaba DashScope. Embedding / truy hồi = Ollama. Tab Duyệt = Gate 1 / Gate 2 (không Data Gate). Workbook Excel là đường lập kế hoạch riêng — xem mục dưới.

## Nguồn, xử lý, kết quả

Alibaba không viết cả bộ SRS và không học từ dự án cũ. Nó chỉ diễn giải, chỉ mâu thuẫn, và tóm tắt hiểu yêu cầu trên FR của snapshot lần chạy này. Tab còn lại lấy từ tài liệu nguồn hoặc luật. Gate 1 (BA rồi PO) mới thành SRS baseline.

Snapshot là bản đóng băng của gói yêu cầu đang mở lúc BA bấm khởi chạy. Chỉ dùng cho lần chạy đó. Thiếu bản này thì lần chạy dừng. Câu gửi Alibaba do máy chủ ghép từ các trường FR đã chọn. BA không gõ câu đó.


| Đầu vào                                                             | Xử lý                                                                                          | Ra                                                       |
| ------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------- | -------------------------------------------------------- |
| FR trong snapshot: tên, mô tả, module, tác nhân, tiêu chí chấp nhận | Luật: tách câu, bỏ trùng, lấy tín hiệu                                                         | Danh sách ứng viên                                       |
| Đoạn trong snapshot: FR, catalog kỹ năng, lịch sử vai               | Embedding Ollama, chỉ trong snapshot này                                                       | Đoạn liên quan                                           |
| Ứng viên + tín hiệu + đoạn liên quan                                | Chat Alibaba. Mỗi ý phải dẫn FR hoặc tín hiệu trong snapshot. Model không trả dẫn chứng thì hệ thống gắn dẫn chứng source_fr theo mã FR. Không có mã FR thì bỏ | Diễn giải, chỗ mơ hồ, quan hệ, mâu thuẫn                 |
| Kết quả trên                                                        | Chat Alibaba                                                                                   | Tóm tắt hiểu yêu cầu, năng lực, câu hỏi mở, khoảng trống |
| Bản hiểu yêu cầu + tab đã có trong nguồn                            | Engine ghép                                                                                    | SRS đề xuất                                              |
| BPM, BR, NFR… nếu nguồn đã có                                       | Luật đọc đúng phần nguồn                                                                       | Tab tương ứng                                            |
| Raw mục tiêu nghiệp vụ                                              | Chat Alibaba, mặc định chỉ mục này                                                             | Mục tiêu nghiệp vụ                                       |
| BR, UC, BPM, dữ liệu, giao diện                                     | Khóa. BPM chỉ lấy quy trình đã có trong nguồn, không dựng từ danh sách FR                      | Tab tương ứng hoặc để trống                              |
| Nguồn không có quy trình                                            | Luật không dựng BPM từ danh sách FR                                                            | Không có BPM bịa                                         |


Catalog kỹ năng và lịch sử vai trên snapshot chỉ để tìm đoạn chữ gần nghĩa. Không phải hồ sơ để Alibaba viết SRS. Prompt cấm bịa effort, lịch, FTE và gán người.

### Hai đường lập kế hoạch

**Bằng AI** (tab Theo dõi), sau SRS baseline:

- Alibaba chỉ nhận FR rút gọn (mã, tên, module, vài dòng tiêu chí chấp nhận) và năng lực đã gom.
- Ra work package. Lỗi thì dựng cây việc bằng luật.
- Tám bước sau là luật: phụ thuộc, kiến trúc (không tự chốt), rủi ro, effort, thứ tự, ghép người theo kỹ năng và quỹ giờ trong snapshot, lịch, gom kế hoạch (không tự chốt).
- Gate 2: PM rồi PO.

**Workbook Excel:** PM tải workbook, điền, nhập. Cột phải điền và cột để trống nằm ở [Sang Planning](#sang-planning). Gợi ý là luật, người nhận mới ghi. Không chat.

### Tự kiểm

- SRS đề xuất lấy chữ từ snapshot lần này, không từ dự án khác.
- Ollama chỉ tìm đoạn. Alibaba viết diễn giải, mâu thuẫn, tóm tắt hiểu yêu cầu, mục tiêu nghiệp vụ từ raw, và WBS. Engine ghép SRS.
- Workbook là luật và người duyệt, không phải chat.

Chi tiết cột Excel, chuyển Phase 2–4, và từng nút nằm ở [Chuyển phase](#chuyển-phase) và [Nút và form](#nút-và-form).

## Chuyển phase

Ai đóng dấu từng cổng nằm ở [Khi nào · Ai](#khi-nào--ai). Cách Alibaba đọc và viết nằm ở [Nguồn, xử lý, kết quả](#nguồn-xử-lý-kết-quả).

### Vào phân tích

```mermaid
flowchart TD
  start["Tạo dự án"]
  mode{"Cách phân tích"}
  imp["BA import workbook"]
  draft["Bản nháp FR / UC"]
  gateImp["BA rồi Tech nếu có rồi PO"]
  cut["Cắt SRS"]
  ai["Phân tích yêu cầu"]
  srs["SRS baseline"]

  start --> mode
  mode -->|Soạn tay| imp --> draft --> gateImp --> cut
  mode -->|AI| ai --> srs
```



**Soạn tay.** BA viết workbook phân tích và có thể kèm file khách. Import ra bản nháp. Đúng cột chưa phải đúng nghiệp vụ.

**AI.** BA bấm khởi chạy. Alibaba không điền mọi tab từ file raw.

### Phân tích yêu cầu

```mermaid
flowchart TD
  wizard["Tạo dự án bằng AI, chọn nguồn · Không LLM"]
  step1["1. Tiếp nhận tài liệu · Không LLM"]
  step2["2. Chuẩn hóa FR · Không LLM · luật"]
  step3a["3a. Truy hồi ngữ nghĩa · Embedding · Ollama"]
  step3b["3b. Diễn giải và mâu thuẫn · Chat · Alibaba"]
  step4["4. Tóm tắt hiểu yêu cầu · Chat · Alibaba"]
  asm["SRS đề xuất · engine ghép"]
  step5["5. Gate 1: BA → PO · Không LLM · người duyệt"]
  step6["6. SRS baseline · Không LLM"]
  reject1["Từ chối → tóm tắt lại hiểu yêu cầu · Chat · Alibaba"]

  wizard --> step1 --> step2 --> step3a --> step3b --> step4 --> asm --> step5
  step5 -->|Duyệt| step6
  step5 -->|Từ chối| reject1 --> step4
```



Pipeline không dừng chờ Data Gate (`pauseAtDataGate` bị bỏ qua). Tab Duyệt chỉ Gate 1 / Gate 2 — không còn chế độ Pass/Reject Data Gate.

### Phân tích yêu cầu — chi tiết


| #   | Bước                 | Hệ thống                             | Chạy bằng          | Ghi chú                                 |
| --- | -------------------- | ------------------------------------ | ------------------ | --------------------------------------- |
| 1   | Tiếp nhận            | Snapshot + gói yêu cầu; thiếu → dừng | Không LLM          | Tab Theo dõi = tiến độ                  |
| 2   | Chuẩn hóa FR         | Tách câu, bỏ trùng → ứng viên        | Luật               | Không dừng Data Gate                    |
| 3a  | Truy hồi ngữ nghĩa   | Vector → kho → đoạn liên quan        | Embedding · Ollama | Không qua Alibaba                       |
| 3b  | Diễn giải, mâu thuẫn | Đọc lô ứng viên                      | Chat · Alibaba     | Lô quá dài → bỏ lượt, đánh dấu thiếu    |
| 4   | Gom hiểu yêu cầu     | Diễn giải và mâu thuẫn đã có         | Chat · Alibaba     | Ra bản hiểu yêu cầu. SRS do engine ghép |
| 5   | Gate 1               | BA → PO trên tab Duyệt               | Người duyệt        | Tech không trong chuỗi này              |
| 6   | SRS baseline         | Đầu vào lập kế hoạch                 | Không LLM          | Màn yêu cầu chỉ đọc                     |




### Bước 3 — embedding và chat

```mermaid
flowchart TD
  snap["Đoạn trong snapshot"] --> emb["Embedding · Ollama"]
  emb --> store["Kho vector"]
  store --> ret["Lấy đoạn liên quan"]
  fr["Ứng viên + tín hiệu"] --> batch["Lô gửi chat"]
  ret --> batch
  batch --> long{"Prompt quá dài?"}
  long -->|Có| skip["Bỏ lượt · đánh dấu thiếu · không bịa"]
  long -->|Không| chat["Chat · Alibaba"]
  chat --> out["Diễn giải + mâu thuẫn"]
```





### Gate 1 và Import Set

```mermaid
flowchart TD
  srsDraft["SRS đề xuất"] --> ba["BA"]
  ba -->|Duyệt| po["PO"]
  po -->|Duyệt| base["SRS baseline"]
  po -->|Từ chối + phản hồi| rewrite["Tóm tắt lại hiểu yêu cầu · Chat · Alibaba"]
  rewrite --> asm["Engine ghép lại SRS"]
  asm --> srsDraft

  art["Import Set / Approval hub"] --> ba2["BA"]
  ba2 --> tech{"Có Tech?"}
  tech -->|Có| t["Tech"] --> po2["PO"]
  tech -->|Không| po2
```



Nếu ngữ cảnh còn sau từ chối Gate 1: tóm tắt lại hiểu yêu cầu rồi engine ghép lại SRS, không chuẩn hóa FR từ đầu.

### Sang Planning

```mermaid
flowchart TD
  srs["SRS baseline"]
  branch{"Đường"}
  seed["PM tải Excel seed"]
  fill["Điền cột lá WBS"]
  gEx["Duyệt workbook"]
  ai["Lập kế hoạch giao hàng"]
  base["Baseline kế hoạch"]

  srs --> branch
  branch -->|Excel| seed --> fill --> gEx --> base
  branch -->|AI| ai --> base
```



Duyệt Gate 2 là baseline kế hoạch. Sang Development là bước chuyển phase sau.

### Lập kế hoạch giao hàng

Chỉ WBS gọi chat Alibaba; tám hạng mục sau là luật. Lỗi chat → dựng WBS bằng luật. Architecture và ProjectPlan không tự chốt.

```mermaid
flowchart TD
  approved["SRS baseline · Không LLM"]
  wbs["WBS · Chat · Alibaba · lỗi thì luật"]
  dep["Phụ thuộc · Không LLM · luật"]
  arch["Kiến trúc · Không LLM · không tự chốt"]
  risk["Rủi ro · Không LLM · luật"]
  effort["Ước lượng effort · Không LLM · luật"]
  seq["Thứ tự · Không LLM · luật"]
  match["Phân bổ · Không LLM · luật"]
  sched["Lịch · Không LLM · luật"]
  plan["Kế hoạch · Không LLM · không tự chốt"]
  gate2["Gate 2: PM → PO · Không LLM · người duyệt"]
  reject2["Từ chối → thực thi lại từ WBS"]

  approved --> wbs --> dep --> arch --> risk --> effort --> seq --> match --> sched --> plan --> gate2
  gate2 -->|Duyệt| ready["Baseline kế hoạch · bước tiếp Development / board"]
  gate2 -->|Từ chối| reject2 --> wbs
```




| Bước      | Đầu vào                                                   | Ra                                                                    | Chốt                             |
| --------- | --------------------------------------------------------- | --------------------------------------------------------------------- | -------------------------------- |
| WBS       | FR rút gọn + năng lực                                     | Work package. Lỗi thì cây theo luật                                   | Tự ghi                           |
| Phụ thuộc | Đặc tả trong SRS, rồi quan hệ đã khai, rồi cùng vùng việc | Quan hệ trước sau                                                     | Tự ghi                           |
| Kiến trúc | Năng lực và khoảng trống                                  | Thành phần theo lớp: giao diện, API, dữ liệu, hạ tầng                 | Không tự chốt                    |
| Rủi ro    | Năng lực phức tạp cao, khoảng trống, kiến trúc, phụ thuộc | Rủi ro. Mức = xác suất nhân ảnh hưởng                                 | Luật ghi                         |
| Effort    | Vùng việc, tiêu chí chấp nhận, độ phức tạp năng lực       | Số giờ ước lượng                                                      | Tự ghi                           |
| Thứ tự    | Phụ thuộc + effort                                        | Thứ tự làm                                                            | Tự ghi                           |
| Phân bổ   | Vai, kỹ năng, quỹ giờ trong snapshot                      | Người gợi ý                                                           | Tự ghi, không phải chat          |
| Lịch      | Số giờ, thứ tự, ngày làm việc                             | Mốc thời gian. Trần 8 giờ mỗi ngày, bỏ ngày nghỉ, san theo đường găng | Luật ghi                         |
| Kế hoạch  | Các bước trên                                             | Bản kế hoạch                                                          | Không tự chốt. Gate 2: PM rồi PO |




### Lập kế hoạch — chi tiết



### WBS

```mermaid
flowchart TD
  srs["SRS baseline"] --> chat["Chat · Alibaba · FR rút gọn + năng lực"]
  chat --> ok{"Thành công?"}
  ok -->|Có| wp["Work package"]
  ok -->|Không| law["Luật"]
  wp --> rest["Phụ thuộc → … → kế hoạch · luật"]
  law --> rest
  rest --> g2["Gate 2: PM → PO"]
  g2 -->|Từ chối| chat
```





### Workbook Excel

```mermaid
flowchart LR
  seed["PM tải seed từ phân tích"] --> fill["Điền WBS / resource / schedule"]
  fill --> imp["Import"]
  imp --> rev["Duyệt: PM → Tech nếu có → PO"]
  rev --> task["Sinh Task từ WBS leaf"]
  task --> dev["Development"]
```



Gợi ý ngày / người lúc import là luật. Kanban và Sprint sau khi đã có baseline và chuyển phase; AI không kéo thẻ.

PM tải Excel đã seed từ phân tích. Ô đã seed thì giữ. Không tải Excel thì PM sửa artifact trên tab Planning sau khi đã có dữ liệu import hoặc seed. Không có nút đổ AI vào mọi tab.

Trên dòng lá WBS:

- PM phải điền, không gợi ý: Role Key, số giờ, ngày bắt đầu. Trống số giờ thì không tính hạn và không xếp người. Role Key phải trùng vai trên sheet vai.
- Để trống để được gợi ý, hoặc tự điền: ngày kết thúc, email người làm, tên người làm. Gợi ý là luật: ngày làm việc = làm tròn lên số giờ chia 8, bỏ thứ Bảy và Chủ nhật; người cùng vai, ưu tiên chức danh, CV đã xác minh, vai đã làm, rồi người còn đủ giờ. Điền ngày đúng hoặc muộn hơn thì giữ; điền sớm hơn thì gợi ý sửa. Email lạ hoặc không đủ giờ thì gợi ý người khác, không tự thay. PM nhận gợi ý thì mới ghi.



### Sang Phase 2

Từ đây đến Phase 4 không gọi model.

```mermaid
flowchart TD
  base["Baseline kế hoạch"]
  meth["PM chọn Scrum / Kanban / Waterfall"]
  man["Thủ công: bảng xem trước · PM gửi PO"]
  auto["Tự động: dòng lá thành thẻ backlog"]
  board["Development · Dev kéo thẻ"]

  base --> meth
  meth --> man --> board
  meth --> auto --> board
```



Cách làm việc không nằm trong tên sheet Excel. Thủ công: dự án vẫn ở lập kế hoạch cho đến khi PO duyệt bảng xem trước. PO yêu cầu sửa thì PM sửa rồi gửi lại. Tự động: dòng lá đã duyệt thành thẻ. Dòng cha không thành thẻ. Người trên thẻ lấy từ dòng WBS. Danh sách và Timeline đọc cùng các thẻ đó.

### Phase 3

```mermaid
flowchart TD
  qa["Thẻ ở cột QA"]
  tc["Gắn test case theo use case hoặc nhập tay"]
  res{"Kết quả"}
  done["Confirm Done"]
  back["Về cột cần làm lại"]

  qa --> tc --> res
  res -->|Pass hết| done
  res -->|Fail| back --> qa
```





### Phase 4

```mermaid
flowchart TD
  cl["Checklist bàn giao"]
  po["PO nghiệm thu"]
  close["Đóng dự án"]

  cl --> po --> close
```



Không có pipeline xây dựng và phát hành trong ứng dụng.

## Nút và form


| Chỗ                                                                            | Người bấm            | LLM                                                       |
| ------------------------------------------------------------------------------ | -------------------- | --------------------------------------------------------- |
| Wizard tạo dự án bằng AI, chọn nguồn                                           | BA / người tạo       | Không. Chọn file chưa gọi chat                            |
| Khởi chạy phân tích (tab Theo dõi hoặc panel phân tích)                        | BA                   | Có. Chat Alibaba trên FR trong snapshot                   |
| Tab Duyệt, Gate 1 và Gate 2                                                    | BA rồi PO; PM rồi PO | Không. Người duyệt                                        |
| Khởi chạy lại kế hoạch                                                         | PM                   | Có ở WBS (chat Alibaba). Các bước sau là luật             |
| Gợi ý artifact từ phân tích (modal, người chọn rồi xác nhận)                   | PM                   | Không chat Alibaba. Seed từ phân tích, người nhận mới ghi |
| Quản trị, import nhân sự Excel, trang chủ, tài liệu, trang cá nhân, ô tìm kiếm | —                    | Không form LLM                                            |




## Cấu hình hiện tại

Theo `.env` repo (deploy Swarm lấy từ đây): chat = **Alibaba DashScope** (`LLM_PROVIDER=openai_compatible`, model `qwen-plus-2025-07-28`). Embedding / truy hồi = **Ollama** (`qwen3-embedding:0.6b`). `AI_PLANNING_LLM=1`, `HOW_WBS_LLM=1`. Điều phối phân tích và lập kế hoạch = **LangGraph** (`AGENT_CORE_F2=1`); các bước nghiệp vụ không đổi. Nếu stack chưa cập nhật theo `.env`, runtime container có thể khác — kiểm tra biến trên service khi Swarm đang chạy.

## Khi nào · Ai

Hai đường lập kế hoạch: bằng AI (tab Theo dõi) và workbook Excel. Cách xử lý từng đường nằm ở [Nguồn, xử lý, kết quả](#nguồn-xử-lý-kết-quả).


| Vai          | Việc                                                                                                              |
| ------------ | ----------------------------------------------------------------------------------------------------------------- |
| **BA**       | Khởi chạy phân tích; gửi / duyệt Gate 1 trên tab Duyệt                                                            |
| **PO**       | Chốt Gate 1 (SRS); chốt Gate 2 sau PM                                                                             |
| **PM**       | Chủ trì kế hoạch; xác nhận Gate 2 trước PO; chủ trì workbook Planning                                             |
| **Tech**     | Không trong chuỗi duyệt AI trên tab Duyệt. Ở Import Set / workbook: BA → [Tech] → PO hoặc PM → [Tech] → PO nếu có |
| **Dev / QA** | Sau baseline kế hoạch; Phase 2–4 không gọi LLM                                                                    |


Mỗi cổng duyệt dùng tài khoản khác nhau (đổi tài khoản giữa các lần đóng dấu).

## Sơ đồ

**Nhãn:** *Không LLM* = luật hoặc người duyệt. *Embedding · Ollama* = vector / truy hồi. *Chat · Alibaba* = sinh câu qua DashScope (che email và số điện thoại Việt Nam trước khi gửi, khôi phục sau).

### Chat Alibaba và embedding Ollama

```mermaid
flowchart TD
  chat["Prompt chat"] --> mask["Che email và số điện thoại Việt Nam"]
  mask --> ali["Alibaba DashScope · qwen-plus-2025-07-28"]
  ali --> restore["Khôi phục sau câu trả lời"]
  embed["Truy hồi ngữ nghĩa"] --> oll["Embedding · Ollama · qwen3-embedding:0.6b"]
  oll --> store["Kho vector · nội bộ"]
```



Tên, kỹ năng, nội dung yêu cầu vẫn gửi Alibaba. API key chỉ trên máy chủ. Mỗi lần gắn một snapshot tài liệu.

### Thao tác trên giao diện

Nút không chọn nhà cung cấp. Tab Duyệt: Gate 1 hoặc Gate 2. Data Gate không còn là chế độ duyệt trên tab này (legacy; Monitor có thể còn chữ cũ).

```mermaid
flowchart LR
  createAi["Tạo bằng AI"]
  wizSource["Chọn nguồn"]
  wizAnalysis["Bước phân tích"]
  monitor["Tab Theo dõi"]
  review["Tab Duyệt"]
  whatBtn["Khởi chạy phân tích"]
  howBtn["Khởi chạy lại kế hoạch"]
  gate1Btn["Gate 1: BA → PO"]
  gate2Btn["Gate 2: PM → PO"]

  createAi --> wizSource --> wizAnalysis
  wizAnalysis --> whatBtn --> monitor
  whatBtn --> review
  gate1Btn --> review
  howBtn --> monitor
  gate2Btn --> review
```



Trình duyệt không gọi LLM. Nút khởi chạy nằm ở không gian Dự án.

### Cần nhớ

1. Chat và embedding: [Cấu hình hiện tại](#cấu-hình-hiện-tại), [Chat Alibaba và embedding Ollama](#chat-alibaba-và-embedding-ollama).
2. Điều phối LangGraph: [Cấu hình hiện tại](#cấu-hình-hiện-tại).
3. Cách che email và số điện thoại: [Chat Alibaba và embedding Ollama](#chat-alibaba-và-embedding-ollama).
4. WBS và tám bước luật: [Lập kế hoạch giao hàng](#lập-kế-hoạch-giao-hàng).
5. Gate 1: [Phân tích yêu cầu](#phân-tích-yêu-cầu). Gate 2: [Lập kế hoạch giao hàng](#lập-kế-hoạch-giao-hàng). Đổi tài khoản: [Khi nào · Ai](#khi-nào--ai).
6. Data Gate: [Phân tích yêu cầu](#phân-tích-yêu-cầu).
7. Baseline kế hoạch rồi sang Development: [Sang Planning](#sang-planning), [Sang Phase 2](#sang-phase-2).
8. Phase 3 và Phase 4: [Phase 3](#phase-3), [Phase 4](#phase-4). Workbook Excel: [Workbook Excel](#workbook-excel).



## Chỗ LLM đọc và viết


| Việc               | Đọc                          | Viết              | Chạy bằng          |
| ------------------ | ---------------------------- | ----------------- | ------------------ |
| Diễn giải yêu cầu  | Tiêu đề, mô tả, tín hiệu     | Diễn giải         | Chat · Alibaba     |
| Mâu thuẫn          | Ứng viên, quan hệ            | Điểm xung đột     | Chat · Alibaba     |
| Gom hiểu yêu cầu   | Kết quả trên                 | Bản hiểu yêu cầu  | Chat · Alibaba     |
| SRS đề xuất        | Bản hiểu yêu cầu + tab nguồn | Bộ SRS đề xuất    | Luật · engine ghép |
| WBS                | FR rút gọn, năng lực         | Work package      | Chat · Alibaba     |
| Truy hồi ngữ nghĩa | Đoạn trong snapshot          | Vector kho nội bộ | Embedding · Ollama |




## Không gian ứng dụng khác

- Quản trị: không LLM. Import nhân sự Excel: không LLM.
- Không gian làm việc (trang chủ, tài liệu): không form LLM.
- Giao tiếp: không form LLM.
- Trang cá nhân: không form LLM.



## Ví dụ yêu cầu — đăng ký học phần

Đây là **ví dụ yêu cầu khách** để hình dung luồng (không phải dữ liệu đang chạy trên hệ thống). Thứ tự: tạo dự án bằng AI → phân tích → Gate 1 → lập kế hoạch → Gate 2. Workbook Excel là đường riêng.

### Bộ đề

> Trường Đại học X cần hệ thống **đăng ký học phần trực tuyến**. Mỗi sinh viên thuộc một khoa (mã SV, họ tên, email). Mỗi học kỳ, phòng đào tạo mở lớp học phần; mỗi lớp thuộc một học phần (mã, tên, số tín chỉ), do một giảng viên dạy, có sĩ số tối đa và lịch học. Một số học phần yêu cầu học phần tiên quyết.
>
> Sinh viên chỉ đăng ký trong thời gian mở đăng ký; không trùng lịch; tối đa 25 tín chỉ/học kỳ; không đăng ký lớp đã đủ sĩ số. Đăng ký thành công gửi email xác nhận. Sinh viên được hủy trước khi hết đợt. Phòng đào tạo xem danh sách sinh viên từng lớp.
>
> **NFR trong ví dụ:** một sinh viên đăng ký ≤ 5 giây (điều kiện bình thường); email ≤ 1 phút. Yêu cầu 500 người cùng lúc là NFR hiệu năng riêng — không thuộc phạm vi chứng minh của luồng AI phân tích / lập kế hoạch.



### Sơ đồ

```mermaid
flowchart TD
  de["Đề đăng ký học phần · Không LLM"]
  wiz["Chọn nguồn · Không LLM"]
  what["BA khởi chạy phân tích"]
  rule["Chuẩn hóa FR · luật"]
  emb["Truy hồi · Embedding · Ollama"]
  llm1["Diễn giải / mâu thuẫn / tóm tắt hiểu yêu cầu · Chat · Alibaba"]
  asm["SRS đề xuất · engine ghép"]
  g1["Gate 1: BA → PO"]
  srs["SRS baseline"]
  how["PM khởi chạy lập kế hoạch"]
  wbs["WBS · Chat · Alibaba · lỗi thì luật"]
  rest["Phụ thuộc → kế hoạch · luật"]
  g2["Gate 2: PM → PO"]
  ready["Baseline kế hoạch"]
  next["Bước tiếp: Development / board · Không LLM"]
  rej["Từ chối Gate 1 → tóm tắt lại hiểu yêu cầu · Chat · Alibaba"]

  de --> wiz --> what --> rule --> emb --> llm1 --> asm --> g1
  g1 -->|Duyệt| srs --> how --> wbs --> rest --> g2
  g1 -->|Từ chối| rej --> llm1
  g2 -->|Duyệt| ready --> next
  g2 -->|Từ chối| wbs
```




| #   | Khi nào                | Ai       | Ở đâu    | Hệ thống                                                   | Chạy bằng          |
| --- | ---------------------- | -------- | -------- | ---------------------------------------------------------- | ------------------ |
| 1   | Sau tạo dự án AI       | BA       | Wizard   | Snapshot đề                                                | Không LLM          |
| 2   | Khởi chạy phân tích    | BA       | Theo dõi | Chuẩn hóa FR                                               | Luật               |
| 3   | Phân tích              | Hệ thống | Nền      | Vector + đoạn liên quan                                    | Embedding · Ollama |
| 4   | Phân tích              | Hệ thống | Nền      | Diễn giải, mâu thuẫn, bản hiểu yêu cầu. SRS do engine ghép | Chat · Alibaba     |
| 5   | Có đề xuất             | BA → PO  | Duyệt    | Gate 1                                                     | Người duyệt        |
| 6   | PO duyệt               | —        | —        | SRS baseline                                               | Không LLM          |
| 7   | Khởi chạy lập kế hoạch | PM       | Theo dõi | WBS                                                        | Chat · Alibaba     |
| 8   | Lập kế hoạch           | Hệ thống | Nền      | Phụ thuộc → lịch → kế hoạch                                | Luật               |
| 9   | Có kế hoạch            | PM → PO  | Duyệt    | Gate 2                                                     | Người duyệt        |
| 10  | Sau baseline kế hoạch  | Dev / QA | Board    | Kéo thẻ, TC, Confirm Done                                  | Không LLM          |


PO từ chối Gate 1 (thiếu ngoại lệ “lớp đầy”) → BA khởi chạy lại phân tích; ngữ cảnh còn thì tóm tắt lại hiểu yêu cầu rồi engine ghép lại SRS, không tách FR từ đầu.