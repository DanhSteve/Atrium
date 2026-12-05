#!/usr/bin/env node
/**
 * Backfill mã hóa at-rest: email (auth_db, user_db) và task text (task_db).
 *
 * Yêu cầu: ENCRYPTION_MASTER_KEY (≥32 byte) trong môi trường.
 * Chạy từ root repo:
 *   node scripts/backfill-field-encryption.js --target=auth|user|task|all
 */
require('dotenv').config({ path: require('path').join(__dirname, '..', '.env') });

const mongoose = require('mongoose');
const { isEncryptionEnabled } = require('../shared/utils/fieldCrypto');
const { migrateEmailOnDocument } = require('../shared/utils/emailPii');
const { migrateDateOfBirthOnDocument } = require('../shared/utils/dateOfBirthPii');
const { writeTaskPayload, readTaskFromStored } = require('../services/task-service/src/utils/taskPii');

const BATCH = Math.max(50, parseInt(process.env.BACKFILL_BATCH_SIZE || '200', 10) || 200);

function parseTarget() {
  const arg = process.argv.find((a) => a.startsWith('--target='));
  return (arg ? arg.split('=')[1] : 'all').toLowerCase();
}

async function connect(uri, label) {
  if (!uri) {
    console.warn(`[skip] Thiếu URI cho ${label}`);
    return null;
  }
  const conn = await mongoose.createConnection(uri).asPromise();
  console.log(`[ok] ${label}`);
  return conn;
}

async function backfillEmails(conn, collectionName) {
  const col = conn.collection(collectionName);
  let lastId = null;
  let updated = 0;
  let scanned = 0;

  for (;;) {
    const filter = lastId ? { _id: { $gt: lastId } } : {};
    const docs = await col
      .find(filter)
      .sort({ _id: 1 })
      .limit(BATCH)
      .toArray();
    if (!docs.length) break;

    for (const doc of docs) {
      scanned += 1;
      lastId = doc._id;
      const { persist } = migrateEmailOnDocument(doc);
      if (!persist) continue;
      await col.updateOne({ _id: doc._id }, { $set: persist });
      updated += 1;
    }
    console.log(`  ${collectionName}: scanned=${scanned} updated=${updated}`);
  }
  return { scanned, updated };
}

async function backfillDateOfBirth(conn, collectionName) {
  const col = conn.collection(collectionName);
  let lastId = null;
  let updated = 0;
  let scanned = 0;

  for (;;) {
    const filter = lastId ? { _id: { $gt: lastId } } : {};
    const docs = await col
      .find(filter)
      .sort({ _id: 1 })
      .limit(BATCH)
      .toArray();
    if (!docs.length) break;

    for (const doc of docs) {
      scanned += 1;
      lastId = doc._id;
      const { persist } = migrateDateOfBirthOnDocument(doc);
      if (!persist) continue;
      await col.updateOne({ _id: doc._id }, { $set: persist });
      updated += 1;
    }
    console.log(`  ${collectionName} DOB: scanned=${scanned} updated=${updated}`);
  }
  return { scanned, updated };
}

async function backfillTasks(conn) {
  const col = conn.collection('tasks');
  let lastId = null;
  let updated = 0;
  let scanned = 0;

  for (;;) {
    const filter = lastId ? { _id: { $gt: lastId } } : {};
    const docs = await col
      .find(filter)
      .sort({ _id: 1 })
      .limit(BATCH)
      .toArray();
    if (!docs.length) break;

    for (const doc of docs) {
      scanned += 1;
      lastId = doc._id;
      const plain = readTaskFromStored(doc);
      const patch = writeTaskPayload({
        title: plain.title,
        summary: plain.summary,
        description: plain.description,
        comments: plain.comments,
        attachments: plain.attachments,
      });
      const needs =
        doc.title !== patch.title ||
        doc.summary !== patch.summary ||
        doc.description !== patch.description ||
        JSON.stringify(doc.comments || []) !== JSON.stringify(patch.comments || []) ||
        JSON.stringify(doc.attachments || []) !== JSON.stringify(patch.attachments || []);
      if (!needs) continue;
      await col.updateOne({ _id: doc._id }, { $set: patch });
      updated += 1;
    }
    console.log(`  tasks: scanned=${scanned} updated=${updated}`);
  }
  return { scanned, updated };
}

async function main() {
  if (!isEncryptionEnabled()) {
    console.error('ENCRYPTION_MASTER_KEY chưa bật — không thể backfill.');
    process.exit(1);
  }

  const target = parseTarget();
  const runAuth = target === 'all' || target === 'auth';
  const runUser = target === 'all' || target === 'user';
  const runTask = target === 'all' || target === 'task';

  const authUri = process.env.MONGODB_URI || process.env.AUTH_MONGODB_URI;
  const userUri = process.env.USER_MONGODB_URI || process.env.MONGODB_URI;
  const taskUri = process.env.TASK_MONGODB_URI || process.env.MONGODB_URI;

  const conns = [];

  try {
    if (runAuth) {
      const c = await connect(authUri, 'auth_db');
      if (c) {
        conns.push(c);
        console.log('[auth] userauths…');
        await backfillEmails(c, 'userauths');
        await backfillDateOfBirth(c, 'userauths');
      }
    }
    if (runUser) {
      const c = await connect(userUri, 'user_db');
      if (c) {
        conns.push(c);
        console.log('[user] userprofiles…');
        await backfillEmails(c, 'userprofiles');
        await backfillDateOfBirth(c, 'userprofiles');
      }
    }
    if (runTask) {
      const c = await connect(taskUri, 'task_db');
      if (c) {
        conns.push(c);
        console.log('[task] tasks…');
        await backfillTasks(c);
      }
    }
    console.log('Backfill hoàn tất.');
  } finally {
    await Promise.all(conns.map((c) => c.close().catch(() => {})));
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
