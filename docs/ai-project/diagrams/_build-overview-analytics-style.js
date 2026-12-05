/**
 * Atrium AI Project overview — layout theo ảnh tham chiếu LangGraph orchestration:
 * top = vòng đời nghiệp vụ; center = StateGraph runtime; trái = input/snap/state;
 * phải = RAG; dưới = reliability + approval.
 */
const fs = require('fs');
const path = require('path');

const W = 2400;
const H = 1520;

function pill(x, y, w, label) {
  return `
    <rect x="${x}" y="${y}" width="${w}" height="26" rx="8" fill="#f0f9ff" stroke="#bae6fd"/>
    <text class="t it" x="${x + w / 2}" y="${y + 17}" text-anchor="middle">${label}</text>`;
}

function lifeStep(x, y, w, n, title, sub) {
  return `
    <rect x="${x}" y="${y}" width="${w}" height="64" rx="10" fill="#fff" stroke="#7dd3fc"/>
    <text class="t bn" x="${x + w / 2}" y="${y + 24}" text-anchor="middle" style="font-size:13px">${n}. ${title}</text>
    <text class="t id" x="${x + w / 2}" y="${y + 46}" text-anchor="middle">${sub}</text>`;
}

const svg = `<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}">
  <defs>
    <style type="text/css"><![CDATA[
      .t { font-family: "Segoe UI", "Noto Sans", Arial, sans-serif; }
      .h1 { font-size: 30px; font-weight: 700; fill: #0c4a6e; }
      .sub { font-size: 14px; fill: #64748b; }
      .bn { font-size: 15px; font-weight: 700; fill: #0c4a6e; }
      .bs { font-size: 12px; fill: #64748b; }
      .bv { font-size: 12px; fill: #0369a1; font-weight: 600; }
      .it { font-size: 12px; font-weight: 600; fill: #0f172a; }
      .id { font-size: 11px; fill: #64748b; }
      .llm { font-size: 13px; font-weight: 700; fill: #fff; }
      .note { font-size: 11px; fill: #475569; }
      .sm { font-size: 10px; fill: #64748b; }
    ]]></style>
    <marker id="a" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse">
      <path d="M0 0 L10 5 L0 10 z" fill="#0369a1"/>
    </marker>
    <marker id="ar" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse">
      <path d="M0 0 L10 5 L0 10 z" fill="#dc2626"/>
    </marker>
    <marker id="ag" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse">
      <path d="M0 0 L10 5 L0 10 z" fill="#0d9488"/>
    </marker>
    <filter id="sh" x="-2%" y="-2%" width="104%" height="108%">
      <feDropShadow dx="0" dy="1" stdDeviation="2.2" flood-color="#0c4a6e" flood-opacity="0.08"/>
    </filter>
  </defs>

  <rect width="${W}" height="${H}" fill="#f0f9ff"/>
  <text class="t h1" x="40" y="40">Atrium AI Project</text>
  <text class="t sub" x="40" y="64">Hai giai đoạn · có người duyệt · điều phối agent — quy trình tổng quát</text>

  <!-- ========== TOP: Vòng đời nghiệp vụ ========== -->
  <g filter="url(#sh)">
    <rect x="40" y="84" width="2320" height="150" rx="16" fill="#fff" stroke="#bae6fd"/>
    <text class="t bn" x="60" y="112">Vòng đời nghiệp vụ (SoT)</text>
    <text class="t bs" x="320" y="112">Gate 1/2 = project-service (HTTP Pack) — ngoài graph</text>

    ${lifeStep(56, 130, 165, '1', 'Input', 'Gói yêu cầu')}
    ${lifeStep(246, 130, 165, '2', 'Normalize', 'DQ / clean')}
    ${lifeStep(436, 130, 165, '3', 'Snapshot', 'Đóng băng')}
    ${lifeStep(626, 130, 195, '4', 'WHAT', 'SRS / FR / UC')}
    ${lifeStep(846, 130, 175, '5', 'Gate 1', 'BA → PO Pack')}
    ${lifeStep(1046, 130, 195, '6', 'HOW', 'WBS / schedule')}
    ${lifeStep(1266, 130, 175, '7', 'Feasibility', 'Whole-plan')}
    ${lifeStep(1466, 130, 175, '8', 'Gate 2', 'PM → PO Pack')}
    ${lifeStep(1666, 130, 175, '9', 'Materialize', 'Tạo project')}
    ${lifeStep(1866, 130, 175, '10', 'Ready', 'Baseline')}

    <!-- forward arrows between life steps -->
    <path d="M221 162 H246" stroke="#7dd3fc" stroke-width="6" stroke-linecap="round"/>
    <path d="M411 162 H436" stroke="#7dd3fc" stroke-width="6" stroke-linecap="round"/>
    <path d="M601 162 H626" stroke="#7dd3fc" stroke-width="6" stroke-linecap="round"/>
    <path d="M821 162 H846" stroke="#7dd3fc" stroke-width="6" stroke-linecap="round"/>
    <path d="M1021 162 H1046" stroke="#7dd3fc" stroke-width="6" stroke-linecap="round"/>
    <path d="M1241 162 H1266" stroke="#7dd3fc" stroke-width="6" stroke-linecap="round"/>
    <path d="M1441 162 H1466" stroke="#7dd3fc" stroke-width="6" stroke-linecap="round"/>
    <path d="M1641 162 H1666" stroke="#7dd3fc" stroke-width="6" stroke-linecap="round"/>
    <path d="M1841 162 H1866" stroke="#7dd3fc" stroke-width="6" stroke-linecap="round"/>

    <!-- reject loops -->
    <path d="M933 194 V214 H723 V194" fill="none" stroke="#dc2626" stroke-width="1.6" marker-end="url(#ar)"/>
    <text class="t sm" x="828" y="228" text-anchor="middle" fill="#dc2626">Reject → WHAT</text>
    <path d="M1553 194 V214 H1143 V194" fill="none" stroke="#dc2626" stroke-width="1.6" marker-end="url(#ar)"/>
    <text class="t sm" x="1348" y="228" text-anchor="middle" fill="#dc2626">Reject → HOW</text>

    <text class="t id" x="2060" y="162">Alibaba Cloud API</text>
  </g>

  <!-- ========== LEFT COLUMN ========== -->
  <g filter="url(#sh)">
    <rect x="40" y="260" width="380" height="200" rx="14" fill="#fff" stroke="#bae6fd"/>
    <text class="t bn" x="60" y="290">1. INPUT / NORMALIZE</text>
    <text class="t bv" x="60" y="312">Chuẩn hóa đầu vào</text>
    <text class="t id" x="60" y="340">Files / Pack · Requirements · Org context</text>
    <text class="t id" x="60" y="362">Validate schema · DQ · dedupe · map fields</text>
    <text class="t note" x="60" y="396">Xử lý: thu thập gói thô → hàng canonical</text>
    <text class="t note" x="60" y="420">trước khi đóng băng Snapshot.</text>
  </g>

  <g filter="url(#sh)">
    <rect x="40" y="480" width="380" height="180" rx="14" fill="#fff" stroke="#bae6fd"/>
    <text class="t bn" x="60" y="510">2. SNAPSHOT</text>
    <text class="t bv" x="60" y="532">Đóng băng nguồn dùng chung</text>
    <text class="t id" x="60" y="560">snapshotId · corpusVersion · run bind</text>
    <text class="t id" x="60" y="582">Boundary: mọi projection / RAG sau SNAP</text>
    <text class="t note" x="60" y="616">WHAT &amp; HOW dùng cùng snapshot bất biến.</text>
  </g>

  <g filter="url(#sh)">
    <rect x="40" y="680" width="380" height="280" rx="14" fill="#fff" stroke="#bae6fd"/>
    <text class="t bn" x="60" y="710">3. STATE &amp; PERSISTENCE</text>
    <text class="t bv" x="60" y="732">Hai kênh SoT — không trộn</text>
    <rect x="60" y="752" width="340" height="56" rx="10" fill="#f0f9ff" stroke="#bae6fd"/>
    <text class="t it" x="230" y="774" text-anchor="middle">State trong phase</text>
    <text class="t id" x="230" y="794" text-anchor="middle">Kênh dùng chung · gộp kết quả tool</text>
    <rect x="60" y="820" width="340" height="56" rx="10" fill="#f0f9ff" stroke="#7dd3fc"/>
    <text class="t it" x="230" y="842" text-anchor="middle">Trạng thái phiên chạy</text>
    <text class="t id" x="230" y="862" text-anchor="middle">Tạm dừng / tiếp tục trong lần chạy</text>
    <rect x="60" y="888" width="340" height="56" rx="10" fill="#e0f2fe" stroke="#0284c7"/>
    <text class="t it" x="230" y="910" text-anchor="middle">Pack (Mongo)</text>
    <text class="t id" x="230" y="930" text-anchor="middle">Artifact · phiên bản · stamp Gate 1/2</text>
  </g>

  <!-- ========== CENTER: LANGGRAPH RUNTIME ========== -->
  <g filter="url(#sh)">
    <rect x="450" y="260" width="1180" height="700" rx="16" fill="#fff" stroke="#0284c7" stroke-width="2"/>
    <text class="t bn" x="470" y="292">4. ĐIỀU PHỐI AGENT — WHAT / HOW</text>
    <text class="t bs" x="470" y="314">Vòng chuẩn bị → chọn tool → chạy → đánh giá → quyết định bước tiếp</text>

    <!-- vertical flow boxes -->
    <rect x="490" y="336" width="520" height="56" rx="10" fill="#f0f9ff" stroke="#bae6fd"/>
    <text class="t it" x="750" y="360" text-anchor="middle">Chuẩn bị ngữ cảnh phase</text>
    <text class="t id" x="750" y="380" text-anchor="middle">Nạp state · truy hồi ngữ nghĩa · danh mục tool</text>

    <path d="M750 392 V410" stroke="#0369a1" stroke-width="2" marker-end="url(#a)"/>

    <rect x="490" y="410" width="520" height="56" rx="10" fill="#0284c7"/>
    <text class="t llm" x="750" y="434" text-anchor="middle">LLM: chọn hành động / tool</text>
    <text class="t llm" x="750" y="454" text-anchor="middle" style="font-size:11px;font-weight:600">Alibaba Cloud API · quyết định tool</text>

    <path d="M750 466 V484" stroke="#0369a1" stroke-width="2" marker-end="url(#a)"/>

    <rect x="490" y="484" width="520" height="120" rx="10" fill="#ecfdf5" stroke="#0d9488" stroke-width="1.5"/>
    <text class="t it" x="750" y="510" text-anchor="middle">Định tuyến &amp; thực thi</text>
    <text class="t id" x="750" y="530" text-anchor="middle">Chạy song song · gộp kết quả vào state phase</text>
    ${pill(520, 548, 200, '5a Công cụ đơn')}
    ${pill(760, 548, 220, '5b Nhóm section')}
    <text class="t sm" x="620" y="592" text-anchor="middle">(+ điểm dừng WBS)</text>
    <text class="t sm" x="870" y="592" text-anchor="middle">(+ điểm dừng FR)</text>

    <path d="M750 604 V622" stroke="#0369a1" stroke-width="2" marker-end="url(#a)"/>

    <rect x="490" y="622" width="520" height="56" rx="10" fill="#f0f9ff" stroke="#bae6fd"/>
    <text class="t it" x="750" y="646" text-anchor="middle">Kiểm cổng nội bộ · ghép kết quả</text>
    <text class="t id" x="750" y="666" text-anchor="middle">chấm đủ / thiếu · evidence · coverage</text>

    <path d="M750 678 V696" stroke="#0369a1" stroke-width="2" marker-end="url(#a)"/>

    <rect x="490" y="696" width="520" height="72" rx="10" fill="#fef3c7" stroke="#d97706" stroke-width="1.5"/>
    <text class="t it" x="750" y="722" text-anchor="middle">Quyết định bước tiếp</text>
    <text class="t id" x="750" y="744" text-anchor="middle">đủ? · còn lỗ hổng? · hết ngân sách? · chờ người?</text>

    <!-- branches from Decide -->
    <path d="M750 768 V790" stroke="#0369a1" stroke-width="2" marker-end="url(#a)"/>
    <rect x="560" y="790" width="380" height="48" rx="10" fill="#ecfdf5" stroke="#0d9488"/>
    <text class="t it" x="750" y="820" text-anchor="middle">Hoàn tất phase → đầu ra WHAT / HOW</text>

    <!-- retry loop back to LLM -->
    <path d="M490 732 H450 V438 H490" fill="none" stroke="#0369a1" stroke-width="2" marker-end="url(#a)"/>
    <text class="t bv" x="430" y="580" text-anchor="middle" transform="rotate(-90 430 580)">bù lỗ hổng → LLM</text>

    <!-- right side of center: 5a/5b detail panels -->
    <rect x="1040" y="336" width="560" height="200" rx="12" fill="#fff" stroke="#0284c7" stroke-width="1.4"/>
    <text class="t bn" x="1060" y="364" style="font-size:13px">5a. CÔNG CỤ ĐƠN</text>
    <text class="t id" x="1060" y="388">Tính toán / kiểm tra / truy hồi một bước</text>
    ${pill(1060, 408, 140, 'Tool đơn')}
    ${pill(1214, 408, 180, 'Nhóm tool đơn')}
    ${pill(1408, 408, 160, 'Danh sách tool')}
    <text class="t note" x="1060" y="468">Chạy song song với nhóm section khi cần</text>
    <text class="t note" x="1060" y="492">LLM không tự tính tay — gọi tool</text>
    <text class="t sm" x="1060" y="520">Hai đường đều hợp lệ — không “đúng hơn” nhau</text>

    <rect x="1040" y="556" width="560" height="200" rx="12" fill="#fff" stroke="#0d9488" stroke-width="1.4"/>
    <text class="t bn" x="1060" y="584" style="font-size:13px">5b. NHÓM SECTION</text>
    <text class="t id" x="1060" y="608">Chạy nhiều phần độc lập rồi gộp kết quả</text>
    ${pill(1060, 628, 140, 'WHAT sections')}
    ${pill(1214, 628, 130, 'HOW sections')}
    ${pill(1358, 628, 80, 'WBS')}
    ${pill(1452, 628, 70, 'UC')}
    <text class="t note" x="1060" y="688">Mỗi section: pipeline riêng → áp dụng phần dùng chung</text>
    <text class="t note" x="1060" y="712">Fan-out độc lập rồi hợp nhất vào state phase</text>
    <text class="t sm" x="1060" y="740">Không bắt buộc mọi thứ thành công cụ đơn</text>

    <!-- HITL strip -->
    <rect x="1040" y="776" width="560" height="60" rx="10" fill="#e0f2fe" stroke="#7dd3fc"/>
    <text class="t it" x="1320" y="802" text-anchor="middle">Trong lần chạy: tạm dừng hỏi người → tiếp tục cùng phiên</text>
    <text class="t id" x="1320" y="824" text-anchor="middle">Điểm dừng FR/WBS thuộc phase · Gate duyệt Pack nằm ngoài</text>

    <!-- wait/block outs -->
    <rect x="490" y="860" width="250" height="70" rx="10" fill="#fef2f2" stroke="#fca5a5"/>
    <text class="t it" x="615" y="888" text-anchor="middle">Chưa đủ / bị chặn</text>
    <text class="t id" x="615" y="910" text-anchor="middle">chờ người hoặc dừng thiếu</text>
    <rect x="760" y="860" width="250" height="70" rx="10" fill="#fef2f2" stroke="#fca5a5"/>
    <text class="t it" x="885" y="888" text-anchor="middle">Chờ bên ngoài</text>
    <text class="t id" x="885" y="910" text-anchor="middle">tạm dừng · tiếp tục phiên</text>

    <path d="M620 768 V860" stroke="#dc2626" stroke-width="1.5" marker-end="url(#ar)"/>
    <path d="M880 768 V860" stroke="#dc2626" stroke-width="1.5" marker-end="url(#ar)"/>

    <!-- links from Route to 5a/5b -->
    <path d="M1010 560 H1040" stroke="#0d9488" stroke-width="2" marker-end="url(#ag)"/>
    <path d="M1010 500 H1040" stroke="#0369a1" stroke-width="2" marker-end="url(#a)"/>
  </g>

  <!-- ========== RIGHT: RAG ========== -->
  <g filter="url(#sh)">
    <rect x="1660" y="260" width="700" height="420" rx="14" fill="#fff" stroke="#7dd3fc" stroke-width="1.5"/>
    <text class="t bn" x="1680" y="292">6. CONTEXT / HYBRID RAG</text>
    <text class="t bv" x="1680" y="314">Shared WHAT+HOW · required bind + 2-step · Agentic giới hạn</text>

    <rect x="1680" y="336" width="660" height="48" rx="10" fill="#f0f9ff" stroke="#bae6fd"/>
    <text class="t it" x="2010" y="366" text-anchor="middle">Query + intent + scope (state · chat)</text>

    <path d="M2010 384 V400" stroke="#0369a1" stroke-width="2" marker-end="url(#a)"/>

    ${pill(1680, 404, 160, 'Exact ID')}
    ${pill(1860, 404, 180, 'Từ khóa')}
    ${pill(2060, 404, 180, 'Vector / ngữ nghĩa')}

    <path d="M2010 430 V450" stroke="#0369a1" stroke-width="2" marker-end="url(#a)"/>

    <rect x="1680" y="450" width="660" height="48" rx="10" fill="#f0f9ff" stroke="#bae6fd"/>
    <text class="t it" x="2010" y="480" text-anchor="middle">Fusion (RRF) → Rerank → contextPackage</text>

    <path d="M2010 498 V516" stroke="#0369a1" stroke-width="2" marker-end="url(#a)"/>

    <rect x="1680" y="516" width="660" height="72" rx="10" fill="#e0f2fe" stroke="#7dd3fc"/>
    <text class="t it" x="2010" y="546" text-anchor="middle">Evidence + source refs</text>
    <text class="t id" x="2010" y="570" text-anchor="middle">Trích dẫn · liên kết tài liệu · gắn snapshotId</text>

    <text class="t note" x="1680" y="620">Nạp vào Prepare context (block 4) trước LLM chọn hành động.</text>
    <text class="t note" x="1680" y="644">Gap retrieve khi injectGap / thiếu coverage.</text>
  </g>

  <!-- RAG → Prepare context (into center runtime) -->
  <path d="M1660 364 H1630" stroke="#0369a1" stroke-width="2.4" marker-end="url(#a)"/>
  <text class="t" x="1588" y="352" style="font-size:11px;font-weight:700;fill:#0284c7">context</text>

  <!-- Persistence → Runtime -->
  <path d="M420 820 H450" stroke="#0369a1" stroke-width="2.4" marker-end="url(#a)"/>
  <text class="t" x="390" y="808" style="font-size:11px;font-weight:700;fill:#0284c7">state</text>

  <!-- ========== BOTTOM ========== -->
  <g filter="url(#sh)">
    <rect x="40" y="990" width="1140" height="280" rx="14" fill="#fff" stroke="#bae6fd"/>
    <text class="t bn" x="60" y="1024">7. RELIABILITY &amp; TRACE</text>
    <text class="t bv" x="60" y="1046">Quan sát · resume · ràng buộc phiên bản</text>
    ${pill(60, 1070, 160, 'Idempotency')}
    ${pill(240, 1070, 180, 'Version binding')}
    ${pill(440, 1070, 120, 'Trace')}
    ${pill(580, 1070, 120, 'Budget')}
    <text class="t id" x="60" y="1130">Idempotency: retry / resume không nhân đôi side-effect</text>
    <text class="t id" x="60" y="1156">Version binding: Input → Snapshot → Artifact → Gate stamp</text>
    <text class="t id" x="60" y="1182">Trace: runId · node · tool · latency · (token nếu có)</text>
    <text class="t id" x="60" y="1208">Budget: iteration · wall time · max tool calls · stop</text>
    <text class="t bv" x="60" y="1244">Tạm dừng hỏi người trong lần chạy cần lưu trạng thái phiên an toàn</text>
  </g>

  <g filter="url(#sh)">
    <rect x="1220" y="990" width="1140" height="280" rx="14" fill="#fff" stroke="#bae6fd"/>
    <text class="t bn" x="1240" y="1024">8. APPROVAL &amp; MATERIALIZE</text>
    <text class="t bv" x="1240" y="1046">Gate HTTP Pack · ngoài LangGraph phase</text>
    ${pill(1240, 1070, 140, 'Gate 1 HITL')}
    ${pill(1400, 1070, 140, 'Feasibility')}
    ${pill(1560, 1070, 140, 'Gate 2 HITL')}
    ${pill(1720, 1070, 140, 'Materialize')}
    ${pill(1880, 1070, 140, 'Project Ready')}
    <text class="t id" x="1240" y="1130">Gate 1: sau WHAT · BA → PO · duyệt SRS baseline</text>
    <text class="t id" x="1240" y="1156">Feasibility: sau HOW · validator toàn plan (không trộn Evaluate)</text>
    <text class="t id" x="1240" y="1182">Gate 2: sau Feasibility · PM → PO · duyệt kế hoạch</text>
    <text class="t id" x="1240" y="1208">Materialize: khởi tạo project / task từ plan đã duyệt</text>
    <text class="t note" x="1240" y="1244">NO reject → phase tương ứng · YES → bước tiếp · Governance Layer C ôm mũi tên</text>
  </g>

  <!-- footer strip -->
  <rect x="40" y="1296" width="2320" height="192" rx="14" fill="#fff" stroke="#bae6fd"/>
  <text class="t bn" x="60" y="1332">Đọc sơ đồ</text>
  <text class="t id" x="60" y="1360">① Vòng đời trên cùng = sản phẩm · ② Block 4 = điều phối agent (chuẩn bị → LLM chọn tool → chạy → đánh giá → quyết định)</text>
  <text class="t id" x="60" y="1386">③ Công cụ đơn + nhóm section đều hợp lệ · ④ bù lỗ hổng → LLM = vòng quan sát–sửa · ⑤ Gate duyệt Pack ngoài vòng agent</text>
  <text class="t id" x="60" y="1412">⑤ Trạng thái phiên + Pack Gate = hai kênh · ⑥ Trình duyệt → gateway → dịch vụ Project → dịch vụ AI Planning</text>
  <text class="t id" x="60" y="1444">Alibaba Cloud API (chat) · truy hồi ngữ nghĩa · lưu trạng thái phiên · Pack · lớp điều khiển model = tùy chọn</text>
</svg>
`;

fs.writeFileSync(path.join(__dirname, '00-overview-poster.svg'), svg, 'utf8');
console.log('wrote overview ref-layout', W, 'x', H);
