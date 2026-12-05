# Plan: RAG HOW học kinh nghiệm đóng dự án (whitelist) + corpus lịch sử đủ cho Planning

## 1. Mục tiêu & phạm vi

### 1.1 Objective

- **Type:** Feature / Architecture (AI Project — HOW retrieval + staffing context)
- **Business reason:** Khi tạo dự án mới (phase HOW / phân công), hệ thống cần tận dụng kinh nghiệm thật từ dự án đã đóng để gợi ý người–role–tech **chính xác hơn**, không phụ thuộc CV/manual mỏng.
- **Technical reason:** Hiện `closed_board` đã ghi PE vào UserProfile, SNAP `fieldProjection` đã map khá đủ (`role`, `domain`, `months`, `projectName`, `work`, `technologies`, `summary`) — nhưng **RAG `employee_history` chỉ embed `role + domain + months`**, và **close path chưa set `domain`**. Gap retrieval → LLM/HOW thiếu ngữ cảnh dù dữ liệu đã có.
- **Expected outcome:** (1) Close dự án ghi PE whitelist đủ field hữu ích cho planning; (2) HOW RAG index text giàu hơn từ history đã project; (3) Matching/RAG dùng cùng whitelist — **không** nuốt full `closureSnapshot` / KPI báo cáo.

### 1.2 Success Criteria — Definition of Done

- [ ] Sau `POST /projects/:id/complete`, mỗi member đủ điều kiện có PE `source=closed_board` gồm tối thiểu: `name`, `role`, `work`, `months` (nếu có ngày), `technologies` (nếu có stack/tags), và `domain` khi project có nguồn domain thật (không bịa).
- [ ] `buildCorpusFromSnapshot` (phase HOW) sinh `employee_history` text chứa ≥ 3 phần trong {role, domain, months, projectName|work, technologies} khi field có trong SNAP history — unit assert fixture.
- [ ] `retrieveKeyword` / intent `history_snippet` vẫn chỉ trả `employee_history` (không lẫn SRS).
- [ ] Soft history bonus matching vẫn **≤ 0.1** (RULE-HOW-02) — unit `matchingFit` không đổi trần.
- [ ] Không có docType mới bắt buộc cho MVP; không index `closeNotes`, velocity, defectRate, worklog raw, CR list, process WIP.
- [ ] Unit: `node --test services/project-service/tests/boardCloseExperience*.test.js` (hoặc file mới) + `node --test services/ai-project-planning-service/tests/*buildCorpus*` / employee_history — pass.
- [ ] Smoke: complete 1 project lab (hoặc fixture) → SNAP HOW ingest → query history_snippet trả snippet có tech hoặc projectName khi có trong PE.

### 1.3 In-Scope

- Enrich `buildClosedBoardExperiences` / `persistClosedProjectExperiences`: map `domain` từ nguồn project thật; giữ whitelist PE hiện có + summary compact.
- Mở rộng text builder `employee_history` trong `buildCorpusFromSnapshot.js` (HOW-only).
- (Tuỳ chọn cùng PR) đảm bảo `fieldProjection` history luôn forward đủ field đã có (regression guard).
- Unit tests + mirror nếu cần.
- Doc ngắn trong plan / comment **why** whitelist (không markdown user-facing mới trừ khi review yêu cầu).

### 1.4 Out-of-Scope

- Index full `closureSnapshot` / Closure Report UI / KPI dashboard vào Qdrant.
- Index wiki, chat, file upload, worklog từng dòng, sprint review notes, closeNotes.
- Nâng trần soft history > 0.1 hoặc đổi score formula lớn.
- Backfill hàng loạt mọi project đã closed trong production (có thể STEP riêng sau gate).
- Public REST mới; đổi contract browser Closure Report.
- WHAT-phase corpus (giữ cấm `employee_history` trong WHAT).
- Agent Core / JEV / LangGraph graph rewrite.

---

## 2. Files Affected

### 2.1 CREATE

- `services/project-service/tests/boardCloseExperience.domain.test.js` (hoặc mở rộng test hiện có) — domain + tech whitelist
- `services/ai-project-planning-service/tests/employeeHistoryCorpus.test.js` — text richness HOW corpus

### 2.2 MODIFY

- `services/project-service/src/utils/project/boardCloseExperience.js` — set `domain` khi có nguồn thật; giữ cap technologies
- `services/project-service/src/services/closedBoardExperience.service.js` — truyền domain/category từ project vào builder
- `services/ai-project-planning-service/src/retrieval/buildCorpusFromSnapshot.js` — `employee_history` text template giàu hơn
- (guard) `services/project-service/src/utils/aiAnalysis/pipeline/fieldProjection.js` — chỉ nếu thiếu forward field; không đổi PII policy
- (nếu cần) `services/ai-project-planning-service/src/engines/matchingFit.js` — chỉ nếu tech/domain đã có trong history nhưng chưa đọc field mới (ưu tiên không đụng nếu đã cover)

### 2.3 DELETE

- none

### 2.4 DO NOT MODIFY

- `client/src/features/projects/hub/reports/**` (Closure Report UI)
- `services/project-service/src/utils/project/projectCloseSnapshot.js` schema 7 nhóm (không đổ KPI vào PE)
- `services/ai-project-planning-service/src/retrieval/buildCorpusFromSnapshot.js` WHAT filter allowlist (không mở history sang WHAT)
- Auth / gateway permissions / JWT
- Qdrant collection naming / docker-stack infra (trừ khi ingest fail do schema metadata — tránh)
- Soft-cap constant 0.1 trong matching (không raise)

### 2.5 Dependency / Impact

```text
project complete
  → projectClose.service (closureSnapshot — unchanged for RAG)
  → closedBoardExperience.service
       → boardCloseExperience (PE whitelist + domain)
       → user-service appendClosedBoardExperience (UserProfile)
  ↓
AI Planning SNAP pack (fieldProjection employees.history)
  ↓
preparePhaseRagContext (HOW)
  → buildCorpusFromSnapshot (employee_history rich text)
  → ingestSnapshotToQdrant
  ↓
retrieve (history_snippet) → HOW engines / LLM context
  + matchingFit soft bonus ≤0.1 (deterministic, parallel path)
```

Blast radius: project-service close path + APS retrieval HOW. Không đụng FE report. Deploy: build/update `project-service` + `ai-project-planning-service` (từng service).

### 2.6 Nguồn dữ liệu

#### Sinh request / route mới?

| Loại | Kết luận |
|------|----------|
| **HTTP public / browser** | Không |
| **Route REST mới (service)** | Không |
| **Query / S2S nội bộ** | Giữ S2S `appendClosedBoardExperience` hiện có |

#### Client request

N/A — không đổi browser API. Close vẫn `POST /projects/:id/complete`.

#### Nguồn gốc field → PE / RAG text

| Consumer field | Nguồn | Ghi chú |
|----------------|-------|---------|
| `name` | `Project.title` / board title | Đã có |
| `role` | `ProjectRole.label/key` | Đã có |
| `work` | fact line done/total + hạn | Đã có |
| `months` / `year` | start/end project dates | Đã có |
| `technologies` | task tags user ∪ `technicalSetup.stack` | Đã có |
| `summary.*` | `closureSnapshot.resources.byUser` | Đã có (compact) |
| `domain` | **mới:** `capability.primaryDomain` không — dùng project: `category` / `customer.industry` / tag domain đã lưu trên project nếu field tồn tại; **không** NLP bịa | Bắt buộc RULE không invent |
| RAG text | SNAP `projected.employees[].history[]` | Expand join fields có giá trị |

#### Payload response

- Không đổi public response.
- PE UserProfile additive fields đã có trong schema.

#### Tối ưu response

- N/A public. Nội bộ: RAG doc text cap độ dài (vd. ≤ 500–800 chars/history row); technologies ≤ 40 (đã có).

---

## 3. Thiết kế & trách nhiệm module

### 3.1 Architecture

```text
completeProject
  → persistClosedProjectExperiences
       → buildClosedBoardExperiences (whitelist PE)
       → userService.appendClosedBoardExperience
  …
HOW preparePhaseRagContext
  → buildCorpusFromSnapshot (employee_history)
  → embed / Qdrant upsert
  → retrieve history_snippet
```

### 3.2 Responsibility

| Layer / Module | Responsibility | Must not |
|----------------|----------------|----------|
| `boardCloseExperience` | Build PE rows từ membership + tasks + stack + byUserSummary + domain nguồn thật | Đọc/ghi Qdrant; nhét KPI tổng dự án |
| `closedBoardExperience.service` | Load memberships/tasks/project; gọi append S2S | Business matching |
| `user-service` PE | Persist idempotent theo `evidenceBoardId` | Embed |
| `fieldProjection` | Whitelist history vào SNAP (no PII email) | Invent domain |
| `buildCorpusFromSnapshot` | Serialize history → `employee_history` docs HOW | Index closureSnapshot; WHAT phase |
| `matchingFit` | Soft bonus ≤0.1 từ history tech/domain/role | Raise cap |

### 3.3 Data Flow

```text
Closed project facts
  → PE (UserProfile) [suggested]
  → (verify HITL optional, existing)
  → SNAP employees.history
  → Qdrant employee_history (HOW ingest)
  → retrieval / matching when planning new project
```

### 3.4 Business Rules

- **RULE-PE-01 (whitelist):** Chỉ học field phục vụ staffing/planning: role, domain, duration, project name, work one-liner, technologies, compact quality summary. Cấm: velocity, defectRate, planned/actual hours tổng dự án, closeNotes, CR dump, process WIP, worklog raw.
- **RULE-PE-02 (no invent):** `domain` chỉ set khi có field project/capability nguồn; thiếu → omit.
- **RULE-PE-03 (watcher):** Watcher/no-role + 0 task → skip (giữ as-is).
- **RULE-RAG-HOW-01:** `employee_history` chỉ HOW corpus; text gồm các phần có data, không pad rỗng.
- **RULE-HOW-02:** Soft history bonus matching ≤ 0.1 — RAG giàu hơn ≠ tăng điểm trần.
- **RULE-RAG-02:** Ingest từ SNAP projection, không live-read UserProfile lúc retrieve (giữ RULE-09 snapshot bind).

### 3.5 Constraints

- Microservice: PE persist = user-service; RAG = ai-project-planning-service; close = project-service.
- Không public API break; schema PE additive đã tồn tại.
- Swarm: build/update đúng 2 service khi implement.

### 3.6 Text template đề xuất (`employee_history`)

```text
[role] | [domain] | [N months] | project:[projectName] | [work] | tech:[t1, t2, ...] | q:reopen=R early=Eh reest=C
```

Chỉ nối segment có giá trị. Truncate an toàn.

---

## 4. Thứ tự triển khai

### 4.1 Dependency

```text
STEP 1 (PE domain + tests)
  → STEP 2 (corpus text expand + tests)
  → STEP 3 (guard projection / matching smoke)
  → STEP 4 (optional backfill lab only)
```

### 4.2 Steps

#### STEP 1 — Enrich closed_board PE `domain` + regression PE shape

- **Objective:** Close path ghi domain thật khi có; không phá field hiện có.
- **Files:** MODIFY `boardCloseExperience.js`, `closedBoardExperience.service.js`; CREATE/MODIFY tests project-service
- **Implementation:** Truyền `domainCandidate` từ project (`category`, hoặc field industry/domain nếu model có). Normalize trim ≤80. Unit: có category → PE.domain; không → omit.
- **Dependencies:** none
- **Expected result:** PE append chứa có domain trên fixture.
- **Validation:** `node --test services/project-service/tests/boardCloseExperience*.test.js`
- **Review Gate:** `Implement step 1 only. Stop for review.`

#### STEP 2 — Expand HOW `employee_history` corpus text

- **Objective:** RAG index đủ field history đã có trong SNAP.
- **Files:** MODIFY `buildCorpusFromSnapshot.js`; CREATE `employeeHistoryCorpus.test.js`
- **Implementation:** Thay join `role/domain/months` bằng template §3.6; giữ HOW-only filter; cap length.
- **Dependencies:** Step 1 (để domain có trong PE → SNAP → corpus)
- **Expected result:** Fixture history với tech+projectName xuất hiện trong doc.text.
- **Validation:** `node --test services/ai-project-planning-service/tests/employeeHistoryCorpus.test.js`
- **Review Gate:** `Implement step 2 only. Stop for review.`

#### STEP 3 — Guard projection + matching soft-cap

- **Objective:** SNAP vẫn forward technologies/summary/work; matchingFit ≤0.1.
- **Files:** READ `fieldProjection.js`, `matchingFit.js`; MODIFY chỉ nếu thiếu assert/forward
- **Implementation:** Unit assert history map; matchingFit tech hit vẫn cap 0.1.
- **Dependencies:** Step 2
- **Expected result:** Tests xanh; không đổi trần điểm.
- **Validation:** `node --test services/project-service/tests/*fieldProjection*` (nếu có) + matchingFit tests; hoặc thêm minimal test
- **Review Gate:** `Implement step 3 only. Stop for review.`

#### STEP 4 — (Optional) Lab backfill / smoke ingest

- **Objective:** 1 project closed lab → re-pack SNAP → HOW ingest → retrieve có tech/projectName.
- **Files:** Script `.tmp` hoặc manual runbook — không production backfill all
- **Dependencies:** Step 1–3
- **Expected result:** Smoke log pass
- **Validation:** Manual APS prepare HOW + keyword/history retrieve trên snapshot lab

### 4.3 Review Gates

- Sau Step 1, 2, 3: **STOP** — `Implement step N only. Stop for review.`

---

## 5. Test Plan

### 5.1 Unit

- PE builder: domain present/absent; watcher skip; technologies capped; summary compact only.
- Corpus: rich text includes tech/projectName; omits empty segments; WHAT phase vẫn loại `employee_history`.
- matchingFit: soft bonus ≤ 0.1 với history đầy đủ.

### 5.2 Integration

- (Lab) complete project → UserProfile PE có domain/tech → (nếu pipeline sẵn) SNAP pack chứa history fields.

### 5.3 Smoke

- HOW `preparePhaseRagContext` / ingest trên snapshot fixture chứa `employee_history` count > 0 và text length > baseline cũ.

### 5.4 Regression

- Closure Report FE không đổi.
- WHAT corpus không chứa history docs.
- Complete project vẫn tạo `closureSnapshot` như cũ.

### 5.5 Mock / Fixture

- **Fixture PE/history:** role=backend_developer, domain=smart_city|iot, months=8, projectName=HTDTTMSCP, technologies=[TypeScript,MongoDB], summary.reopenCount=1
- **Mock:** không cần Qdrant live cho unit corpus (pure function)

### 5.6 Commands

```bash
node --test services/project-service/tests/boardCloseExperience*.test.js
node --test services/ai-project-planning-service/tests/employeeHistoryCorpus.test.js
node --test services/ai-project-planning-service/tests/matchingFit*.test.js
# nếu đụng projection:
node --test services/project-service/tests/*fieldProjection*.test.js
# security (nếu đụng env/token — thường skip):
# bash devops/scripts/security/check-security-env.sh
```

Deploy sau merge (disk-light):

```bash
bash devops/swarm/build-local-images.sh project-service
docker service update --force --update-parallelism 1 --update-order start-first atrium_project-service
bash devops/swarm/build-local-images.sh ai-project-planning-service
docker service update --force --update-parallelism 1 --update-order start-first atrium_ai-project-planning-service
```

### 5.7 Pass Criteria

- [ ] Unit PE + corpus + soft-cap pass
- [ ] WHAT không index employee_history
- [ ] Không field KPI báo cáo trong PE/RAG text
- [ ] Soft history ≤ 0.1
- [ ] Smoke lab (nếu chạy) retrieve có tech hoặc project name

---

## 6. Risk & trade-off

### 6.1 Risks

| Risk | Impact | Probability | Trigger | Mitigation | Fallback |
|------|--------|-------------|---------|------------|----------|
| Domain bịa / sai | Medium | Medium | Map từ title NLP | Chỉ field project thật; omit nếu thiếu | Bỏ STEP domain |
| Corpus text quá dài → noise / cost embed | Medium | Low | Nhiều tech + work dài | Cap chars + tech≤40 | Rút còn role\|domain\|tech |
| Matching overly biased by old projects | Medium | Medium | Soft+RAG cùng chiều | Giữ soft ≤0.1; RAG chỉ context LLM | Feature flag text richness |
| Scope creep → index full closureSnapshot | High | Medium | “học hết báo cáo” | §1.4 + RULE-PE-01 | Reject PR |
| Old PE thiếu domain/tech | Low | High | Project closed trước change | Optional lab backfill; prod backfill out-of-scope | Chỉ dự án đóng sau merge |

### 6.2 Trade-off

- **Decision:** Làm giàu **cùng** `employee_history` + PE whitelist hiện có; không tạo collection/`docType` mới ở MVP.
- **Alternative:** (A) Index full closure report; (B) docType `employee_history_rich` tách; (C) chỉ nâng matching, bỏ RAG.
- **Reason:** (A) nhiễu + PII/ops; (B) phức tạp catalog; (C) bỏ qua LLM HOW context. Enrich text trên docType sẵn = blast radius nhỏ, đúng SoT SNAP.

### 6.3 Security

- Không embed email/userId vào text corpus (giữ empKey opaque trong sourceId).
- Không log full PE trong APS.
- Không public route mới; S2S giữ internal token.

### 6.4 Rollback

- Revert commits Step 1–2; corpus quay text mỏng; PE domain omit — tương thích cũ.
- Qdrant: re-ingest snapshot sau revert (docs cũ bị thay khi ingest lại theo snapshotId).

### 6.5 Observability

- Log close: count PE appended (đã có warn khi fail).
- Log HOW ingest: count docs theo docType `employee_history` (nếu logger sẵn — không bắt buộc metrics mới).

---

## Tóm tắt quyết định whitelist (cho PO/BA)

| Học / đưa vào RAG HOW | Không học |
|------------------------|-----------|
| Role, domain (thật), months, tên dự án, work 1 dòng, technologies, summary reopen/early/reEstimate | Velocity, defect rate, giờ KH/TT tổng, closeNotes, sprint notes, CR dump, process/WIP, worklog raw, toàn bộ Closure Report charts |

**Bước tiếp theo khi approve:** `Implement step 1 only. Stop for review.`
