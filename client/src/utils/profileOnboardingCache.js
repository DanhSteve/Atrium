const STORAGE_PREFIX = 'vh.profileOnboardingDone:';

function storageKey(userId) {
  const id = String(userId || '').trim();
  return id ? `${STORAGE_PREFIX}${id}` : '';
}

export function resolveAuthUserId(user) {
  return String(user?.id || user?.userId || user?._id || '').trim();
}

function resolveProfileName(user) {
  if (!user) return '';
  const fromParts = [user.lastName, user.firstName].filter(Boolean).join(' ').trim();
  if (fromParts) return fromParts;
  return String(user.displayName || user.fullName || user.name || '').trim();
}

/** Hồ sơ còn thiếu tên, điện thoại hoặc chức danh, và chưa từng đánh dấu hoàn tất. */
export function profileIncomplete(user) {
  if (!user) return false;
  if (user?.preferences?.profileCompletedAt) return false;
  const hasName = Boolean(resolveProfileName(user));
  const hasPhone = Boolean(String(user.phone || '').trim());
  const hasJob = Boolean(String(user.jobTitle || user?.preferences?.jobTitle || '').trim());
  return !hasName || !hasPhone || !hasJob;
}

export function hasCompletedProfileOnboarding(userId) {
  const key = storageKey(userId);
  if (!key || typeof localStorage === 'undefined') return false;
  try {
    return localStorage.getItem(key) === '1';
  } catch {
    return false;
  }
}

export function markProfileOnboardingComplete(userId) {
  const key = storageKey(userId);
  if (!key || typeof localStorage === 'undefined') return;
  try {
    localStorage.setItem(key, '1');
  } catch {
    /* private mode / quota */
  }
}

export function clearProfileOnboardingComplete(userId) {
  const key = storageKey(userId);
  if (!key || typeof localStorage === 'undefined') return;
  try {
    localStorage.removeItem(key);
  } catch {
    /* ignore */
  }
}

/**
 * Chỉ gọi với user đã gộp từ GET /users/me.
 * Payload login thiếu tên/điện thoại/chức danh — ghi từ payload đó sẽ xóa cờ của tài khoản đã hoàn thiện.
 */
export function rememberProfileOnboardingFromHydratedUser(user) {
  const id = resolveAuthUserId(user);
  if (!id) return;
  if (profileIncomplete(user)) clearProfileOnboardingComplete(id);
  else markProfileOnboardingComplete(id);
}

/**
 * Modal bổ sung hồ sơ.
 * Tài khoản đã hoàn thiện (cờ local) bỏ qua kiểm tra hồ sơ.
 * Chưa có cờ thì chờ hồ sơ hydrate — payload login không đủ field nên không được mở modal.
 */
export function shouldOpenFirstLoginOnboarding({
  inAppShell,
  isAuthenticated,
  user,
  dismissed,
  profileSessionReady,
  isSystemAdmin,
}) {
  if (!inAppShell || !isAuthenticated || !user || dismissed || isSystemAdmin) return false;
  const mustChangePassword = Boolean(user.mustChangePassword);
  const profileAlreadyDone = hasCompletedProfileOnboarding(resolveAuthUserId(user));
  const needsProfile = !profileAlreadyDone && profileIncomplete(user);
  return mustChangePassword || (Boolean(profileSessionReady) && needsProfile);
}
