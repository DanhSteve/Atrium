const fs = require('fs');
const path = require('path');

function box(x, y, w, h, title, opts = {}) {
  const bg = opts.bg || '#fff';
  const stroke = opts.stroke || '#64748b';
  return [
    `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="10" fill="${bg}" stroke="${stroke}" stroke-width="1.5"/>`,
    `<text class="t lbl" x="${x + w / 2}" y="${y + h / 2 + 4}" text-anchor="middle">${title}</text>`,
  ].join('');
}

function diamond(cx, cy, r, label) {
  return [
    `<polygon points="${cx},${cy - r} ${cx + r},${cy} ${cx},${cy + r} ${cx - r},${cy}" fill="#fff" stroke="#0f172a" stroke-width="2"/>`,
    `<text class="t sm" x="${cx}" y="${cy + 4}" text-anchor="middle">${label}</text>`,
  ].join('');
}

const css = `
.t{font-family:"Segoe UI",Arial,sans-serif}
.h1{font-size:20px;font-weight:700;fill:#0f172a}
.lbl{font-size:12px;font-weight:600;fill:#0f172a}
.sm{font-size:11px;font-weight:600;fill:#0f172a}
.xs{font-size:10px;fill:#64748b}
.yn{font-size:11px;font-weight:700}
`;

const markers = `
<marker id="a" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse">
  <path d="M0 0 L10 5 L0 10 z" fill="#334155"/>
</marker>
<marker id="ag" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse">
  <path d="M0 0 L10 5 L0 10 z" fill="#16a34a"/>
</marker>
<marker id="ar" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse">
  <path d="M0 0 L10 5 L0 10 z" fill="#dc2626"/>
</marker>
`;

const patternB = `<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="620" viewBox="0 0 1200 620">
  <defs><style type="text/css"><![CDATA[${css}]]></style>${markers}</defs>
  <rect width="1200" height="620" fill="#f8fafc"/>
  <text class="t h1" x="40" y="36">Pattern B — sec subgraph</text>

  <rect x="40" y="60" width="480" height="520" rx="14" fill="#fff" stroke="#0d9488" stroke-width="2"/>
  <text class="t lbl" x="60" y="90">Parent phase graph</text>
  ${box(80, 110, 400, 48, 'selectTools', { bg: '#e0e7ff', stroke: '#4f46e5' })}
  <path d="M280 158 V180" stroke="#334155" marker-end="url(#a)"/>
  ${box(80, 180, 400, 72, 'Send(toolNode, stateForToolSend(...))', { bg: '#ecfdf5', stroke: '#0d9488' })}
  <path d="M280 252 V274" stroke="#334155" marker-end="url(#a)"/>
  ${box(80, 274, 400, 56, 'tool node = compiled subgraph', { bg: '#fef3c7', stroke: '#d97706' })}
  <path d="M280 330 V352" stroke="#334155" marker-end="url(#a)"/>
  ${box(80, 352, 400, 56, 'Annotation reducers merge', { bg: '#f1f5f9', stroke: '#64748b' })}
  <path d="M280 408 V430" stroke="#334155" marker-end="url(#a)"/>
  ${box(80, 430, 400, 48, 'selectTools / score path', { bg: '#e0e7ff', stroke: '#4f46e5' })}
  <text class="t xs" x="80" y="520">stateForToolSend: full state; clear history, toolResults; optional messages</text>
  <text class="t xs" x="80" y="540">Shared keys on Annotation schema (SEC_SHARED_KEYS)</text>
  <text class="t xs" x="80" y="560">checkpointer on phase compile</text>

  <path d="M520 302 H560" stroke="#334155" stroke-width="2" marker-end="url(#a)"/>

  <rect x="560" y="60" width="600" height="520" rx="14" fill="#fffbeb" stroke="#d97706" stroke-width="2"/>
  <text class="t lbl" x="580" y="90">Compiled subgraph</text>
  ${box(640, 120, 440, 48, 'START', { bg: '#fef3c7', stroke: '#d97706' })}
  <path d="M860 168 V190" stroke="#334155" marker-end="url(#a)"/>
  ${box(640, 190, 440, 64, 'secPipeline (inner)', { bg: '#fff', stroke: '#64748b' })}
  <path d="M860 254 V276" stroke="#334155" marker-end="url(#a)"/>
  ${box(640, 276, 440, 64, 'applyShared', { bg: '#ccfbf1', stroke: '#0d9488' })}
  <path d="M860 340 V362" stroke="#334155" marker-end="url(#a)"/>
  ${box(640, 362, 440, 48, 'END', { bg: '#fef3c7', stroke: '#d97706' })}
  <text class="t xs" x="640" y="450">applyShared writes toolExecutions / toolResults / containerPatch</text>
  <text class="t xs" x="640" y="470">Private: result, containerPatch, semanticOut, facts, ...</text>
  <text class="t xs" x="640" y="500">Architecture: START to accept to applyShared to END</text>
  <text class="t xs" x="640" y="520">Generic: START to secPipeline to applyShared to END</text>
</svg>
`;

const what = `<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" width="1100" height="980" viewBox="0 0 1100 980">
  <defs><style type="text/css"><![CDATA[${css}]]></style>${markers}</defs>
  <rect width="1100" height="980" fill="#f8fafc"/>
  <text class="t h1" x="40" y="36">WHAT — whatPhaseGraph</text>

  ${box(420, 60, 200, 44, 'START', { bg: '#0f172a' })}
  <text class="t lbl" x="520" y="88" text-anchor="middle" fill="#fff">START</text>
  <path d="M520 104 V126" stroke="#334155" marker-end="url(#a)"/>

  ${box(400, 126, 240, 48, 'prepareWhat', { bg: '#ccfbf1', stroke: '#0d9488' })}
  <path d="M520 174 V196" stroke="#334155" marker-end="url(#a)"/>

  ${box(400, 196, 240, 48, 'selectTools', { bg: '#e0e7ff', stroke: '#4f46e5' })}

  <path d="M400 220 H220" stroke="#334155" marker-end="url(#a)"/>
  <path d="M640 220 H820" stroke="#334155" marker-end="url(#a)"/>
  <path d="M520 244 V280" stroke="#334155" marker-end="url(#a)"/>
  <text class="t xs" x="535" y="268">no tools / assemble</text>

  ${box(80, 190, 140, 70, 'section tools', { bg: '#fef3c7', stroke: '#d97706' })}
  <text class="t xs" x="150" y="275" text-anchor="middle">Send + stateForToolSend</text>

  ${box(820, 190, 140, 70, 'plainTools', { bg: '#e2e8f0', stroke: '#64748b' })}

  <!-- WhatFr path -->
  <path d="M150 190 V160 H300 V196" fill="none" stroke="#d97706" stroke-width="1.5" stroke-dasharray="4 3"/>
  ${box(80, 300, 200, 48, 'WhatFrTool', { bg: '#fef3c7', stroke: '#d97706' })}
  <path d="M180 348 V370" stroke="#334155" marker-end="url(#a)"/>
  ${box(80, 370, 200, 48, 'frCheckpoint', { bg: '#fce7f3', stroke: '#db2777' })}
  <path d="M180 418 V440 H400" stroke="#334155" marker-end="url(#a)"/>
  <text class="t xs" x="220" y="435">to selectTools</text>

  <path d="M150 260 V290" stroke="#334155" marker-end="url(#a)"/>
  <path d="M890 260 V290 H640" stroke="#334155" marker-end="url(#a)"/>
  <text class="t xs" x="700" y="285">other sections / plain to selectTools</text>

  ${box(400, 280, 240, 48, 'metaGate', { bg: '#fce7f3', stroke: '#db2777' })}
  <path d="M520 328 V350" stroke="#334155" marker-end="url(#a)"/>

  ${box(380, 350, 280, 56, 'scoreCompleteness', { bg: '#fef9c3', stroke: '#ca8a04' })}
  <path d="M520 406 V430" stroke="#334155" marker-end="url(#a)"/>

  ${diamond(520, 490, 48, 'ready?')}

  <path d="M568 490 H720" stroke="#16a34a" stroke-width="2" marker-end="url(#ag)"/>
  <text class="t yn" x="620" y="478" fill="#16a34a">YES</text>
  ${box(720, 466, 180, 48, 'emitReady', { bg: '#bbf7d0', stroke: '#16a34a' })}
  <text class="t xs" x="810" y="532" text-anchor="middle">END to Gate1 HTTP</text>

  <path d="M472 490 H280" stroke="#dc2626" stroke-width="2" marker-end="url(#ar)"/>
  <text class="t yn" x="340" y="478" fill="#dc2626">NO enrich</text>
  ${box(120, 466, 160, 48, 'injectGap', { bg: '#fecaca', stroke: '#dc2626' })}
  <path d="M200 466 V150 H400" fill="none" stroke="#dc2626" stroke-width="1.5" stroke-dasharray="5 3" marker-end="url(#ar)"/>
  <text class="t xs" x="210" y="200" fill="#dc2626">to selectTools</text>

  <path d="M520 538 V580" stroke="#64748b" stroke-width="2" marker-end="url(#a)"/>
  <text class="t yn" x="535" y="565" fill="#64748b">NO stop</text>
  <text class="t xs" x="535" y="578" fill="#64748b">budget / fail / maxEnrich / waiting FR</text>
  ${box(400, 590, 240, 48, 'emitIncomplete', { bg: '#e2e8f0', stroke: '#64748b' })}
  <text class="t xs" x="520" y="660" text-anchor="middle">END</text>

  <text class="t xs" x="40" y="720">Edges: prepareWhat to selectTools; metaGate to scoreCompleteness;</text>
  <text class="t xs" x="40" y="740">WhatFrTool to frCheckpoint to selectTools; section/plain to selectTools;</text>
  <text class="t xs" x="40" y="760">injectGap to selectTools; emitReady/emitIncomplete to END</text>
  <text class="t xs" x="40" y="790">routeAfterCompleteness + waiting-FR stop to emitIncomplete</text>
  <text class="t xs" x="40" y="820">SoT: whatPhaseGraph.js</text>
</svg>
`;

// fix START box - I duplicated text wrongly. Rebuild what START cleanly
const whatFixed = what.replace(
  `${box(420, 60, 200, 44, 'START', { bg: '#0f172a' })}\n  <text class="t lbl" x="520" y="88" text-anchor="middle" fill="#fff">START</text>`,
  `<rect x="420" y="60" width="200" height="44" rx="22" fill="#0f172a"/><text class="t lbl" x="520" y="88" text-anchor="middle" fill="#fff">START</text>`
);

fs.writeFileSync(path.join(__dirname, '06-pattern-b-subgraph.svg'), patternB, 'utf8');
fs.writeFileSync(path.join(__dirname, '04-what-langgraph.svg'), whatFixed, 'utf8');
console.log('wrote pattern-b + what');
