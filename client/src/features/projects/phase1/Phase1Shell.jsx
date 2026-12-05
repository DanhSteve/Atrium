import { useCallback, useEffect, useMemo, useState } from 'react';
import { Navigate, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Loader2 } from 'lucide-react';
import { VH_MOTION_SPINNER } from '../../../motion/classes';
import { SpaceProvider, SPACE_KIND } from '../../../context/SpaceContext';
import { useShellLayout } from '../../../context/ShellLayoutContext';
import { fetchProjectHubProject, STALE_PROJECT_HUB_MS } from '../hub/useProjectHubQueries';
import { queryKeys } from '../../../lib/queryKeys';
import {
  coerceDeliveryPhase,
  isAnalysisViewModule,
  isModuleAllowedForPhase,
  isPlanningViewModule,
  PHASE_MODULE_LABEL_KEYS,
} from '../../../utils/projectPhaseNav';
import {
  ARTIFACT_KIND_BY_MODULE,
  PLANNING_KIND_BY_MODULE,
  PLANNING_SUB_TO_MODULE,
  buildPhase1ModulePath,
  isPhase1DeliveryPhase,
  isPlanningUnlocked,
  resolvePlanningResourcesStep,
} from './nav/phase1NavConfig';
import {
  buildProjectsModulePath,
  buildProjectsPickerPath,
  resolveProjectOrganizationId,
  writeStoredLastOrganizationId,
} from '../../../utils/suitePathUtils';
import { useAppStrings } from '../../../locales/appStrings';
import Phase1OverviewPage from './overview/Phase1OverviewPage';
import CustomerRequirementsPage from './ra/CustomerRequirementsPage';
import ArtifactListPage from './ra/ArtifactListPage';
import TraceabilityPage from './ra/TraceabilityPage';
import SrsPage from './ra/SrsPage';
import ApprovalHubPage from './ra/ApprovalHubPage';
import PlanningArtifactListPage from './planning/PlanningArtifactListPage';
import PlanningApprovalPage from './planning/PlanningApprovalPage';
import PlanningOverviewPage from './planning/PlanningOverviewPage';
import PlanningTcFromUcPanel from './planning/PlanningTcFromUcPanel';
import PlanningResourcesShell from './planning/PlanningResourcesShell';
import SpaceCalendarModule from '../../spaceModules/SpaceCalendarModule';
import SpaceDocumentsModule from '../../spaceModules/SpaceDocumentsModule';
import SpaceProjectChatModule from '../../spaceModules/SpaceProjectChatModule';
import ProjectHubPage from '../../../pages/Projects/ProjectHubPage';
import ProjectDeliveryPhaseOpsPage from '../hub/ProjectDeliveryPhaseOpsPage';
import AiHitlWorkspacePage from './aiHitl/AiHitlWorkspacePage';
import {
  isAiHitlIncomplete,
  resolveAiProjectEntryPath,
  resolvePostHitlProjectPath,
} from './aiHitl/aiHitlNavState';
import {
  aiHitlNavLinkedPackQueryKey,
  loadLinkedPackForAiNav,
} from './aiHitl/loadLinkedPackForAiNav';
import {
  canAccessProjectModule,
  isAiHitlCollabOpsModule,
  normalizeProjectCapabilities,
  shouldDenyProjectEntry,
} from '../hub/projectEntryGuard';
import ProjectRoleDeniedRedirect from '../ProjectRoleDeniedRedirect';
import { AdminLoadErrorState } from '../../../components/adminUsers/adminPanelStates';
import { resolveApiErrorMessage } from '../../../utils/resolveApiErrorMessage';

/**
 * Nested Phase 1 body for RA + Planning modules (and collab).
 * Mounted from ProjectModuleRoute / planning/* routes.
 */
export default function Phase1Shell({
  module: moduleProp,
  planningSub: planningSubProp,
} = {}) {
  const { projectId: projectIdParam, module: moduleParam, planningModule, '*': planningSplat } =
    useParams();
  const [searchParams] = useSearchParams();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const { t } = useAppStrings();
  const { showHeaderLoading } = useShellLayout();
  const [leavingAfterPromote, setLeavingAfterPromote] = useState(false);
  const projectId = String(projectIdParam || '').trim();

  const planningSub = planningSubProp || planningModule || '';
  let module =
    moduleProp ||
    (planningSub
      ? PLANNING_SUB_TO_MODULE[String(planningSub).toLowerCase()] || `planning-${planningSub}`
      : String(moduleParam || 'overview').toLowerCase());

  const resourcesStep =
    module === 'planning-resources'
      ? resolvePlanningResourcesStep(planningSplat)
      : null;

  const {
    data: projectRow,
    isPending: projectPending,
    isError: projectError,
    error: projectLoadError,
    refetch: refetchProject,
  } = useQuery({
    queryKey: queryKeys.projectHub.project(projectId),
    queryFn: () => fetchProjectHubProject(projectId),
    enabled: Boolean(projectId),
    // Planning deep-links must not use a stale deliveryPhase after Start Planning / phase PATCH.
    staleTime: String(module).startsWith('planning') ? 0 : STALE_PROJECT_HUB_MS,
    refetchOnMount: String(module).startsWith('planning') ? 'always' : false,
  });
  const deliveryPhase = projectRow
    ? coerceDeliveryPhase(projectRow.deliveryPhase)
    : null;
  const planningUnlocked = isPlanningUnlocked(deliveryPhase);
  const raReadOnly = deliveryPhase === 'delivery_planning';
  const caps = normalizeProjectCapabilities(projectRow?.capabilities);
  const canViewAnalysis = Boolean(caps.canViewAnalysis);
  const canViewPlanning = Boolean(caps.canViewPlanning);
  const orgId = resolveProjectOrganizationId({
    search: searchParams,
    projectRow,
  });
  const boardId = String(searchParams.get('boardId') || projectRow?.defaultBoardId || '').trim();

  const needsAiHitlGuard =
    Boolean(projectRow && orgId) &&
    (deliveryPhase === 'requirement_analysis' || !projectRow?.deliveryPhase);

  const { data: linkedPack, isPending: packPending } = useQuery({
    queryKey: aiHitlNavLinkedPackQueryKey(orgId, projectId),
    queryFn: () => loadLinkedPackForAiNav(orgId, projectId),
    enabled: needsAiHitlGuard,
    staleTime: 30_000,
  });

  const postPromotePath = useMemo(
    () =>
      resolvePostHitlProjectPath({
        projectId,
        project: { deliveryPhase: 'development' },
        boardId,
      }),
    [projectId, boardId]
  );

  const onHitlPromoted = useCallback(
    (payload) => {
      setLeavingAfterPromote(true);
      showHeaderLoading(t('nav.projectsModuleSwitching'));
      const projectFromPayload =
        payload?.project && typeof payload.project === 'object' ? payload.project : null;
      const nextPhase =
        String(projectFromPayload?.deliveryPhase || 'development').trim() || 'development';
      const nextStatus =
        String(projectFromPayload?.status || 'in_development').trim() || 'in_development';
      // Optimistic: stale RA cache would make isAiHitlIncomplete bounce back to /ai-hitl.
      queryClient.setQueryData(queryKeys.projectHub.project(projectId), (prev) => {
        if (!prev || typeof prev !== 'object') {
          return {
            _id: projectId,
            ...(projectFromPayload || {}),
            deliveryPhase: nextPhase,
            status: nextStatus,
          };
        }
        return {
          ...prev,
          ...(projectFromPayload || {}),
          deliveryPhase: nextPhase,
          status: nextStatus,
        };
      });
      queryClient.setQueryData(aiHitlNavLinkedPackQueryKey(orgId, projectId), (prev) => {
        if (!prev || typeof prev !== 'object') {
          return { status: 'project_linked', projectId };
        }
        return { ...prev, status: 'project_linked', projectId };
      });
      const promotedBoardId = String(
        projectFromPayload?.defaultBoardId || boardId || ''
      ).trim();
      const promotedPath = resolvePostHitlProjectPath({
        projectId,
        project: { ...projectFromPayload, deliveryPhase: nextPhase },
        boardId: promotedBoardId,
      });
      navigate(promotedPath, { replace: true });
      // The destination reads the optimistic cache before the queries refetch.
      // Board/sprint/planning must drop the pre-seed empty cache or Kế hoạch stays at 0 cards.
      window.setTimeout(() => {
        void queryClient.invalidateQueries({ queryKey: queryKeys.projectHub.project(projectId) });
        void queryClient.invalidateQueries({
          queryKey: aiHitlNavLinkedPackQueryKey(orgId, projectId),
        });
        void queryClient.invalidateQueries({ queryKey: queryKeys.projectHub.sprints(projectId) });
        void queryClient.invalidateQueries({
          queryKey: queryKeys.projectHub.planningItems(projectId),
        });
        if (promotedBoardId) {
          void queryClient.invalidateQueries({
            queryKey: queryKeys.projectHub.boardDetail(promotedBoardId, 'full'),
          });
          void queryClient.invalidateQueries({
            queryKey: queryKeys.projectHub.boardDetail(promotedBoardId, 'lists'),
          });
        }
      }, 0);
    },
    [boardId, navigate, orgId, projectId, queryClient, showHeaderLoading, t]
  );

  useEffect(() => {
    if (orgId) writeStoredLastOrganizationId(orgId);
  }, [orgId]);

  useEffect(() => {
    if (leavingAfterPromote && module !== 'ai-hitl') {
      setLeavingAfterPromote(false);
    }
  }, [leavingAfterPromote, module]);

  if (!projectId) {
    return <Navigate to={buildProjectsPickerPath(orgId)} replace />;
  }

  // Avoid redirecting planning → hub while project row is still refetching / leaving after HITL.
  if (leavingAfterPromote || (projectPending && !projectRow)) {
    return (
      <div className="flex min-h-[8rem] items-center justify-center gap-2 p-4 text-sm text-muted-foreground">
        <Loader2 className={`h-4 w-4 ${VH_MOTION_SPINNER}`} aria-hidden />
        <span>{t('common.loading')}</span>
      </div>
    );
  }

  if (projectError && !projectRow) {
    if (
      shouldDenyProjectEntry({
        isError: true,
        error: projectLoadError,
      })
    ) {
      return <ProjectRoleDeniedRedirect projectId={projectId} orgId={orgId} />;
    }
    return (
      <div className="flex min-h-[8rem] items-center justify-center p-4">
        <AdminLoadErrorState
          message={resolveApiErrorMessage(projectLoadError, {
            t,
            fallback: t('workspace.projectsLoadFail'),
          })}
          onRetry={() => void refetchProject()}
        />
      </div>
    );
  }

  if (
    shouldDenyProjectEntry({
      projectRow,
      isError: projectError,
      error: projectLoadError,
    })
  ) {
    return <ProjectRoleDeniedRedirect projectId={projectId} orgId={orgId} />;
  }

  if (needsAiHitlGuard && packPending && linkedPack === undefined) {
    return (
      <div className="flex min-h-[8rem] items-center justify-center gap-2 p-4 text-sm text-muted-foreground">
        <Loader2 className={`h-4 w-4 ${VH_MOTION_SPINNER}`} aria-hidden />
        <span>{t('common.loading')}</span>
      </div>
    );
  }

  const aiHitlIncomplete =
    Boolean(projectRow) &&
    isAiHitlIncomplete({ project: projectRow, pack: linkedPack || null });

  if (aiHitlIncomplete && !isAiHitlCollabOpsModule(module)) {
    const hitlPath = resolveAiProjectEntryPath({
      projectId,
      project: projectRow,
      pack: linkedPack || null,
      boardId,
      organizationId: orgId,
    });
    return <Navigate to={hitlPath} replace />;
  }

  // Promoted / linked: leave HITL host (F5 on /ai-hitl/review must not keep Gate2 UI).
  if (module === 'ai-hitl' && projectRow && !aiHitlIncomplete && !leavingAfterPromote) {
    return <Navigate to={postPromotePath} replace />;
  }

  if (projectRow && !canAccessProjectModule(module, caps)) {
    return <Navigate to={buildPhase1ModulePath(projectId, 'overview', { organizationId: orgId })} replace />;
  }

  // Phase 0 AI HITL may still be RA (or empty phase before heal) — allow in-shell host.
  if (projectRow && module !== 'ai-hitl' && !isPhase1DeliveryPhase(deliveryPhase)) {
    return <Navigate to={buildProjectsModulePath(projectId, 'overview')} replace />;
  }

  if (String(module).startsWith('planning') && !planningUnlocked) {
    return <Navigate to={buildPhase1ModulePath(projectId, 'overview')} replace />;
  }

  if (
    projectRow &&
    module !== 'ai-hitl' &&
    !isModuleAllowedForPhase(module, deliveryPhase)
  ) {
    return <Navigate to={buildPhase1ModulePath(projectId, 'overview')} replace />;
  }

  // Deep-link / bookmark: không mount analysis/planning UI khi thiếu view perm (tránh 403).
  if (
    projectRow &&
    isAnalysisViewModule(module) &&
    !canViewAnalysis
  ) {
    return <Navigate to={buildPhase1ModulePath(projectId, 'overview')} replace />;
  }
  if (projectRow && isPlanningViewModule(module) && !canViewPlanning) {
    return <Navigate to={buildPhase1ModulePath(projectId, 'overview')} replace />;
  }

  let body = null;
  if (module === 'ai-hitl') {
    body = (
      <AiHitlWorkspacePage
        projectId={projectId}
        organizationId={orgId}
        onPromoted={onHitlPromoted}
      />
    );
  } else if (module === 'planning-overview') {
    body = (
      <PlanningOverviewPage projectId={projectId} organizationId={orgId} />
    );
  } else if (module === 'overview') {
    body = (
      <Phase1OverviewPage
        projectId={projectId}
        organizationId={orgId}
        deliveryPhase={deliveryPhase}
      />
    );
  } else if (module === 'customer-documents') {
    body = (
      <CustomerRequirementsPage
        projectId={projectId}
        organizationId={orgId}
        readOnly={raReadOnly}
      />
    );
  } else if (ARTIFACT_KIND_BY_MODULE[module]) {
    const kind = ARTIFACT_KIND_BY_MODULE[module];
    const labelKey = PHASE_MODULE_LABEL_KEYS[module];
    body = (
      <ArtifactListPage
        projectId={projectId}
        kind={kind}
        title={labelKey ? t(labelKey) : kind}
        readOnly={raReadOnly}
        layout={kind === 'FR' ? 'tree' : 'table'}
      />
    );
  } else if (module === 'traceability') {
    body = <TraceabilityPage projectId={projectId} readOnly={raReadOnly} />;
  } else if (module === 'srs-baselines') {
    body = <SrsPage projectId={projectId} readOnly={raReadOnly} />;
  } else if (module === 'analysis-reviews') {
    body = <ApprovalHubPage projectId={projectId} readOnly={raReadOnly} />;
  } else if (module === 'planning-resources') {
    body = (
      <PlanningResourcesShell
        projectId={projectId}
        organizationId={orgId}
        step={resourcesStep}
      />
    );
  } else if (PLANNING_KIND_BY_MODULE[module]) {
    const kind = PLANNING_KIND_BY_MODULE[module];
    const labelKey = PHASE_MODULE_LABEL_KEYS[module];
    body = (
      <PlanningArtifactListPage
        projectId={projectId}
        kind={kind}
        title={labelKey ? t(labelKey) : kind}
      />
    );
  } else if (module === 'planning-test-cases') {
    body = <PlanningTcFromUcPanel projectId={projectId} />;
  } else if (module === 'planning-approval') {
    body = <PlanningApprovalPage projectId={projectId} />;
  } else if (module === 'chat') {
    body = <SpaceProjectChatModule />;
  } else if (module === 'calendar') {
    body = <SpaceCalendarModule />;
  } else if (module === 'documents') {
    body = <SpaceDocumentsModule />;
  } else if (module === 'delivery-phase') {
    body = <ProjectDeliveryPhaseOpsPage />;
  } else if (module === 'members' || module === 'settings') {
    body = (
      <ProjectHubPage
        controlledModule={module}
        hideTabBar
        onModuleChange={(tabId) => {
          navigate(buildPhase1ModulePath(projectId, tabId || 'overview', { boardId }));
        }}
        onSwitchProject={() => navigate(buildProjectsPickerPath(orgId))}
      />
    );
  } else {
    body = (
      <Navigate
        to={buildPhase1ModulePath(projectId, 'overview', { organizationId: orgId })}
        replace
      />
    );
  }

  return (
    <SpaceProvider kind={SPACE_KIND.PROJECT} organizationId={orgId} projectId={projectId}>
      <div
        className={`flex min-h-0 min-w-0 flex-1 flex-col overflow-x-hidden bg-surface ${
          module === 'ai-hitl' ? 'overflow-hidden' : 'overflow-y-auto'
        }`}
      >
        {raReadOnly && module !== 'overview' && !String(module).startsWith('planning') ? (
          <div className="shrink-0 border-b border-amber-500/25 bg-amber-500/10 px-3 py-2 text-[11px] text-muted-foreground sm:px-4">
            {t('workspace.phase1RaReadOnlyBanner')}
          </div>
        ) : null}
        {body}
      </div>
    </SpaceProvider>
  );
}
