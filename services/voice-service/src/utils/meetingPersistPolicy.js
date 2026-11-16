const MIN_PERSIST_SEC = Math.max(
  parseInt(process.env.VOICE_MEETING_MIN_PERSIST_SEC || '60', 10) || 60,
  1
);

function shouldPersistMeeting({ durationSec = 0 } = {}) {
  return Number(durationSec) >= MIN_PERSIST_SEC;
}

module.exports = {
  MIN_PERSIST_SEC,
  shouldPersistMeeting,
};
