/**
 * Task–user–week commitment projection (execution SoT for remaining/actual/released).
 * Does not write ProjectMember.allocations (staffing % stays separate).
 */
const mongoose = require('../db');

const taskWeekCommitmentSchema = new mongoose.Schema(
  {
    organizationId: {
      type: mongoose.Schema.Types.ObjectId,
      required: true,
      index: true,
    },
    projectId: {
      type: mongoose.Schema.Types.ObjectId,
      required: true,
      index: true,
      ref: 'Project',
    },
    taskId: {
      type: mongoose.Schema.Types.ObjectId,
      required: true,
      index: true,
      ref: 'Task',
    },
    userId: {
      type: mongoose.Schema.Types.ObjectId,
      required: true,
      index: true,
    },
    /** Monday YYYY-MM-DD (week key) */
    weekStart: {
      type: String,
      required: true,
      trim: true,
      maxlength: 10,
      index: true,
    },
    plannedHours: { type: Number, required: true, min: 0, default: 0 },
    actualHours: { type: Number, required: true, min: 0, default: 0 },
    remainingHours: { type: Number, required: true, min: 0, default: 0 },
    releasedHours: { type: Number, required: true, min: 0, default: 0 },
    overrunHours: { type: Number, required: true, min: 0, default: 0 },
  },
  { timestamps: true }
);

taskWeekCommitmentSchema.index(
  { taskId: 1, userId: 1, projectId: 1, weekStart: 1 },
  { unique: true }
);
taskWeekCommitmentSchema.index({ userId: 1, weekStart: 1 });
taskWeekCommitmentSchema.index({ organizationId: 1, userId: 1, weekStart: 1 });

module.exports = mongoose.model('TaskWeekCommitment', taskWeekCommitmentSchema);
