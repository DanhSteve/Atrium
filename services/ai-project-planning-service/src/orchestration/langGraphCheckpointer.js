/**
 * Agent Core — LangGraph checkpointer factory (RULE-LG-CP-01 SoT).
 * When LG_REDIS_URL is set, checkpoint blobs use RedisSaver on redis-lg.
 * The thread lock for that saver is Mongo collection lg_locks (not the checkpoint body).
 * MongoDBSaver is only the fallback when redis-lg is not configured.
 * Plain redis:7-alpine → MemorySaver (explicit AGENT_CORE_LG_MEMORY=1 to silence warn).
 * checkpoint saveCheckpoint is telemetry/projection only — not phase resume SoT.
 * When AGENT_CORE_HITL_INTERRUPT=1, callers must assertDurableCheckpointerForInRunHitl.
 */

const { MemorySaver } = require('@langchain/langgraph');
const {
  LG_LOCK_COLLECTION,
  createMongoLgLock,
  withMongoLgLock,
} = require('./mongoLgLock');

let cachedRedis = null;
let cachedRedisUrl = null;
let cachedRedisLockUri = null;
let cachedProbe = null;
let cachedMongo = null;
let cachedMongoUri = null;
let cachedLock = null;
let cachedLockUri = null;

/** Minutes. RedisSaver stores seconds as defaultTTL * 60. redis-lg checkpoints expire after 1 day. */
const CHECKPOINT_TTL_MINUTES = 60 * 24;
/** Seconds. Atlas checkpointer stays 7 days; redis-lg is the 1-day store. */
const MONGO_CHECKPOINT_TTL_SECONDS = 60 * 60 * 24 * 7;
const DEFAULT_CHECKPOINT_DB = 'ai_project_planning_db';
const LG_CHECKPOINT_COLLECTION = 'lg_checkpoints';
const LG_CHECKPOINT_WRITES_COLLECTION = 'lg_checkpoint_writes';

/**
 * node-redis crashes the process when 'error' has no listener.
 * A dropped socket (ECONNRESET) during checkpoint then leaves HOW stuck on plan/select.
 * @param {{ client?: { on?: Function } }} saver
 */
function bindRedisSaverErrorHandler(saver) {
  const client = saver?.client;
  if (!client || typeof client.on !== 'function' || client.__vhErrorBound) return;
  client.__vhErrorBound = true;
  client.on('error', (error) => {
    console.error(
      '[agent_core] redis checkpointer socket',
      error?.code || '',
      error?.message || error
    );
    if (cachedRedis === saver) {
      cachedRedis = null;
      cachedRedisUrl = null;
    }
  });
}

/**
 * Prefer dedicated LangGraph Redis Stack (RedisJSON) over app Redis alpine.
 * LG_REDIS_URL / AGENT_CORE_LG_REDIS_URL — ví dụ redis://redis-lg:6379
 */
function redisUrlFromEnv(env = process.env) {
  const lg =
    String(env.LG_REDIS_URL || env.AGENT_CORE_LG_REDIS_URL || '').trim();
  if (lg) return lg;
  const explicit = String(env.REDIS_URL || '').trim();
  if (explicit) return explicit;
  const host = String(env.REDIS_HOST || '127.0.0.1').trim() || '127.0.0.1';
  const port = String(env.REDIS_PORT || '6379').trim() || '6379';
  const pass = String(env.REDIS_PASSWORD || '').trim();
  const useAuth =
    String(env.REDIS_USE_AUTH || '').trim().toLowerCase() === 'true' ||
    String(env.REDIS_USE_AUTH || '').trim() === '1';
  if (pass && useAuth) {
    return `redis://:${encodeURIComponent(pass)}@${host}:${port}`;
  }
  return `redis://${host}:${port}`;
}

/**
 * Same URI order as server.js. Database name is the path on that URI
 * (ai_project_planning_db on the shared Atlas cluster).
 * @param {NodeJS.ProcessEnv} [env]
 * @returns {{ uri: string, dbName: string }|null}
 */
function mongoCheckpointTarget(env = process.env) {
  const uri = String(
    env.AI_PROJECT_PLANNING_MONGODB_URI || env.MONGODB_URI || ''
  ).trim();
  if (!uri) return null;
  const match = uri.match(/mongodb(?:\+srv)?:\/\/[^/]+\/([^/?]+)/i);
  const dbName = match && match[1] ? decodeURIComponent(match[1]) : DEFAULT_CHECKPOINT_DB;
  return { uri, dbName };
}

async function openMongoCheckpointer(target) {
  if (cachedMongo && cachedMongoUri === target.uri) {
    return { checkpointer: cachedMongo, kind: 'mongodb' };
  }
  const { MongoClient } = require('mongodb');
  const { MongoDBSaver } = require('@langchain/langgraph-checkpoint-mongodb');
  const client = new MongoClient(target.uri, { serverSelectionTimeoutMS: 10000 });
  const saver = new MongoDBSaver({
    client,
    dbName: target.dbName,
    checkpointCollectionName: LG_CHECKPOINT_COLLECTION,
    checkpointWritesCollectionName: LG_CHECKPOINT_WRITES_COLLECTION,
    ttl: MONGO_CHECKPOINT_TTL_SECONDS,
  });
  const setupErrors = await saver.setup();
  if (setupErrors.length) {
    await client.close().catch(() => {});
    throw setupErrors[0];
  }
  cachedMongo = saver;
  cachedMongoUri = target.uri;
  console.info('[agent_core] checkpointer=mongodb db=%s', target.dbName);
  return { checkpointer: saver, kind: 'mongodb' };
}

function preferMemory(env = process.env) {
  const raw = String(env.AGENT_CORE_LG_MEMORY ?? '').trim().toLowerCase();
  return raw === '1' || raw === 'true' || raw === 'on';
}

/**
 * Swarm uses redis:7-alpine without RedisJSON/RediSearch.
 * RedisSaver needs JSON.SET — probe before adopting it.
 */
async function probeRedisJsonSupport(url) {
  if (cachedProbe && cachedProbe.url === url) return cachedProbe.ok;
  const Redis = require('ioredis');
  const client = new Redis(url, {
    maxRetriesPerRequest: 1,
    connectTimeout: 4000,
    enableOfflineQueue: false,
    lazyConnect: true,
  });
  let ok = false;
  try {
    await client.connect();
    const key = `__vh_lg_json_probe_${Date.now()}`;
    await client.call('JSON.SET', key, '$', '"ok"');
    await client.call('JSON.DEL', key);
    ok = true;
  } catch {
    ok = false;
  } finally {
    try {
      client.disconnect();
    } catch {
      /* ignore */
    }
  }
  cachedProbe = { url, ok };
  return ok;
}

/**
 * Normalize accidental misuse: Promise / { checkpointer, kind } / raw saver.
 * LangGraph requires BaseCheckpointSaver with getTuple — not a Promise wrapper.
 * @param {unknown} value
 * @returns {object|null}
 */
function unwrapCheckpointer(value) {
  if (!value || typeof value !== 'object') return null;
  if (typeof value.then === 'function') return null; // unresolved Promise — caller must await
  if (typeof value.getTuple === 'function') return value;
  if (value.checkpointer && typeof value.checkpointer.getTuple === 'function') {
    return value.checkpointer;
  }
  return null;
}

/**
 * redis-lg wins over Atlas whenever LG_REDIS_URL is set.
 * MongoDBSaver is not used for blobs in that case — only lg_locks.
 * @param {NodeJS.ProcessEnv} [env]
 * @returns {'memory'|'redis-lg'|'mongodb'|'redis'}
 */
function selectCheckpointerBackend(env = process.env) {
  if (preferMemory(env)) return 'memory';
  const lg = String(env.LG_REDIS_URL || env.AGENT_CORE_LG_REDIS_URL || '').trim();
  if (lg) return 'redis-lg';
  if (mongoCheckpointTarget(env)) return 'mongodb';
  return 'redis';
}

async function openMongoLgLock(target) {
  if (cachedLock && cachedLockUri === target.uri) return cachedLock;
  const { MongoClient } = require('mongodb');
  const client = new MongoClient(target.uri, { serverSelectionTimeoutMS: 10000 });
  await client.connect();
  const collection = client.db(target.dbName).collection(LG_LOCK_COLLECTION);
  try {
    await collection.createIndex(
      { expiresAt: 1 },
      { expireAfterSeconds: 0, name: 'lg_lock_ttl' }
    );
  } catch (error) {
    await client.close().catch(() => {});
    throw error;
  }
  const lock = createMongoLgLock({ collection });
  cachedLock = lock;
  cachedLockUri = target.uri;
  console.info('[agent_core] checkpointer lock=mongodb collection=%s', LG_LOCK_COLLECTION);
  return lock;
}

async function openRedisCheckpointer(url, env) {
  const lockTarget =
    selectCheckpointerBackend(env) === 'redis-lg' ? mongoCheckpointTarget(env) : null;
  const lockUri = lockTarget ? lockTarget.uri : '';
  if (cachedRedis && cachedRedisUrl === url && cachedRedisLockUri === lockUri) {
    return cachedRedis;
  }
  const { RedisSaver } = require('@langchain/langgraph-checkpoint-redis');
  const saver = await RedisSaver.fromUrl(url, {
    defaultTTL: CHECKPOINT_TTL_MINUTES,
    refreshOnRead: true,
  });
  bindRedisSaverErrorHandler(saver);
  const lock = lockTarget ? await openMongoLgLock(lockTarget) : null;
  const wrapped = withMongoLgLock(saver, lock);
  cachedRedis = wrapped;
  cachedRedisUrl = url;
  cachedRedisLockUri = lockUri;
  console.info(
    '[agent_core] checkpointer=redis lock=%s',
    lock ? 'mongodb' : 'none'
  );
  return wrapped;
}

/**
 * @param {{ env?: NodeJS.ProcessEnv, forceMemory?: boolean }} [opts]
 * @returns {Promise<{ checkpointer: object, kind: 'mongodb'|'redis'|'memory' }>}
 */
async function getLangGraphCheckpointer(opts = {}) {
  const env = opts.env || process.env;
  if (opts.forceMemory || preferMemory(env)) {
    console.info('[agent_core] checkpointer=memory (AGENT_CORE_LG_MEMORY or force)');
    return { checkpointer: new MemorySaver(), kind: 'memory' };
  }

  const backend = selectCheckpointerBackend(env);
  if (backend === 'mongodb') {
    return openMongoCheckpointer(mongoCheckpointTarget(env));
  }

  try {
    const url = redisUrlFromEnv(env);
    const jsonOk = await probeRedisJsonSupport(url);
    if (!jsonOk) {
      console.warn(
        '[agent_core] Redis lacks RedisJSON (JSON.SET) — using MemorySaver; set AGENT_CORE_LG_MEMORY=1 to silence'
      );
      return { checkpointer: new MemorySaver(), kind: 'memory' };
    }
    const checkpointer = await openRedisCheckpointer(url, env);
    return { checkpointer, kind: 'redis' };
  } catch (error) {
    if (backend === 'redis-lg' && mongoCheckpointTarget(env)) {
      throw error;
    }
    console.warn(
      '[agent_core] RedisSaver unavailable, MemorySaver:',
      error?.message || error
    );
    return { checkpointer: new MemorySaver(), kind: 'memory' };
  }
}

/** Test helper — drop cached Redis saver */
function _resetLangGraphCheckpointerCacheForTests() {
  cachedRedis = null;
  cachedRedisUrl = null;
  cachedRedisLockUri = null;
  cachedProbe = null;
  cachedMongo = null;
  cachedMongoUri = null;
  cachedLock = null;
  cachedLockUri = null;
}

module.exports = {
  getLangGraphCheckpointer,
  unwrapCheckpointer,
  redisUrlFromEnv,
  probeRedisJsonSupport,
  preferMemory,
  mongoCheckpointTarget,
  selectCheckpointerBackend,
  bindRedisSaverErrorHandler,
  CHECKPOINT_TTL_MINUTES,
  _resetLangGraphCheckpointerCacheForTests,
};
