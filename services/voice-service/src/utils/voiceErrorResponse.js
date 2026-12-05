const SOCKET_GENERIC_MESSAGE = 'Không thể xử lý thao tác thoại lúc này';

/** Lỗi nội bộ (roomManager / namespace) không có statusCode nhưng an toàn để báo người dùng. */
const SOCKET_KNOWN_ERRORS = [
  { pattern: /^roomId is required$/, message: 'Thiếu mã phòng' },
  { pattern: /^No active meeting$/, message: 'Chưa có cuộc họp đang diễn ra' },
  { pattern: /^Room not found$/, message: 'Phòng không tồn tại hoặc đã đóng' },
  { pattern: /^Peer not found/, message: 'Bạn chưa ở trong phòng' },
  {
    pattern: /^(Transport|Producer|Consumer) not found$/,
    message: 'Kết nối thoại đã hết hạn, vui lòng vào lại phòng',
  },
];

function socketErrorMessage(err, fallback = SOCKET_GENERIC_MESSAGE) {
  const raw = String(err?.message || '').trim();
  const status = Number(err?.statusCode);
  if (raw && status >= 400 && status < 500) return raw;
  if (!raw || status >= 500) return fallback;
  const known = SOCKET_KNOWN_ERRORS.find((entry) => entry.pattern.test(raw));
  return known ? known.message : fallback;
}

module.exports = {
  socketErrorMessage,
  SOCKET_GENERIC_MESSAGE,
};
