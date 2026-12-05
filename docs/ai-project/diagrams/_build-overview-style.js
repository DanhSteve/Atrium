/**
 * Same visual language as user's reference poster — clearer flow arrows only.
 */
const fs = require('fs');
const path = require('path');

function card(x, y, w, h, title, sub, opts = {}) {
  const bg = opts.bg || '#ffffff';
  const stroke = opts.stroke || '#e2e8f0';
  const sw = opts.sw || 1;
  const icon = opts.icon || '#94a3b8';
  return [
    `<g filter="url(#sh)">`,
    `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="16" fill="${bg}" stroke="${stroke}" stroke-width="${sw}"/>`,
    `<circle cx="${x + 28}" cy="${y + 32}" r="14" fill="${icon}"/>`,
    `<text class="t title" x="${x + 52}" y="${y + 38}">${title}</text>`,
    `<text class="t sub" x="${x + 18}" y="${y + 68}">${sub}</text>`,
    `</g>`,
  ].join('');
}

function fatArrow(x1, x2, y) {
  return `<path d="M${x1} ${y} H${x2}" stroke="#0f172a" stroke-width="3" marker-end="url(#arr)"/>`;
}

const W = 152;
const H = 92;
const gap = 18;
const startX = 36;
const yA = 110;
const step = W + gap;

const svg = `<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" width="1800" height="980" viewBox="0 0 1800 980">
  <defs>
    <style type="text/css"><![CDATA[
      .t { font-family: "Segoe UI", "Noto Sans", Arial, sans-serif; }
      .h1 { font-size: 32px; font-weight: 700; fill: #0f172a; }
      .h2 { font-size: 13px; font-weight: 700; fill: #475569; letter-spacing: 0.04em; }
      .title { font-size: 14px; font-weight: 700; fill: #0f172a; }
      .sub { font-size: 11px; fill: #64748b; }
      .flow { font-size: 12px; font-weight: 700; }
      .cap { font-size: 12px; fill: #475569; }
      .w { font-size: 13px; font-weight: 600; fill: #fff; }
      .ws { font-size: 11px; fill: #99f6e4; }
    ]]></style>
    <marker id="arr" viewBox="0 0 12 12" refX="10" refY="6" markerWidth="10" markerHeight="10" orient="auto-start-reverse">
      <path d="M0 0 L12 6 L0 12 z" fill="#0f172a"/>
    </marker>
    <marker id="arrG" viewBox="0 0 12 12" refX="10" refY="6" markerWidth="10" markerHeight="10" orient="auto-start-reverse">
      <path d="M0 0 L12 6 L0 12 z" fill="#16a34a"/>
    </marker>
    <marker id="arrR" viewBox="0 0 12 12" refX="10" refY="6" markerWidth="10" markerHeight="10" orient="auto-start-reverse">
      <path d="M0 0 L12 6 L0 12 z" fill="#dc2626"/>
    </marker>
    <marker id="arrT" viewBox="0 0 12 12" refX="10" refY="6" markerWidth="10" markerHeight="10" orient="auto-start-reverse">
      <path d="M0 0 L12 6 L0 12 z" fill="#0d9488"/>
    </marker>
    <filter id="sh" x="-5%" y="-5%" width="110%" height="120%">
      <feDropShadow dx="0" dy="2" stdDeviation="3" flood-opacity="0.1"/>
    </filter>
  </defs>

  <rect width="1800" height="980" fill="#f8fafc"/>
  <text class="t h1" x="40" y="48">Atrium AI Project</text>
  <text class="t cap" x="40" y="74">Layer A Workflow \u00b7 Layer B Agent Core \u00b7 Layer C Governance</text>

  <!-- LAYER A label -->
  <text class="t h2" x="40" y="100">LAYER A \u2014 WORKFLOW FLOW</text>

  <!-- 10 cards -->
  ${card(startX + 0 * step, yA, W, H, 'INPUT', 'Import', { icon: '#bfdbfe' })}
  ${fatArrow(startX + W, startX + step - 4, yA + H / 2)}
  ${card(startX + 1 * step, yA, W, H, 'Normalize', 'Clean / DQ', { icon: '#fde68a' })}
  ${fatArrow(startX + 1 * step + W, startX + 2 * step - 4, yA + H / 2)}
  ${card(startX + 2 * step, yA, W, H, 'Snapshot', 'Immutable *', { bg: '#fffbeb', stroke: '#f59e0b', sw: 1.5, icon: '#fbbf24' })}
  ${fatArrow(startX + 2 * step + W, startX + 3 * step - 4, yA + H / 2)}
  ${card(startX + 3 * step, yA, W, H, 'Phase1 WHAT', 'Define problem', { bg: '#f0fdfa', stroke: '#14b8a6', sw: 1.5, icon: '#2dd4bf' })}
  ${fatArrow(startX + 3 * step + W, startX + 4 * step - 4, yA + H / 2)}
  ${card(startX + 4 * step, yA, W, H, 'Gate 1', 'HITL approve', { bg: '#fef2f2', stroke: '#ef4444', sw: 1.5, icon: '#f87171' })}
  ${fatArrow(startX + 4 * step + W, startX + 5 * step - 4, yA + H / 2)}
  ${card(startX + 5 * step, yA, W, H, 'Phase2 HOW', 'Design solution', { bg: '#f0fdfa', stroke: '#14b8a6', sw: 1.5, icon: '#2dd4bf' })}
  ${fatArrow(startX + 5 * step + W, startX + 6 * step - 4, yA + H / 2)}
  ${card(startX + 6 * step, yA, W, H, 'Feasibility', 'Validate plan', { bg: '#eef2ff', stroke: '#6366f1', sw: 1.5, icon: '#818cf8' })}
  ${fatArrow(startX + 6 * step + W, startX + 7 * step - 4, yA + H / 2)}
  ${card(startX + 7 * step, yA, W, H, 'Gate 2', 'HITL approve', { bg: '#fef2f2', stroke: '#ef4444', sw: 1.5, icon: '#f87171' })}
  ${fatArrow(startX + 7 * step + W, startX + 8 * step - 4, yA + H / 2)}
  ${card(startX + 8 * step, yA, W, H, 'Materialize', 'Build project', { bg: '#f0fdf4', stroke: '#22c55e', sw: 1.5, icon: '#4ade80' })}
  ${fatArrow(startX + 8 * step + W, startX + 9 * step - 4, yA + H / 2)}
  ${card(startX + 9 * step, yA, W, H, 'Project Ready', 'Done', { bg: '#ecfdf5', stroke: '#10b981', sw: 1.5, icon: '#34d399' })}

  <!-- Forward hint under main spine -->
  <text class="t flow" x="40" y="230" fill="#0f172a">\u25b6 main flow (always left \u2192 right)</text>

  <!-- YES labels on forward path after gates -->
  <text class="t flow" x="${startX + 4 * step + W + 2}" y="${yA - 8}" fill="#16a34a">YES</text>
  <text class="t flow" x="${startX + 7 * step + W + 2}" y="${yA - 8}" fill="#16a34a">YES</text>

  <!-- Reject loops — dedicated lane BELOW cards (no cross through cards) -->
  <rect x="36" y="248" width="1728" height="78" rx="12" fill="#fff7f7" stroke="#fecaca" stroke-width="2"/>
  <text class="t flow" x="52" y="272" fill="#dc2626">NO / reject (lane rieng, khong cat card)</text>

  <!-- stubs down from Gate1 / Gate2 into lane -->
  <path d="M${startX + 4 * step + W / 2} ${yA + H} V260" stroke="#dc2626" stroke-width="3"/>
  <path d="M${startX + 7 * step + W / 2} ${yA + H} V260" stroke="#dc2626" stroke-width="3"/>
  <!-- Gate1 NO: lane left to WHAT, then stub up -->
  <path d="M${startX + 4 * step + W / 2} 260 H${startX + 3 * step + W / 2}" stroke="#dc2626" stroke-width="3" stroke-dasharray="7 4" marker-end="url(#arrR)"/>
  <path d="M${startX + 3 * step + W / 2} 260 V${yA + H + 4}" stroke="#dc2626" stroke-width="3" marker-end="url(#arrR)"/>
  <text class="t flow" x="${startX + 3.15 * step}" y="288" fill="#dc2626">Gate1 NO \u2192 WHAT</text>
  <!-- Gate2 NO: lane left to HOW -->
  <path d="M${startX + 7 * step + W / 2} 300 H${startX + 5 * step + W / 2}" stroke="#dc2626" stroke-width="3" stroke-dasharray="7 4" marker-end="url(#arrR)"/>
  <path d="M${startX + 5 * step + W / 2} 300 V${yA + H + 4}" stroke="#dc2626" stroke-width="3" marker-end="url(#arrR)"/>
  <text class="t flow" x="${startX + 5.2 * step}" y="318" fill="#dc2626">Gate2 NO / Feas fail \u2192 HOW</text>

  <!-- LAYER B -->
  <rect x="36" y="340" width="1320" height="220" rx="18" fill="#fff" stroke="#14b8a6" stroke-width="2" stroke-dasharray="8 6"/>
  <text class="t h2" x="56" y="368">LAYER B \u2014 AGENT CORE (runs inside WHAT &amp; HOW)</text>

  ${card(56, 390, 600, 120, 'whatPhaseGraph', 'prepare \u2192 tools loop \u2192 scoreCompleteness \u2192 ready?', { bg: '#f0fdfa', stroke: '#99f6e4', sw: 1.5, icon: '#2dd4bf' })}
  ${card(700, 390, 620, 120, 'howPhaseGraph', 'prepare(+RAG) \u2192 tools loop \u2192 assemble \u2192 scoreCompleteness \u2192 ready?', { bg: '#f0fdfa', stroke: '#99f6e4', sw: 1.5, icon: '#2dd4bf' })}

  <text class="t cap" x="56" y="540">Layer B powers Phase1 WHAT and Phase2 HOW (LangGraph + tools + RAG)</text>

  <!-- Vertical flow A → B -->
  <path d="M${startX + 3 * step + W / 2} ${yA + H} V340" stroke="#0d9488" stroke-width="3" marker-end="url(#arrT)"/>
  <text class="t flow" x="${startX + 3 * step + W / 2 + 8}" y="300" fill="#0d9488">runs</text>
  <path d="M${startX + 5 * step + W / 2} ${yA + H} V340" stroke="#0d9488" stroke-width="3" marker-end="url(#arrT)"/>
  <text class="t flow" x="${startX + 5 * step + W / 2 + 8}" y="300" fill="#0d9488">runs</text>

  <!-- Snapshot feeds HOW RAG -->
  <path d="M${startX + 2 * step + W / 2} ${yA + H} V330 H${startX + 5 * step + W / 2}" fill="none" stroke="#d97706" stroke-width="2.5" stroke-dasharray="5 3" marker-end="url(#arr)"/>
  <text class="t flow" x="${startX + 2.4 * step}" y="328" fill="#b45309">data \u2192 HOW</text>

  <!-- LAYER C -->
  <rect x="1380" y="340" width="384" height="220" rx="18" fill="#0f766e"/>
  <text class="t title" x="1400" y="372" fill="#fff">LAYER C \u2014 GOVERNANCE</text>
  <text class="t ws" x="1400" y="396">Applies to every arrow above</text>
  <text class="t w" x="1400" y="430">Evidence</text>
  <text class="t w" x="1400" y="458">RBAC</text>
  <text class="t w" x="1400" y="486">Budget / stop</text>
  <text class="t w" x="1400" y="514">Audit</text>
  <path d="M${startX + 9 * step + W} ${yA + H / 2} H1360 V450" fill="none" stroke="#0f766e" stroke-width="2.5" stroke-dasharray="5 3" marker-end="url(#arrT)"/>
  <text class="t flow" x="1580" y="320" fill="#0f766e">guards all</text>

  <!-- SERVICES with clear chain arrows -->
  <text class="t h2" x="40" y="600">SERVICES FLOW</text>
  ${card(36, 620, 520, 100, 'Browser FE', 'UI', { icon: '#94a3b8' })}
  ${fatArrow(556, 590, 670)}
  ${card(590, 620, 540, 100, 'project-service', 'Pack / Gates / Materialize', { icon: '#fb7185' })}
  ${fatArrow(1130, 1164, 670)}
  ${card(1164, 620, 600, 100, 'ai-project-planning-service', 'LangGraph / RAG / tools', { icon: '#2dd4bf' })}

  <!-- INFRA -->
  <rect x="36" y="760" width="1728" height="120" rx="18" fill="#f1f5f9" stroke="#cbd5e1"/>
  <text class="t h2" x="56" y="796">INFRA</text>
  <text class="t title" x="56" y="836">Redis checkpointer</text>
  <text class="t title" x="520" y="836">Mongo Pack</text>
  <text class="t title" x="920" y="836">Qdrant RAG</text>
  <text class="t sub" x="56" y="860">in-run state</text>
  <text class="t sub" x="520" y="860">Gate stamp + artifacts</text>
  <text class="t sub" x="920" y="860">vector retrieve</text>

  <text class="t sub" x="40" y="940">Legend: black = forward \u00b7 green YES = approve \u00b7 red dashed = reject/retry \u00b7 teal = Agent runs \u00b7 amber = Snapshot data into HOW</text>
</svg>
`;

const out = path.join(__dirname, '00-overview-poster.svg');
fs.writeFileSync(out, svg, 'utf8');
console.log('wrote', out);
