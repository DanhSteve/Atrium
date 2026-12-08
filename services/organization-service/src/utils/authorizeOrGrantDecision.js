/**
 * Quyết định authorizeOrGrant — tách khỏi mongoose để unit test.
 * Membership owner/admin/hr không phải quyền. Grant V2, hoặc cờ system admin
 * do route đặt sẵn. Middleware tự đối chiếu system admin trên mã .view
 * và các mã ghi Nhà cung cấp được phép (tạo nhóm).
 */
/** Mã ghi Nhà cung cấp (systemRole=admin) được tự đối chiếu, không cần gói quyền org. */
const VENDOR_IMPLICIT_WRITE_GRANTS = new Set(['organization.team.create']);

/** Bên bán tự qua mã xem và mã ghi trong allowlist. Mã sửa khác phải có grant, trừ khi route đã đặt cờ. */
function isVendorImplicitGrant(masterKey) {
  const key = String(masterKey || '').trim().toLowerCase();
  if (!key) return false;
  if (key.endsWith('.view')) return true;
  return VENDOR_IMPLICIT_WRITE_GRANTS.has(key);
}

function resolveAuthorizeOrGrant({
  membership,
  grantAllowed,
  orgAccessOk = false,
  storedAdminVerified = false,
}) {
  if (storedAdminVerified) {
    return { allow: true, via: 'stored-admin' };
  }
  if (grantAllowed && (membership || orgAccessOk)) {
    return { allow: true, via: 'grant' };
  }
  return { allow: false, via: null };
}

module.exports = { resolveAuthorizeOrGrant, isVendorImplicitGrant };
