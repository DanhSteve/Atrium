import DashboardAIHero from './DashboardAIHero';
import DashboardBoardHealth from './DashboardBoardHealth';
import DashboardBottomRow from './DashboardBottomRow';
import DashboardOverdueList from './DashboardOverdueList';
import DashboardPendingBanner from './DashboardPendingBanner';
import DashboardQuickNav from './DashboardQuickNav';
import DashboardRoleBanner from './DashboardRoleBanner';
import CommunicateOverviewCharts from './CommunicateOverviewCharts';
import {
  FIGMA_DASH_INNER,
  FIGMA_DASH_LEVEL_1,
  FIGMA_DASH_LEVEL_3,
  FIGMA_DASH_PAGE,
  FIGMA_DASH_TWO_COL,
} from './figmaDashboardClasses';
import { useAppStrings } from '../../locales/appStrings';
import { AdminLoadErrorState } from '../adminUsers/adminPanelStates';
import { buildCompanyWorkspacePath, buildProjectsPickerPath } from '../../utils/suitePathUtils';

/**
 * Tổng quan suite Giao tiếp: cùng dữ liệu dashboard, đọc bằng biểu đồ.
 * Suite Cộng tác tiếp tục dùng DashboardFigmaView.
 */
export default function CommunicateOverviewView({
  isGuest,
  isPersonal,
  greetingShort,
  displayName,
  aiInsights,
  priorityDm,
  priorityMeetings,
  pendingApprovals = 0,
  heroStats,
  metricCards,
  performanceStats,
  performanceMiniStats,
  quickNavItems,
  quickNavCols,
  hideRoleBanner = false,
  loadError = '',
  onRetry,
  retryBusy = false,
  roleTitle = '',
  roleHint = '',
  showWorkAnalytics = false,
  boardHealth = [],
  overdueItems = [],
  onBoardClick,
  onOverdueClick,
  insightPreview = false,
  onNavigate,
  pendingBannerLabel,
  onPendingClick,
  recentMessages,
  upcomingMeetings,
  meetingsEmptyLabel,
  workspaces,
  hideWorkspacesPanel = false,
  onCreateRoom,
  onCreateWorkspace,
  onWorkspaceClick,
  productivity30d = [],
  productivityTrends,
  metricsLoading = false,
}) {
  const { t } = useAppStrings();

  return (
    <div className={FIGMA_DASH_PAGE}>
      <div className={FIGMA_DASH_INNER}>
        {loadError ? (
          <AdminLoadErrorState
            message={loadError}
            onRetry={onRetry}
            disabled={retryBusy}
            className="motion-safe:animate-fade-in-fast"
          />
        ) : null}
        <section className={FIGMA_DASH_LEVEL_1} aria-label={t('dashboard.ariaOverview')}>
          {!hideRoleBanner && (isGuest || isPersonal || roleHint) && (
            <DashboardRoleBanner isGuest={isGuest} title={roleTitle} hint={roleHint} />
          )}
          <DashboardAIHero
            greeting={greetingShort}
            userName={displayName}
            insights={aiInsights}
            priorityDm={priorityDm}
            priorityMeetings={priorityMeetings}
            pendingApprovals={pendingApprovals}
            heroStats={heroStats}
            insightPreview={insightPreview}
          />
        </section>

        <section aria-label={t('dashboard.ariaKpi')}>
          <CommunicateOverviewCharts
            metricCards={metricCards}
            productivity30d={productivity30d}
            productivityTrends={productivityTrends}
            performanceStats={performanceStats}
            performanceMiniStats={performanceMiniStats}
            showWorkAnalytics={showWorkAnalytics}
            metricsLoading={metricsLoading}
          />
        </section>

        <section className={FIGMA_DASH_LEVEL_3} aria-label={t('dashboard.ariaAnalytics')}>
          {showWorkAnalytics && (overdueItems?.length > 0 || boardHealth?.length > 0) && (
            <div
              className={
                overdueItems?.length > 0 && boardHealth?.length > 0 ? FIGMA_DASH_TWO_COL : undefined
              }
            >
              <DashboardOverdueList items={overdueItems} onItemClick={onOverdueClick} />
              {boardHealth?.length > 0 ? (
                <DashboardBoardHealth
                  boards={boardHealth}
                  onBoardClick={onBoardClick}
                  onViewAll={() => onNavigate(buildProjectsPickerPath(''))}
                />
              ) : null}
            </div>
          )}

          <DashboardQuickNav items={quickNavItems} columnCount={quickNavCols} onNavigate={onNavigate} />

          <DashboardPendingBanner label={pendingBannerLabel} onClick={onPendingClick} />

          <DashboardBottomRow
            messages={recentMessages}
            meetings={upcomingMeetings}
            meetingsEmptyLabel={meetingsEmptyLabel}
            workspaces={workspaces}
            hideWorkspacesPanel={hideWorkspacesPanel}
            onMessagesViewAll={() => onNavigate('/communicate/chat/friends')}
            onMessageClick={() => onNavigate('/communicate/chat/friends')}
            onCalendarClick={() => onNavigate('/me/calendar')}
            onMeetingClick={() => onNavigate('/communicate/voice')}
            onCreateRoom={onCreateRoom}
            onWorkspacesViewAll={() => onNavigate(buildCompanyWorkspacePath())}
            onWorkspaceClick={onWorkspaceClick}
            onCreateWorkspace={onCreateWorkspace}
          />
        </section>
      </div>
    </div>
  );
}
