/**
 * Thread lock for the redis-lg LangGraph checkpointer.
 * Checkpoint blobs stay on redis-lg. This collection only stores who holds the thread.
 */

const crypto = require('crypto');
const os = require('os');

const LG_LOCK_COLLECTION = 'lg_locks';
const DEFAULT_LOCK_LEASE_MS = 120_000;
const DEFAULT_RETRY_DELAYS_MS = Object.freeze([0, 40, 80, 160, 320]);
const LOCK_OWNER = `lg:${os.hostname()}:${process.pid}:${crypto.randomBytes(4).toString('hex')}`;

function canClaimLock(doc, owner, now) {
  if (!doc) return true;
  if (doc.owner === owner) return true;
  const exp = doc.expiresAt ? new Date(doc.expiresAt).getTime() : 0;
  return exp <= now.getTime();
}

function lockClaimFilter(threadId, owner, now) {
  return {
    _id: threadId,
    $or: [{ owner }, { expiresAt: { $lte: now } }],
  };
}

function threadIdOf(config) {
  const id = config?.configurable?.thread_id;
  const text = typeof id === 'string' ? id.trim() : '';
  return text;
}

function delay(ms, sleep) {
  if (!ms) return Promise.resolve();
  const wait = typeof sleep === 'function' ? sleep : (n) => new Promise((resolve) => setTimeout(resolve, n));
  return wait(ms);
}

function createMongoLgLock({
  collection,
  owner = LOCK_OWNER,
  leaseMs = DEFAULT_LOCK_LEASE_MS,
  retryDelaysMs = DEFAULT_RETRY_DELAYS_MS,
  sleep = null,
} = {}) {
  if (!collection || typeof collection.findOneAndUpdate !== 'function') {
    throw new Error('MongoLG lock requires a collection');
  }
  const depthByThread = new Map();

  async function claimOnce(id, now) {
    const expiresAt = new Date(now.getTime() + leaseMs);
    try {
      await collection.findOneAndUpdate(
        lockClaimFilter(id, owner, now),
        { $set: { owner, expiresAt }, $currentDate: { touchedAt: true } },
        { upsert: true, returnDocument: 'after' }
      );
      return true;
    } catch (error) {
      if (error?.code === 11000) return false;
      throw error;
    }
  }

  function releaseOf(id) {
    return async function release() {
      const left = (depthByThread.get(id) || 1) - 1;
      if (left > 0) {
        depthByThread.set(id, left);
        return;
      }
      depthByThread.delete(id);
      await collection.updateOne(
        { _id: id, owner },
        { $set: { expiresAt: new Date(0) } }
      );
    };
  }

  async function acquire(threadId) {
    const id = String(threadId || '').trim();
    if (!id) return async function releaseUnlocked() {};
    const held = depthByThread.get(id) || 0;
    if (held > 0) {
      depthByThread.set(id, held + 1);
      return releaseOf(id);
    }
    const delays = Array.isArray(retryDelaysMs) && retryDelaysMs.length
      ? retryDelaysMs
      : DEFAULT_RETRY_DELAYS_MS;
    for (let attempt = 0; attempt < delays.length; attempt += 1) {
      await delay(delays[attempt], sleep);
      const claimed = await claimOnce(id, new Date());
      if (!claimed) continue;
      depthByThread.set(id, 1);
      return releaseOf(id);
    }
    // A busy lock must not reject the checkpoint write. An unhandled rejection
    // here is reported as "Lượt dừng vì lỗi" and stops the run.
    console.warn('[agent_core] mongo lock busy thread=%s — checkpoint continues', id);
    return async function releaseSkipped() {};
  }

  return { acquire, owner, collectionName: LG_LOCK_COLLECTION };
}

function withMongoLgLock(saver, lock) {
  if (!lock) return saver;
  return new Proxy(saver, {
    get(target, prop, receiver) {
      if (prop === 'put' || prop === 'putWrites') {
        return async function lockedWrite(config, ...args) {
          const release = await lock.acquire(threadIdOf(config));
          try {
            return await target[prop](config, ...args);
          } finally {
            await release();
          }
        };
      }
      const value = Reflect.get(target, prop, receiver);
      return typeof value === 'function' ? value.bind(target) : value;
    },
  });
}

module.exports = {
  LG_LOCK_COLLECTION,
  DEFAULT_LOCK_LEASE_MS,
  DEFAULT_RETRY_DELAYS_MS,
  canClaimLock,
  lockClaimFilter,
  threadIdOf,
  createMongoLgLock,
  withMongoLgLock,
};
