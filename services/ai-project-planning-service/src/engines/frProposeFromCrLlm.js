/**
 * Phase WHAT — LLM proposes analyzed FR-* from the requirement sheet + Epic map.
 * Intake id = sheet column Requirement ID (requirement_identity), any format.
 * RULE-FR-01: FR id is FR-* and is never a sheet Requirement ID.
 * RULE-FR-02: each FR cites ≥1 Requirement ID from the intake whitelist.
 * RULE-FR-03: flag off / LLM fail / empty sheet → empty, no file-row dump.
 * RULE-E6: FR content first; epic = grouping label only — never rewrite FR to fit epic.
 * Shape: fr-from-cr-v2 (epics[] + parentEpicId required).
 */

const { generateJson, isLlmEnabled } = require('../runtime/ollamaGenerate');
const {
  FR_FROM_CR_SHAPE_VERSION,
  isWhatFrFromCrFlagOn,
  resolveFrFromCrChunk,
  resolveFrFromCrConcurrency,
  resolveFrFromCrMaxCr,
  resolveFrFromCrNumCtx,
  resolveFrFromCrTimeoutMs,
  resolveFrFromCrNumPredictForChunk,
} = require('../contracts/frFromCrContract');
const {
  reconcileEpicsAcrossChunks,
} = require('./frEpicCatalog');
const { buildBacklogStructureFromFr } = require('./backlogStructure/buildBacklogStructureFromFr');

const NAME_MAX = 240;
const DESC_MAX = 800;
const AC_CHARS = 400;

function truncate(text, max) {
  const s = String(text || '').trim();
  if (s.length <= max) return s;
  return `${s.slice(0, max)}…`;
}

function normalizeRef(raw) {
  return String(raw || '').trim();
}

/** Legacy CR-* helper for callers that still drop customer-raw ids. Intake itself is not format-locked. */
function isCustomerRequirementId(raw) {
  const s = String(raw || '').trim();
  if (!s) return false;
  if (/^(CR)[-_.\s]?\d+/i.test(s)) return true;
  const compact = s.toLowerCase().replace(/[^a-z0-9]+/g, '');
  return /^cr\d+$/i.test(compact);
}

/** Requirement ID column on sheet 03_Requirement — stored as requirement_identity. */
function sheetRequirementId(row) {
  const fields = row?.fields && typeof row.fields === 'object' ? row.fields : null;
  return normalizeRef(
    row?.requirement_identity ||
      row?.requirementId ||
      fields?.['Requirement ID'] ||
      fields?.['requirement id'] ||
      fields?.requirement_identity ||
      row?.externalId ||
      row?.id ||
      row?.logicalId
  );
}

function isProposedFrId(raw) {
  return /^FR[-_.]?\d+/i.test(String(raw || '').trim());
}

function isEpicId(raw) {
  return /^EPIC[-_.]/i.test(String(raw || '').trim());
}

function rowId(row) {
  return sheetRequirementId(row);
}

function shortTitleFromBehavior(text, max = 120) {
  const t = String(text || '')
    .trim()
    .replace(/\s+/g, ' ');
  if (!t) return '';
  if (t.length <= max) return t;
  const slice = t.slice(0, max);
  const br = slice.search(/[.!?…。；;]/);
  if (br >= 40) return slice.slice(0, br + 1).trim();
  const sp = slice.lastIndexOf(' ');
  return `${(sp > 40 ? slice.slice(0, sp) : slice).trim()}…`;
}

function pushCr(out, seen, row) {
  const id = rowId(row);
  if (!id || seen.has(id)) return;
  seen.add(id);
  const behavior = String(row?.functional_behavior || '').trim();
  // Prefer explicit name/title; else short headline from behavior (not full copy into both fields).
  const name = truncate(
    row?.name || row?.title || shortTitleFromBehavior(behavior, 80) || id,
    NAME_MAX
  );
  const explicitDesc = String(row?.description || row?.text || '').trim();
  const description = truncate(
    explicitDesc ||
      (behavior && behavior.length > String(name).length ? behavior : ''),
    DESC_MAX
  );
  const ac = truncate(row?.acceptanceCriteria || row?.ac || row?.acceptance_condition || '', AC_CHARS);
  const item = {
    id,
    name,
    description: description || undefined,
    ac: ac || undefined,
    actor: truncate(row?.actor || '', 80) || undefined,
    priority: truncate(row?.priority || '', 40) || undefined,
  };
  if (!item.description) delete item.description;
  if (!item.ac) delete item.ac;
  if (!item.actor) delete item.actor;
  if (!item.priority) delete item.priority;
  out.push(item);
}

/**
 * Requirement-sheet rows. First non-empty source wins so an overlaid FR-* list
 * does not replace Requirement ID values still on canonicalRaw.
 * @param {object} pack
 * @param {object|null} snapshot
 */
function listSheetRequirementRows(pack = {}, snapshot = null) {
  const canonical = snapshot?.canonicalRaw || pack?.aiAnalysis?.canonicalRaw;
  const behaviors = canonical?.content?.functionalBehaviors;
  if (Array.isArray(behaviors) && behaviors.length) return behaviors;
  const records = canonical?.records?.requirements;
  if (Array.isArray(records) && records.length) return records;

  const sheetLists = [
    pack?.aiAnalysis?.customerRawRows?.requirements,
    pack?.aiAnalysis?.customerRawRows?.functionalRequirements,
    pack?.functionalRequirements,
    pack?.frList,
    snapshot?.functionalRequirements,
    snapshot?.projected?.srs?.functionalRequirements,
  ];
  for (const list of sheetLists) {
    if (Array.isArray(list) && list.length) return list;
  }
  return [];
}

/**
 * Requirement ID whitelist for prompt + accept. Any non-empty sheet id.
 * @param {object} pack
 * @param {object} [snapshot]
 * @param {NodeJS.ProcessEnv} [env]
 */
function listCustomerRawIntake(pack = {}, snapshot = null, env = process.env) {
  const max = resolveFrFromCrMaxCr(env);
  const out = [];
  const seen = new Set();
  const rows = listSheetRequirementRows(pack, snapshot);
  for (let i = 0; i < rows.length && out.length < max; i += 1) {
    pushCr(out, seen, rows[i]);
  }
  return out;
}

function buildFrFromCrPrompt({ crRows = [], localeInstruction = '' } = {}) {
  const payload = crRows.map((r) => ({
    id: r.id,
    name: r.name,
    description: r.description,
    ac: r.ac,
    actor: r.actor,
    priority: r.priority,
  }));
  const { HIERARCHY_PROMPT_RULES } = require('../semantic/hierarchyPromptRules');
  return [
    localeInstruction || 'Respond in the same language as CR titles.',
    'Propose FR+Epic JSON only. No prose. Never use a Requirement ID as the FR id.',
    'Shape:{"epics":[{"id","name"}],"features":[{"id","name","parentEpicId"}]?,"nodes":[{"id","name","description?","ac","priority","sourceCrIds","parentEpicId","parentFeatureId?"}]}',
    'RULE-E6 (dual-duty): (1) Prioritize correct CR→FR split + AC; keep FR name/description faithful to CR behavior.',
    '(2) Epic groups different capabilities under one business goal — do NOT rewrite FR name/AC to fit an epic; do NOT drop an FR because grouping is hard.',
    HIERARCHY_PROMPT_RULES,
    'Rules: id = FR-n unique within this chunk; sourceCrIds = exact Requirement ID values from CR_INTAKE (keep the sheet format, including plain numbers) and non-empty;',
    'split independent behaviors (do NOT copy 1 Requirement ID = 1 FR when one row states several behaviors); never copy a Requirement ID as FR id; no NFR-only items;',
    'name = short title; description = fuller behavior (do not set description identical to name); each node must be Story-granular (verifiable AC).',
    'Epic: use stable epicId when possible (e.g. EPIC-IOT), not only EPIC-1 sequential; parentEpicId must reference epics[].id or null for intentional root Story.',
    'Emit multiple epics when there are multiple independent business goals — never force a single pack-wide Epic.',
    'Optional features[] when several Story-FRs share one capability; parentFeatureId references features[].id.',
    'Every epic must cover ≥1 FR via parentEpicId. Do not invent Story text — Story title/AC are copied from accepted FR (RULE-E1).',
    `CR_INTAKE=${JSON.stringify(payload)}`,
  ].join('\n');
}

const NODE_KEYS = ['nodes', 'items', 'functionalRequirements', 'requirements', 'frs', 'frList'];
const EPIC_KEYS = ['epics', 'epicList', 'epicCatalog'];
const WRAP_KEYS = ['data', 'result', 'output', 'json', 'payload', 'response'];

function objectRows(value) {
  if (!Array.isArray(value)) return null;
  const rows = value.filter((row) => row && typeof row === 'object' && !Array.isArray(row));
  return rows.length ? rows : null;
}

function firstRows(obj, keys) {
  if (!obj || typeof obj !== 'object' || Array.isArray(obj)) return null;
  for (const key of keys) {
    const rows = objectRows(obj[key]);
    if (rows) return rows;
  }
  return null;
}

function unwrapPayload(raw, depth = 0) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw) || depth > 3) return raw;
  if (firstRows(raw, NODE_KEYS) || firstRows(raw, EPIC_KEYS)) return raw;
  for (const key of WRAP_KEYS) {
    const inner = raw[key];
    if (inner && typeof inner === 'object') return unwrapPayload(inner, depth + 1);
  }
  return raw;
}

/**
 * Models that ignore the FR envelope: bare array, alias keys, or a wrapper object.
 * Prose with no requirement rows stays unchanged so accept still reports missing_nodes.
 */
function coerceFrFromCrPayload(raw) {
  if (Array.isArray(raw)) {
    const nodes = objectRows(raw);
    if (!nodes) return raw;
    return { nodes, epics: [] };
  }
  const obj = unwrapPayload(raw);
  if (!obj || typeof obj !== 'object' || Array.isArray(obj)) return raw;
  const nodes = firstRows(obj, NODE_KEYS);
  const epics = firstRows(obj, EPIC_KEYS) || [];
  if (!nodes && !epics.length) return obj;
  return { ...obj, nodes: nodes || [], epics };
}

function asEpicId(raw) {
  const id = normalizeRef(raw).replace(/\s+/g, '-');
  if (!id) return '';
  if (isEpicId(id)) return `EPIC-${id.replace(/^EPIC[-_.]/i, '')}`;
  return `EPIC-${id}`;
}

function readSourceCrIds(row) {
  const keys = ['sourceCrIds', 'sourceIds', 'crIds', 'requirementIds', 'sourceRequirementIds'];
  for (const key of keys) {
    if (!Array.isArray(row?.[key])) continue;
    const ids = row[key].map(normalizeRef).filter(Boolean);
    if (ids.length) return ids;
  }
  const one = normalizeRef(row?.sourceCrId || row?.requirementId || row?.crId);
  return one ? [one] : [];
}

/**
 * Accept FR+epic (fr-from-cr-v2). Shape aliases are normalized first.
 * A missing parentEpicId stays unset so a later epic assign can fill it.
 * RULE-E6: never rewrite FR name from epic.
 * @returns {{ ok: true, items: object[], epics: object[] } | { ok: false, errors: string[] }}
 */
function acceptFrFromCr(raw, crWhitelist = []) {
  const whitelist = new Set(
    (Array.isArray(crWhitelist) ? crWhitelist : [])
      .map((r) => normalizeRef(r?.id || r))
      .filter(Boolean)
  );
  if (!whitelist.size) return { ok: false, errors: ['empty_cr_whitelist'] };
  if (!raw || typeof raw !== 'object') return { ok: false, errors: ['not_object'] };

  const shaped = coerceFrFromCrPayload(raw);
  const list = objectRows(shaped?.nodes);
  if (!list) return { ok: false, errors: ['missing_nodes'] };
  if (!list.length) return { ok: true, items: [], epics: [] };

  const epicsRaw = Array.isArray(shaped.epics) ? shaped.epics : [];

  const epics = [];
  const epicIds = new Set();
  for (let i = 0; i < epicsRaw.length; i += 1) {
    const row = epicsRaw[i];
    if (!row || typeof row !== 'object') {
      return { ok: false, errors: [`epic_${i}_invalid`] };
    }
    const id = asEpicId(row.id || row.epicId);
    if (!id) return { ok: false, errors: [`epic_${i}_missing_id`] };
    if (epicIds.has(id)) return { ok: false, errors: [`dup_epic_${id}`] };
    epicIds.add(id);
    epics.push({
      id,
      name: truncate(row.name || row.title || id, NAME_MAX) || id,
      description: truncate(row.description || row.goal || '', DESC_MAX) || undefined,
      sourceFrIds: [],
      storyIds: [],
    });
    if (!epics[epics.length - 1].description) delete epics[epics.length - 1].description;
  }

  const items = [];
  const seen = new Set();
  for (let i = 0; i < list.length; i += 1) {
    const row = list[i];
    if (!row || typeof row !== 'object') return { ok: false, errors: [`row_${i}_invalid`] };
    const givenId = normalizeRef(row.id || row.logicalId || row.frId);
    if (!givenId) return { ok: false, errors: [`row_${i}_missing_id`] };
    const sourceCrIds = readSourceCrIds(row);
    let id = givenId;
    if (whitelist.has(givenId) || !isProposedFrId(givenId)) {
      if (whitelist.has(givenId) && !sourceCrIds.includes(givenId)) sourceCrIds.unshift(givenId);
      let n = i + 1;
      id = `FR-${n}`;
      while (seen.has(id)) {
        n += 1;
        id = `FR-${n}`;
      }
    }
    if (seen.has(id)) return { ok: false, errors: [`dup_id_${id}`] };
    seen.add(id);

    if (!sourceCrIds.length) {
      return { ok: false, errors: [`missing_sourceCrIds_${id}`] };
    }
    for (const cr of sourceCrIds) {
      if (!whitelist.has(cr)) {
        return { ok: false, errors: [`invalid_sourceCrId_${id}`, `received=${cr}`] };
      }
    }

    const sentParent = Object.prototype.hasOwnProperty.call(row, 'parentEpicId');
    let parentEpicId;
    if (!sentParent) {
      parentEpicId = undefined;
    } else if (row.parentEpicId === undefined || row.parentEpicId === null || row.parentEpicId === '') {
      parentEpicId = null;
    } else {
      parentEpicId = asEpicId(row.parentEpicId);
      if (parentEpicId && !epicIds.has(parentEpicId)) {
        epicIds.add(parentEpicId);
        epics.push({
          id: parentEpicId,
          name: parentEpicId,
          sourceFrIds: [],
          storyIds: [],
        });
      }
    }

    // RULE-E6 / R3: accept FR name as-is — never rewrite from epic.
    const name = truncate(row.name || row.title || id, NAME_MAX);
    let priority = truncate(row.priority || '', 40);
    if (!priority) {
      const fromCr = [
        ...new Set(
          sourceCrIds
            .map((crId) => crWhitelist.find((cr) => normalizeRef(cr?.id) === crId))
            .map((cr) => truncate(cr?.priority || '', 40))
            .filter(Boolean)
        ),
      ];
      if (fromCr.length === 1) priority = fromCr[0];
    }
    items.push({
      id,
      logicalId: id,
      title: name,
      name,
      description: truncate(row.description || '', DESC_MAX),
      ac: truncate(row.ac || row.acceptanceCriteria || '', AC_CHARS),
      acceptanceCriteria: truncate(row.ac || row.acceptanceCriteria || '', AC_CHARS),
      priority: priority || undefined,
      ...(parentEpicId !== undefined ? { parentEpicId } : {}),
      sourceCrIds,
      sourceRefs: sourceCrIds.map((cr) => ({ type: 'customer_raw', id: cr })),
      origin: { type: 'AI_SYNTHESIS', engine: 'fr_from_cr', section: 'functionalRequirements' },
      provenance: {
        type: 'AI_SYNTHESIS',
        derivedFrom: sourceCrIds,
        rule: 'CR_TO_FR',
        producer: 'semantic_runtime',
      },
      status: 'PROPOSED',
    });
  }

  const linkedEpics = [];
  for (const epic of epics) {
    const kids = items.filter((it) => it.parentEpicId === epic.id);
    if (!kids.length) continue;
    epic.sourceFrIds = kids.map((it) => it.id);
    epic.storyIds = kids.map((it) => it.id);
    linkedEpics.push(epic);
  }

  return { ok: true, items, epics: linkedEpics };
}

function renumberProposedFr(items = []) {
  return items.map((row, i) => {
    const id = `FR-${i + 1}`;
    return { ...row, id, logicalId: id };
  });
}

/**
 * Proposed FR-* is the Gate1 list. FR may still emit CR ids when it resumes
 * a prefix built before the overlay; those rows must not replace the proposal.
 * @param {object[]} proposedItems
 * @param {object[]} g4Requirements
 */
function mergeProposedFrRequirements(proposedItems = [], g4Requirements = []) {
  const g4ById = new Map();
  for (const row of Array.isArray(g4Requirements) ? g4Requirements : []) {
    const id = String(row?.id || row?.frId || '').trim();
    if (id) g4ById.set(id, row);
  }
  return (Array.isArray(proposedItems) ? proposedItems : [])
    .map((src) => {
      const id = String(src?.id || src?.logicalId || '').trim();
      if (!id || !isProposedFrId(id)) return null;
      const g4 = g4ById.get(id) || {};
      const sourceCrIds = Array.isArray(src?.sourceCrIds)
        ? src.sourceCrIds.map((x) => String(x || '').trim()).filter(Boolean)
        : [];
      const parentEpicId =
        src?.parentEpicId === undefined || src?.parentEpicId === null || src?.parentEpicId === ''
          ? src?.parentEpicId === null
            ? null
            : g4.parentEpicId != null
              ? g4.parentEpicId
              : undefined
          : String(src.parentEpicId).trim();
      const out = {
        ...g4,
        ...src,
        id,
        frId: id,
        logicalId: id,
        title: src?.title || src?.name || g4.title || id,
        name: src?.name || src?.title || g4.title || id,
        description: src?.description || g4.description || '',
        ac: src?.ac || src?.acceptanceCriteria || g4.ac || '',
        acceptanceCriteria: src?.acceptanceCriteria || src?.ac || g4.ac || '',
        sourceCrIds,
        sourceRefs: Array.isArray(src?.sourceRefs) && src.sourceRefs.length
          ? src.sourceRefs
          : sourceCrIds.map((cr) => ({ type: 'customer_raw', id: cr })),
      };
      if (parentEpicId !== undefined) out.parentEpicId = parentEpicId;
      return out;
    })
    .filter(Boolean);
}

function failMeta(reason, extra = {}) {
  return {
    ok: false,
    items: [],
    epics: [],
    backlogStructure: null,
    meta: {
      source: 'llm_failed',
      fallbackReason: reason,
      reasonCodes: [reason],
      shapeVersion: FR_FROM_CR_SHAPE_VERSION,
      llmCalls: 0,
      ...extra,
    },
  };
}

/**
 * @param {{ pack?: object, snapshot?: object, env?: object, generateJsonFn?: Function }} opts
 */
async function proposeFrFromCrWithLlm(opts = {}) {
  const env = opts.env || process.env;
  const pack = opts.pack || {};
  const snapshot = opts.snapshot || null;

  if (!isWhatFrFromCrFlagOn(env)) {
    return failMeta('WHAT_FR_FROM_CR_off');
  }
  if (!isLlmEnabled(env)) {
    return failMeta('AI_PLANNING_LLM_off');
  }

  const crRows = listCustomerRawIntake(pack, snapshot, env);
  if (!crRows.length) {
    return failMeta('empty_cr_intake');
  }

  const chunkSize = resolveFrFromCrChunk(env);
  const concurrency = resolveFrFromCrConcurrency(env);
  const chunks = [];
  for (let i = 0; i < crRows.length; i += chunkSize) {
    chunks.push(crRows.slice(i, i + chunkSize));
  }

  let localeInstruction = '';
  try {
    const {
      normalizeDeriveLocale,
      languageInstruction: langFn,
    } = require('../semantic/buildSemanticDeriveContext');
    localeInstruction = langFn(
      normalizeDeriveLocale(pack?.aiAnalysis?.deriveLocale || pack?.locale || env.PHASE1_DERIVE_LOCALE)
    );
  } catch {
    localeInstruction = '';
  }

  const gen = typeof opts.generateJsonFn === 'function' ? opts.generateJsonFn : generateJson;
  let llmCalls = 0;
  const t0 = Date.now();
  const timeoutMs = resolveFrFromCrTimeoutMs(env);
  console.info(
    `[fr-from-cr] start crIn=${crRows.length} chunks=${chunks.length} chunkSize=${chunkSize} concurrency=${concurrency} timeoutMs=${timeoutMs}`
  );

  /**
   * @param {number} ci
   * @returns {Promise<{ ok: true, value: { epics: object[], items: object[] } } | { ok: false, fail: object }>}
   */
  async function runChunk(ci) {
    const prompt = buildFrFromCrPrompt({ crRows: chunks[ci], localeInstruction });
    const numPredict = resolveFrFromCrNumPredictForChunk(chunks[ci].length, env);
    const tChunk = Date.now();
    let llmResult;
    try {
      llmResult = await gen({
        prompt,
        numPredict,
        numCtx: resolveFrFromCrNumCtx(env),
        timeoutMs,
        temperature: 0.1,
        // A 120s timeout must not be repeated 3× on the same model.
        retryOnTimeout: false,
        env,
      });
    } catch (err) {
      llmCalls += 1;
      return {
        ok: false,
        fail: failMeta(String(err?.message || err || 'llm_throw'), {
          reasonCodes: ['llm_throw', `chunk_${ci}`],
          llmCalls,
          llmMs: Date.now() - t0,
          chunks: chunks.length,
        }),
      };
    }
    llmCalls += 1;
    const chunkMs = Date.now() - tChunk;
    if (!llmResult?.ok || llmResult.data == null) {
      console.warn(
        `[fr-from-cr] chunk=${ci + 1}/${chunks.length} cr=${chunks[ci].length} numPredict=${numPredict} ms=${chunkMs} ok=false reason=${llmResult?.error || 'llm_failed'}`
      );
      return {
        ok: false,
        fail: failMeta(llmResult?.error || 'llm_failed', {
          reasonCodes: [llmResult?.error || 'llm_failed', `chunk_${ci}`],
          llmCalls,
          llmMs: Date.now() - t0,
          chunks: chunks.length,
          numPredict,
        }),
      };
    }
    const accepted = acceptFrFromCr(llmResult.data, chunks[ci]);
    if (!accepted.ok) {
      const contractErrors = (accepted.errors || ['contract_fail']).join('|');
      console.warn(
        `[fr-from-cr] chunk=${ci + 1}/${chunks.length} cr=${chunks[ci].length} ms=${chunkMs} ok=false reason=contract errors=${contractErrors}`
      );
      return {
        ok: false,
        fail: failMeta((accepted.errors || ['contract_fail']).join(','), {
          reasonCodes: [...(accepted.errors || ['contract_fail']), `chunk_${ci}`],
          llmCalls,
          llmMs: Date.now() - t0,
          chunks: chunks.length,
        }),
      };
    }
    const prefixedItems = accepted.items.map((item) => ({
      ...item,
      id: `c${ci}-${item.id}`,
      logicalId: `c${ci}-${item.id}`,
    }));
    // Prefix epic ids per chunk so identical EPIC-1 across chunks stay distinct until reconcile-by-name.
    const epicIdLocalRemap = {};
    const prefixedEpics = (accepted.epics || []).map((epic) => {
      const nextId = `c${ci}-${epic.id}`;
      epicIdLocalRemap[epic.id] = nextId;
      return {
        ...epic,
        id: nextId,
        sourceFrIds: (epic.sourceFrIds || []).map((fr) => `c${ci}-${fr}`),
        storyIds: (epic.storyIds || []).map((fr) => `c${ci}-${fr}`),
      };
    });
    for (const item of prefixedItems) {
      if (item.parentEpicId && epicIdLocalRemap[item.parentEpicId]) {
        item.parentEpicId = epicIdLocalRemap[item.parentEpicId];
      }
    }
    console.info(
      `[fr-from-cr] chunk=${ci + 1}/${chunks.length} cr=${chunks[ci].length} fr=${prefixedItems.length} numPredict=${numPredict} ms=${chunkMs} ok=true`
    );
    return { ok: true, value: { epics: prefixedEpics, items: prefixedItems } };
  }

  const laneCount = Math.max(1, Math.min(concurrency, chunks.length));
  /** @type {Array<{ ok: true, value: object } | { ok: false, fail: object } | undefined>} */
  const settled = new Array(chunks.length);
  let cursor = 0;
  async function lane() {
    while (true) {
      const ci = cursor;
      cursor += 1;
      if (ci >= chunks.length) return;
      settled[ci] = await runChunk(ci);
    }
  }
  await Promise.all(Array.from({ length: laneCount }, () => lane()));

  const failReasons = [];
  const chunkResults = [];
  for (const row of settled) {
    if (!row) {
      failReasons.push('chunk_incomplete');
      continue;
    }
    if (row.ok === false) {
      failReasons.push(row.fail?.meta?.fallbackReason || 'llm_failed');
      continue;
    }
    if (row.value?.items?.length) chunkResults.push(row.value);
  }
  if (!chunkResults.length) {
    return failMeta(failReasons[0] || 'missing_proposed_fr', {
      reasonCodes: failReasons.length ? failReasons : ['missing_proposed_fr'],
      llmCalls,
      llmMs: Date.now() - t0,
      chunks: chunks.length,
    });
  }
  if (failReasons.length) {
    console.warn(
      `[fr-from-cr] partial chunks ok=${chunkResults.length} failed=${failReasons.join(';')}`
    );
  }

  const reconciled = reconcileEpicsAcrossChunks(chunkResults);
  const items = renumberProposedFr(reconciled.items);
  if (!items.length) {
    return failMeta('missing_proposed_fr', {
      llmCalls,
      llmMs: Date.now() - t0,
      crIn: crRows.length,
    });
  }

  // Remap epic.sourceFrIds / storyIds to renumbered FR ids via old→new from renumber.
  // renumberProposedFr only changes id; track via index on reconciled.items.
  const oldToNew = new Map();
  for (let i = 0; i < reconciled.items.length; i += 1) {
    oldToNew.set(reconciled.items[i].id, items[i].id);
  }
  const epics = reconciled.epics.map((epic) => ({
    ...epic,
    sourceFrIds: (epic.sourceFrIds || [])
      .map((id) => oldToNew.get(id) || id)
      .filter(Boolean),
    storyIds: (epic.storyIds || []).map((id) => oldToNew.get(id) || id).filter(Boolean),
  }));

  const built = await buildBacklogStructureFromFr({
    frItems: items,
    epicsCatalog: epics,
    packId: opts.packId || 'pack',
    sourceSnapshotVersion: opts.sourceSnapshotVersion,
    generateJsonFn: opts.generateJsonFn,
    env: opts.env || process.env,
  });
  if (!built.ok) {
    console.warn(`[fr-from-cr] backlog deferred code=${built.code || 'backlog_structure_failed'}`);
    return {
      ok: true,
      items,
      epics,
      backlogStructure: null,
      meta: {
        source: 'llm_fr_from_cr',
        shapeVersion: FR_FROM_CR_SHAPE_VERSION,
        backlogDeferred: built.code || 'backlog_structure_failed',
        crIn: crRows.length,
        frOut: items.length,
        epicCount: epics.length,
        llmCalls,
        llmMs: Date.now() - t0,
        chunks: chunks.length,
        partialChunkErrors: failReasons,
      },
    };
  }

  console.info(
    `[fr-from-cr] crIn=${crRows.length} frOut=${items.length} epics=${epics.length} llmCalls=${llmCalls} epicMerged=${reconciled.epicReconcileMerged}`
  );
  return {
    ok: true,
    items,
    epics,
    backlogStructure: built.backlogStructure,
    meta: {
      source: 'llm_fr_from_cr',
      shapeVersion: FR_FROM_CR_SHAPE_VERSION,
      backlogSource: 'backlog_structure',
      crIn: crRows.length,
      frOut: items.length,
      epicCount: epics.length,
      llmCalls,
      llmMs: Date.now() - t0,
      chunks: chunks.length,
      epicReconcileMerged: reconciled.epicReconcileMerged,
      draftRevisionId: built.draftRevisionId,
    },
  };
}

function stripCanonicalRaw(host) {
  if (!host || typeof host !== 'object') return host;
  const next = { ...host };
  delete next.canonicalRaw;
  if (next.aiAnalysis && typeof next.aiAnalysis === 'object') {
    const ai = { ...next.aiAnalysis };
    delete ai.canonicalRaw;
    next.aiAnalysis = ai;
  }
  return next;
}

/** Snapshot/pack overlay so FR reads FR-* instead of canonical CR. */
function overlayAnalyzedFr(snapshot, pack, items = []) {
  const frs = items.map((row) => ({
    id: row.id,
    externalId: row.id,
    logicalId: row.id,
    title: row.title || row.name,
    name: row.name || row.title,
    description: row.description || '',
    ac: row.ac || row.acceptanceCriteria || '',
    acceptanceCriteria: row.acceptanceCriteria || row.ac || '',
    sourceCrIds: Array.isArray(row.sourceCrIds) ? [...row.sourceCrIds] : [],
    parentEpicId:
      row.parentEpicId === undefined || row.parentEpicId === null || row.parentEpicId === ''
        ? row.parentEpicId === null
          ? null
          : undefined
        : String(row.parentEpicId).trim(),
    level: 'Requirement',
  }));
  for (const fr of frs) {
    if (fr.parentEpicId === undefined) delete fr.parentEpicId;
  }
  const nextSnap = stripCanonicalRaw(snapshot);
  nextSnap.functionalRequirements = frs;
  if (nextSnap.projected?.srs) {
    nextSnap.projected = {
      ...nextSnap.projected,
      srs: { ...nextSnap.projected.srs, functionalRequirements: frs },
    };
  }
  const nextPack = stripCanonicalRaw(pack);
  nextPack.functionalRequirements = frs;
  if (nextPack.projected?.srs) {
    nextPack.projected = {
      ...nextPack.projected,
      srs: { ...nextPack.projected.srs, functionalRequirements: frs },
    };
  }
  return { snapshot: nextSnap, pack: nextPack };
}

module.exports = {
  isCustomerRequirementId,
  isProposedFrId,
  listCustomerRawIntake,
  buildFrFromCrPrompt,
  acceptFrFromCr,
  proposeFrFromCrWithLlm,
  overlayAnalyzedFr,
  renumberProposedFr,
  mergeProposedFrRequirements,
  reconcileEpicsAcrossChunks,
};
