/**
 * Thread lock for the redis-lg LangGraph checkpointer.
 * Checkpoint blobs stay on redis-lg. This collection only stores who holds the thread.
 */

const crypto = require('crypto');
const os = require('os');

const LG_LOCK_COLLECTION = 'lg_locks';
const DEFAULT_LOCK_LEASE_MS = 120_000;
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

function createMongoLgLock({ collection, owner = LOCK_OWNER, leaseMs = DEFAULT_LOCK_LEASE_MS } = {}) {
  if (!collection || typeof collection.findOneAndUpdate !== 'function') {
    throw new Error('MongoLG lock requires a collection');
  }

  async function acquire(threadId) {
    const id = String(threadId || '').trim();
    if (!id) return async function releaseUnlocked() {};
    const now = new Date();
    const expiresAt = new Date(now.getTime() + leaseMs);
    try {
      await collection.findOneAndUpdate(
        lockClaimFilter(id, owner, now),
        { $set: { owner, expiresAt }, $currentDate: { touchedAt: true } },
        { upsert: true, returnDocument: 'after' }
      );
    } catch (error) {
      if (error?.code === 11000) {
        const err = new Error('LangGraph thread lock is held');
        err.code = 'MONGO_LG_LOCK_HELD';
        throw err;
      }
      throw error;
    }
    return async function release() {
      await collection.updateOne(
        { _id: id, owner },
        { $set: { expiresAt: new Date(0) } }
      );
    };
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
  canClaimLock,
  lockClaimFilter,
  threadIdOf,
  createMongoLgLock,
  withMongoLgLock,
};
