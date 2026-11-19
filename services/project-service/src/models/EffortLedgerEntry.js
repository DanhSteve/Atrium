/**
 * Append-only effort ledger — unique idempotencyKey prevents double release.
 * Client must never write this collection.
 */
const mongoose = require('../db');

const effortLedgerEntrySchema = new mongoose.Schema(
  {
    organizationId: {
      type: mongoose.Schema.Types.ObjectId,
      required: true,
      index: true,
    },
    projectId: {
      type: mongoose.Schema.Types.ObjectId,
      default: null,
      index: true,
      ref: 'Project',
    },
    taskId: {
      type: mongoose.Schema.Types.ObjectId,
      default: null,
      index: true,
      ref: 'Task',
    },
    /** Unique — duplicate insert = noop path */
    idempotencyKey: {
      type: String,
      required: true,
      maxlength: 200,
    },
    reason: {
      type: String,
      required: true,
      trim: true,
      maxlength: 64,
      index: true,
    },
    actualSource: {
      type: String,
      trim: true,
      maxlength: 32,
      default: null,
    },
    before: { type: mongoose.Schema.Types.Mixed, default: [] },
    after: { type: mongoose.Schema.Types.Mixed, default: [] },
    touched: { type: mongoose.Schema.Types.Mixed, default: [] },
    meta: { type: mongoose.Schema.Types.Mixed, default: {} },
  },
  { timestamps: { createdAt: true, updatedAt: false } }
);

effortLedgerEntrySchema.index({ idempotencyKey: 1 }, { unique: true });
effortLedgerEntrySchema.index({ taskId: 1, createdAt: -1 });

module.exports = mongoose.model('EffortLedgerEntry', effortLedgerEntrySchema);
