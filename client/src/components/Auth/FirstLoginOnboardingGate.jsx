import { useState } from 'react';
import { useLocation } from 'react-router-dom';
import { useAuth } from '../../context/AuthContext';
import { getJwtSystemRole } from '../../utils/tokenStorage';
import {
  markProfileOnboardingComplete,
  resolveAuthUserId,
  shouldOpenFirstLoginOnboarding,
} from '../../utils/profileOnboardingCache';
import FirstLoginProfileModal from './FirstLoginProfileModal';

/** Tài khoản hệ thống duy nhất (systemRole=admin) — không bắt buộc hồ sơ / đổi MK. */
function isSystemAdminAccount(user) {
  if (String(user?.systemRole || '').trim().toLowerCase() === 'admin') return true;
  if (getJwtSystemRole() === 'admin') return true;
  return false;
}

/**
 * Gate sau login: bắt buộc đổi MK / hoàn thiện hồ sơ trước khi dùng app.
 * Tài khoản đã hoàn thiện hồ sơ bỏ qua kiểm tra. Chưa biết thì chờ GET /users/me,
 * không xét trên payload login (thiếu tên/điện thoại/chức danh).
 */
export default function FirstLoginOnboardingGate() {
  const { pathname } = useLocation();
  const { user, isAuthenticated, profileSessionReady } = useAuth();
  const [dismissed, setDismissed] = useState(false);

  const inAppShell = pathname.startsWith('/communicate/overview');
  const isSystemAdmin = isSystemAdminAccount(user);
  const mustChangePassword = Boolean(user?.mustChangePassword) && !isSystemAdmin;
  const open = shouldOpenFirstLoginOnboarding({
    inAppShell,
    isAuthenticated,
    user,
    dismissed,
    profileSessionReady,
    isSystemAdmin,
  });

  if (!open) return null;

  return (
    <FirstLoginProfileModal
      open={open}
      mustChangePassword={mustChangePassword}
      onCompleted={() => {
        markProfileOnboardingComplete(resolveAuthUserId(user));
        setDismissed(true);
      }}
    />
  );
}
