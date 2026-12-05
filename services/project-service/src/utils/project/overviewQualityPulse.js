/**
 * Overview quality pulse — pure counts for change requests and two test lanes.
 *
 * Development lane: cases run while work is being built (attached to a work item,
 * or created by hand and not part of the output catalog).
 * Output lane: delivery suite from the quality plan (meta stamp or sourceUcKey, DEC D2).
 * A catalog case that is also attached to a work item is counted in both lanes:
 * once as the delivery gate, once as a run on that work item.
 */

const CHANGE_REQUEST_STATUSES = Object.freeze([
  'draft',
  'pending',
  'reviewing',
  'approved',
  'applied',
  'rejected',
  'deferred',
]);

const CHANGE_REQUEST_OPEN = new Set(['draft', 'pending', 'reviewing', 'approved']);

const OUTPUT_SEED_SOURCE = 'qualityPlan.catalogPlan';

function emptyResultBucket() {
  return { total: 0, pass: 0, fail: 0, none: 0, retest: 0, passPercent: 0 };
}

function isOutputTestCase(row) {
  const meta = row?.meta && typeof row.meta === 'object' ? row.meta : {};
  if (meta.outputSuite === true) return true;
  if (String(meta.seedSource || '') === OUTPUT_SEED_SOURCE) return true;
  return Boolean(String(row?.sourceUcKey || '').trim());
}

function bumpResult(bucket, row, { includeRetest = false } = {}) {
  bucket.total += 1;
  const result = String(row?.lastResult || '')
    .trim()
    .toLowerCase();
  if (result === 'pass') bucket.pass += 1;
  else if (result === 'fail') bucket.fail += 1;
  else bucket.none += 1;
  if (includeRetest && row?.needsRetest) bucket.retest += 1;
}

function withPassPercent(bucket) {
  const total = Number(bucket.total) || 0;
  return {
    ...bucket,
    passPercent: total ? Math.round((Number(bucket.pass) / total) * 100) : 0,
  };
}

function summarizeChangeRequests(rows = []) {
  const byStatus = {};
  for (const status of CHANGE_REQUEST_STATUSES) byStatus[status] = 0;
  for (const row of rows || []) {
    const status = String(row?.status || '')
      .trim()
      .toLowerCase();
    if (!Object.prototype.hasOwnProperty.call(byStatus, status)) continue;
    byStatus[status] += 1;
  }
  let open = 0;
  let total = 0;
  for (const status of CHANGE_REQUEST_STATUSES) {
    const n = byStatus[status];
    total += n;
    if (CHANGE_REQUEST_OPEN.has(status)) open += n;
  }
  return { total, open, byStatus };
}

function summarizeTestLanes(rows = []) {
  const development = emptyResultBucket();
  const output = emptyResultBucket();
  let onWork = 0;
  let outputUnlinked = 0;

  for (const row of rows || []) {
    const outputLane = isOutputTestCase(row);
    const linked = Boolean(String(row?.workItemId || '').trim());
    if (linked || !outputLane) {
      bumpResult(development, row, { includeRetest: true });
      if (linked) onWork += 1;
    }
    if (outputLane) {
      bumpResult(output, row);
      if (!linked) outputUnlinked += 1;
    }
  }

  return {
    development: { ...withPassPercent(development), onWork },
    output: { ...withPassPercent(output), unlinked: outputUnlinked },
  };
}

module.exports = {
  CHANGE_REQUEST_STATUSES,
  isOutputTestCase,
  summarizeChangeRequests,
  summarizeTestLanes,
};
