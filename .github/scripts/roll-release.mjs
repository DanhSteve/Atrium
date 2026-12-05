#!/usr/bin/env node
/**
 * Plan Swarm image rolls from release-manifest.json (promote-only).
 * Pure planner — no docker. Used by roll-release.sh and unit tests.
 *
 * Usage:
 *   node .github/scripts/roll-release.mjs --next ./release-manifest.json \
 *     [--prev ./prev-release-manifest.json] [--existing atrium_auth-service,…] [--json]
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const STACK_PREFIX = 'atrium_';

/** Catalog image name → Swarm service name (without stack prefix). */
export function swarmServiceName(image) {
  if (image === 'client') return 'web-client';
  return String(image || '').trim();
}

export function fullSwarmName(imageOrService) {
  const short = swarmServiceName(imageOrService);
  if (short.startsWith(STACK_PREFIX)) return short;
  return `${STACK_PREFIX}${short}`;
}

/** RULE-01 / RULE-02 */
export function updateOrderForService(swarmShortName) {
  const name = String(swarmShortName || '').replace(new RegExp(`^${STACK_PREFIX}`), '');
  if (name === 'voice-service') return 'stop-first';
  return 'start-first';
}

/** RULE-04 — companion Swarm services sharing the same image digest. */
export function companionServices(image) {
  switch (image) {
    case 'project-service':
      return ['project-worker'];
    case 'notification-service':
      return ['notification-dispatch-worker'];
    case 'ai-project-planning-service':
      return ['ai-project-planning-llm-jobs-worker'];
    default:
      return [];
  }
}

export function normalizeDigestRef(digest) {
  const d = String(digest || '').trim();
  if (!d) return '';
  if (d.includes('@sha256:')) return d;
  if (d.startsWith('sha256:')) return d;
  return d;
}

function digestKey(digest) {
  const d = normalizeDigestRef(digest);
  const at = d.lastIndexOf('@');
  if (at >= 0) return d.slice(at + 1);
  return d;
}

function digestsEqual(a, b) {
  const ka = digestKey(a);
  const kb = digestKey(b);
  if (!ka || !kb) return false;
  return ka === kb;
}

/**
 * @param {object} opts
 * @param {object} opts.nextManifest
 * @param {object|null} [opts.prevManifest]
 * @param {string[]|Set<string>|null} [opts.existingServices] — full or short Swarm names; if null, include all companions
 * @returns {{ releaseId: string, commit: string, updates: Array<{image:string,swarmService:string,fullName:string,digest:string,order:string}> }}
 */
export function planRoll(opts) {
  const next = opts.nextManifest || {};
  const prev = opts.prevManifest || null;
  const services = next.services || {};
  const prevServices = prev?.services || {};

  let existing = null;
  if (opts.existingServices != null) {
    existing = new Set(
      [...opts.existingServices].map((n) => {
        const s = String(n).trim();
        return s.startsWith(STACK_PREFIX) ? s : `${STACK_PREFIX}${s}`;
      })
    );
  }

  const updates = [];
  const seen = new Set();

  function pushUpdate(image, swarmShort, digest) {
    const fullName = `${STACK_PREFIX}${swarmShort}`;
    if (seen.has(fullName)) return;
    if (existing && !existing.has(fullName)) return;
    seen.add(fullName);
    updates.push({
      image,
      swarmService: swarmShort,
      fullName,
      digest: normalizeDigestRef(digest),
      order: updateOrderForService(swarmShort),
    });
  }

  for (const [image, meta] of Object.entries(services)) {
    const nextDigest = meta?.digest;
    if (!nextDigest || !String(nextDigest).includes('sha256:')) {
      throw new Error(`Invalid digest for ${image}: ${nextDigest}`);
    }
    const prevDigest = prevServices[image]?.digest;
    if (prevDigest && digestsEqual(nextDigest, prevDigest)) {
      continue;
    }

    const primary = swarmServiceName(image);
    pushUpdate(image, primary, nextDigest);

    for (const companion of companionServices(image)) {
      pushUpdate(image, companion, nextDigest);
    }
  }

  updates.sort((a, b) => a.fullName.localeCompare(b.fullName));

  return {
    releaseId: next.releaseId || '',
    commit: next.commit || '',
    updates,
  };
}

function parseArgs(argv) {
  const out = {
    next: '',
    prev: '',
    existing: '',
    json: false,
  };
  for (let i = 2; i < argv.length; i += 1) {
    const k = argv[i];
    const v = argv[i + 1];
    switch (k) {
      case '--next':
        out.next = v;
        i += 1;
        break;
      case '--prev':
        out.prev = v;
        i += 1;
        break;
      case '--existing':
        out.existing = v;
        i += 1;
        break;
      case '--json':
        out.json = true;
        break;
      default:
        throw new Error(`Unknown arg: ${k}`);
    }
  }
  return out;
}

function readJson(filePath) {
  return JSON.parse(fs.readFileSync(filePath, 'utf8'));
}

function main() {
  const args = parseArgs(process.argv);
  if (!args.next) {
    throw new Error('--next <release-manifest.json> is required');
  }
  const nextManifest = readJson(args.next);
  const prevManifest = args.prev ? readJson(args.prev) : null;
  const existingServices = args.existing
    ? args.existing.split(',').map((s) => s.trim()).filter(Boolean)
    : null;

  const plan = planRoll({ nextManifest, prevManifest, existingServices });

  if (args.json) {
    process.stdout.write(`${JSON.stringify(plan, null, 2)}\n`);
    return;
  }

  for (const u of plan.updates) {
    console.log(
      [
        'docker',
        'service',
        'update',
        '--image',
        u.digest,
        '--update-parallelism',
        '1',
        '--update-failure-action',
        'rollback',
        '--update-order',
        u.order,
        '--with-registry-auth',
        u.fullName,
      ].join(' ')
    );
  }
  if (!plan.updates.length) {
    console.error('No services to roll (digests unchanged).');
  } else {
    console.error(`Planned ${plan.updates.length} service update(s) for ${plan.releaseId || plan.commit}`);
  }
}

const isDirect =
  process.argv[1] &&
  path.resolve(process.argv[1]) === path.resolve(fileURLToPath(import.meta.url));

if (isDirect) {
  try {
    main();
  } catch (err) {
    console.error(err.message || err);
    process.exit(1);
  }
}
