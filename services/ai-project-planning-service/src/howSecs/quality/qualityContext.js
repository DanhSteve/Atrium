/**
 * Context pack for Quality / Test Case LLM.
 * Only fields present on the approved pack are copied. Ids stay verbatim.
 */

function asList(value) {
  if (Array.isArray(value)) return value.filter((row) => row && typeof row === 'object');
  if (Array.isArray(value?.items)) return value.items.filter((row) => row && typeof row === 'object');
  return [];
}

function idOf(row, keys, fallback) {
  for (const key of keys) {
    const value = String(row?.[key] || '').trim();
    if (value) return value;
  }
  return fallback;
}

function acceptanceLines(row) {
  const raw =
    row?.acceptanceCriteriaList ||
    row?.acceptanceCriteria ||
    row?.ac ||
    row?.acs ||
    row?.acceptance;
  const lines = [];
  const push = (text) => {
    const c = String(text || '').trim();
    if (c) lines.push(c);
  };
  if (Array.isArray(raw)) {
    for (const item of raw) {
      if (typeof item === 'string') push(item);
      else push(item?.text || item?.statement || item?.description || '');
    }
  } else if (typeof raw === 'string' && raw.trim()) {
    for (const part of raw.split('\n')) push(part);
  }
  return lines;
}

function compactFields(fields) {
  return Object.fromEntries(Object.entries(fields).filter(([, value]) =>
    Array.isArray(value) ? value.length : value != null && value !== ''
  ));
}

function briefFlow(value) {
  if (typeof value === 'string') return value.trim();
  if (Array.isArray(value)) return value.map(briefFlow).filter(Boolean);
  if (!value || typeof value !== 'object') return undefined;
  const fields = compactFields({
    condition: value.condition || value.trigger,
    action: value.action || value.step || value.description || value.text || value.name,
    expectedResult: value.expectedResult || value.result || value.outcome,
    steps: briefFlow(value.steps),
  });
  return Object.keys(fields).length ? fields : undefined;
}

function idList(row, keys) {
  const out = [];
  for (const key of keys) {
    const raw = row?.[key];
    const values = Array.isArray(raw) ? raw : raw ? [raw] : [];
    for (const item of values) {
      const id = String(item?.id || item || '').trim();
      if (id && !out.includes(id)) out.push(id);
    }
  }
  return out;
}

function briefSource(row, statement = row.statement || row.text) {
  return { id: row.id, title: row.title, statement: statement !== row.title ? statement : undefined };
}

const FR_LINK_KEYS = ['relatedFrIds', 'frIds', 'sourceFrIds'];

function briefUseCase(row, source) {
  return {
    ...briefSource(row, row.text || source.summary),
    actor: source.primaryActor || source.actor,
    mainFlow: briefFlow(source.mainFlow || source.basicFlow || source.flow || source.businessSteps || row.mainFlow),
    alternateFlows: briefFlow(source.alternateFlows || source.alternativeFlows || source.altFlows),
    exceptionFlows: briefFlow(source.exceptionFlows || source.exceptions || source.exceptionFlow),
    preconditions: briefFlow(source.preconditions || source.precondition),
    postconditions: briefFlow(source.postconditions || source.postcondition),
    ac: acceptanceLines(source),
    relatedFrIds: idList(source, FR_LINK_KEYS),
  };
}

function briefRule(row, source) {
  return {
    ...briefSource(row, source.statement || source.description || source.text || source.rule || row.text),
    relatedFrIds: idList(source, FR_LINK_KEYS),
  };
}

function briefNfr(row, source) {
  const threshold = [source.threshold, source.target, source.sla, source.value, row.threshold]
    .find((value) => value != null && value !== '');
  return {
    ...briefSource(row, source.statement || source.description || row.text),
    title: source.requirement || row.title,
    category: source.category || source.type,
    measurement: source.measurement || source.metric || source.measure || source.kpi || source.verification,
    threshold,
    scope: source.scope,
    constraint: source.constraint,
    ac: acceptanceLines(source),
    relatedFrIds: idList(source, FR_LINK_KEYS),
  };
}

function briefInterface(row, source) {
  const protocol = source.protocol || row.protocol;
  return {
    ...briefSource(row, source.description || source.statement || row.text),
    protocol,
    method: source.method !== protocol ? source.method : undefined,
    direction: source.direction,
    relatedFrIds: idList(source, FR_LINK_KEYS),
  };
}

function compactSources(rows, type, originals, idKeys, brief) {
  // Use the same row IDs as the context layer, including its fallback IDs.
  const byId = new Map(asList(originals).map((row, index) =>
    [idOf(row, idKeys, `${type}-${index + 1}`), row]
  ));
  return rows.map((row) => compactFields(brief(row, byId.get(row.id) || {})));
}

function sliceQualitySources(semantic, frSlices) {
  const slices = frSlices.map((frs) => ({ FR: frs }));
  const sliceLinks = frSlices.map((frs) => ({
    frIds: new Set(frs.map((row) => row.id)),
    ucIds: new Set(frs.flatMap((row) => row.relatedUcKeys || [])),
  }));
  for (const type of ['UC', 'NFR', 'BR', 'API']) {
    let nextUnlinked = 0;
    for (const source of semantic.sources[type]) {
      const linked = [];
      for (const [index, { frIds, ucIds }] of sliceLinks.entries()) {
        if (source.relatedFrIds?.some((id) => frIds.has(id)) || (type === 'UC' && ucIds.has(source.id))) {
          linked.push(index);
        }
      }
      // Include shared evidence wherever it is linked, and cover unlinked sources once.
      if (!linked.length) {
        linked.push(nextUnlinked);
        nextUnlinked = (nextUnlinked + 1) % slices.length;
      }
      for (const index of linked) (slices[index][type] ||= []).push(source);
    }
  }
  return slices.map((sources) => ({ ...semantic, sources: compactFields(sources) }));
}

async function buildQualitySemantic({ pack = {}, container = {}, toolData = {}, snapshot = null, env = process.env, contextPackage = null, snapshotId = null } = {}) {
  const {
    assembleHowToolContext,
    contextAllowsWork,
    missingSlotsFor,
  } = require('../../semanticLayer/howToolContext');
  const layer = await assembleHowToolContext({
    purpose: 'QUALITY',
    pack,
    container,
    toolData,
    snapshot,
    snapshotId,
    contextPackage,
    env,
  });
  const useCases = layer.requiredData?.useCases || [];
  const frs = layer.requiredData?.functionalRequirements || [];
  const nfrs = layer.requiredData?.nfrs || [];
  const businessRules = layer.requiredData?.businessRules || [];
  const interfaces = layer.requiredData?.interfaces || [];
  const sources = {
    FR: frs.map((row) => compactFields({
      ...briefSource(row),
      ac: row.ac,
      relatedUcKeys: row.relatedUcKeys,
    })),
    UC: compactSources(useCases, 'UC', pack.useCases, ['externalId', 'ucKey', 'id'], briefUseCase),
    NFR: compactSources(nfrs, 'NFR', pack.nonFunctionalRequirements, ['externalId', 'nfrId', 'id'], briefNfr),
    BR: compactSources(businessRules, 'BR', pack.businessRules, ['externalId', 'brId', 'id'], briefRule),
    API: compactSources(interfaces, 'API', pack.interfaces, ['externalId', 'id'], briefInterface),
  };
  const technical = pack.technical || snapshot?.projected?.technical || toolData.technical || {};
  const environments = Array.isArray(technical.environments)
    ? technical.environments
        .map((item) => (typeof item === 'string' ? item : item?.name || item?.key))
        .filter(Boolean)
    : [];
  const missingSlots = missingSlotsFor('QUALITY', layer);
  const openQuestions = [];
  if (!environments.length) {
    openQuestions.push({
      code: 'QUAL_NO_ENV_SNAP',
      message: 'Chưa có technical.environments trên SNAP/pack — không hardcode env.',
    });
  }
  return {
    ok: contextAllowsWork(layer) && missingSlots.length === 0,
    missingSlots,
    openQuestions,
    allowLists: {
      ucKeys: useCases.map((row) => row.id),
      frIds: frs.map((row) => row.id),
      nfrIds: nfrs.map((row) => row.id),
      brIds: businessRules.map((row) => row.id),
      apiIds: interfaces.map((row) => row.id),
      environments,
    },
    semantic: compactFields({
      sources,
      environments: [...new Set(environments)],
      definitions: [...new Set((layer.supportingContext?.definitions || []).map((row) => row.text).filter(Boolean))],
    }),
  };
}

module.exports = { buildQualitySemantic, sliceQualitySources };
