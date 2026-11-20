import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { useQueryClient } from '@tanstack/react-query';
import { motion, useReducedMotion } from 'motion/react';
import toast from 'react-hot-toast';
import {
  CheckCircle2,
  Circle,
  ClipboardCheck,
  ExternalLink,
  FileText,
  Loader2,
  PackageCheck,
  PartyPopper,
  Rocket,
  ShieldCheck,
} from 'lucide-react';
import { VH_MOTION_BTN, VH_MOTION_CARD, VH_MOTION_SPINNER } from '../../../../motion/classes';
import MotionButton from '../../../../motion/primitives/MotionButton';
import MotionFadeIn from '../../../../motion/primitives/MotionFadeIn';
import MotionStagger from '../../../../motion/primitives/MotionStagger';
import { motionTransitionBase, motionTransitionSlow } from '../../../../motion/transitions';
import { useAppStrings } from '../../../../locales/appStrings';
import {
  RELEASE_HANDOVER_CHECKLIST_IDS,
  deliveryPhaseLabelKey,
} from '../../../../utils/projectPhaseNav';
import { buildProjectsModulePath } from '../../../../utils/suitePathUtils';
import { AdminLoadErrorState } from '../../../../components/adminUsers/adminPanelStates';
import { queryKeys } from '../../../../lib/queryKeys';
import { isProjectCompletedStatus } from '../hubCaps';
import ProjectHubCompleteProjectModal from '../ProjectHubCompleteProjectModal';
import usePhase4Handover from './usePhase4Handover';

const SECTION =
  'rounded-2xl border border-border/80 bg-surface shadow-[0_1px_0_rgba(15,23,42,0.04)]';
const SECTION_PAD = 'p-4 sm:p-5';
const EYEBROW = 'text-[11px] font-semibold uppercase tracking-[0.06em] text-muted-foreground';
const FOCUS_LINK =
  'transition-colors motion-reduce:transition-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring';
const ITEM_STAGGER = 0.045;
const RING_R = 54;
const RING_C = 2 * Math.PI * RING_R;

function StatusPill({ ok, okLabel, pendingLabel }) {
  return (
    <span
      className={`inline-flex items-center rounded-md px-2 py-1 text-[11px] font-semibold ${
        ok ? 'bg-success/15 text-success' : 'bg-muted text-muted-foreground'
      }`}
    >
      {ok ? okLabel : pendingLabel}
    </span>
  );
}

function ProgressRing({ progressPct, ready }) {
  const reduceMotion = useReducedMotion();
  const offset = RING_C * (1 - Math.min(100, Math.max(0, progressPct)) / 100);
  return (
    <div className="relative flex h-[7.5rem] w-[7.5rem] items-center justify-center" aria-hidden>
      <svg viewBox="0 0 128 128" className="h-full w-full -rotate-90">
        <circle
          cx="64"
          cy="64"
          r={RING_R}
          fill="none"
          stroke="currentColor"
          strokeWidth="8"
          className="text-muted/40"
        />
        <motion.circle
          cx="64"
          cy="64"
          r={RING_R}
          fill="none"
          stroke="currentColor"
          strokeWidth="8"
          strokeLinecap="round"
          className={ready ? 'text-success' : 'text-primary'}
          strokeDasharray={RING_C}
          initial={reduceMotion ? false : { strokeDashoffset: RING_C }}
          animate={{ strokeDashoffset: offset }}
          transition={reduceMotion ? { duration: 0 } : motionTransitionSlow}
        />
      </svg>
      <div className="absolute inset-0 flex flex-col items-center justify-center text-center">
        <motion.span
          key={progressPct}
          className={`text-2xl font-semibold tabular-nums tracking-tight ${
            ready ? 'text-success' : 'text-foreground'
          }`}
          initial={reduceMotion ? false : { opacity: 0, scale: 0.92 }}
          animate={{ opacity: 1, scale: 1 }}
          transition={motionTransitionBase}
        >
          {progressPct}%
        </motion.span>
      </div>
    </div>
  );
}

/**
 * Phase 4 Overview — hero ring + checklist + PO complete CTA; MotionFadeIn / Stagger / Button.
 */
export default function Phase4OverviewPage({ projectId }) {
  const { t } = useAppStrings();
  const queryClient = useQueryClient();
  const reduceMotion = useReducedMotion();
  const [completeOpen, setCompleteOpen] = useState(false);
  const {
    projectRow,
    isLoading,
    isLoadError,
    loadFailMessage,
    retryLoad,
    hubCaps,
    checklist,
    checklistDone,
    checklistTotal,
    releaseLabel,
    readyConfirmed,
    uatPassed,
    evidence,
    canAccept,
  } = usePhase4Handover(projectId);

  const progressPct = checklistTotal
    ? Math.round((checklistDone / checklistTotal) * 100)
    : 0;
  const checklistReady = progressPct >= 100;
  const allGateReady = readyConfirmed && uatPassed;
  const isCompleted = isProjectCompletedStatus(projectRow?.status);
  /** Chỉ PO (handover:accept SoD) + project:complete — hiện khi checklist 100%. */
  const showCompleteCta =
    Boolean(canAccept) &&
    Boolean(hubCaps?.canCompleteProject) &&
    checklistReady &&
    !isCompleted;

  const handoverPath = buildProjectsModulePath(projectId, 'handover');
  const evidencePath = buildProjectsModulePath(projectId, 'deploy-evidence');
  const releaseNotesPath = buildProjectsModulePath(projectId, 'release-notes');

  const kpiItems = useMemo(
    () => [
      {
        key: 'checklist',
        value: `${progressPct}%`,
        label: t('workspace.phaseQaChecklistProgress', {
          done: checklistDone,
          total: checklistTotal,
        }),
        icon: ClipboardCheck,
        tone: checklistReady ? 'success' : progressPct > 0 ? 'primary' : '',
      },
      {
        key: 'ready',
        value: readyConfirmed
          ? t('workspace.phase4ChecklistDoneBadge')
          : t('workspace.phaseDeployStatusPending'),
        label: t('workspace.phase4BadgeReleaseReady'),
        icon: PackageCheck,
        tone: readyConfirmed ? 'success' : '',
      },
      {
        key: 'uat',
        value: uatPassed
          ? t('workspace.phase4ChecklistDoneBadge')
          : t('workspace.phaseDeployStatusPending'),
        label: t('workspace.phaseUatTitle'),
        icon: ShieldCheck,
        tone: uatPassed ? 'success' : '',
      },
    ],
    [t, progressPct, checklistDone, checklistTotal, checklistReady, readyConfirmed, uatPassed]
  );

  const ctaItems = [
    {
      key: 'handover',
      to: handoverPath,
      title: t('workspace.phase4OverviewCtaTitle'),
      hint: t('workspace.phase4OverviewCtaHint'),
      icon: ClipboardCheck,
    },
    {
      key: 'evidence',
      to: evidencePath,
      title: t('workspace.phaseNavDeployEvidence'),
      hint: t('workspace.phase4NoDeployHint'),
      icon: Rocket,
    },
    {
      key: 'notes',
      to: releaseNotesPath,
      title: t('workspace.phaseQaChecklist_release_notes'),
      hint: t('workspace.phase4ReleaseNotesHint'),
      icon: FileText,
    },
  ];

  const statusPills = [
    releaseLabel ? (
      <span
        key="release"
        className="rounded-md border border-primary/30 bg-primary/10 px-2.5 py-1 text-[11px] font-bold tabular-nums text-primary"
      >
        {t('workspace.phaseHandoverReleaseLabel')}: {releaseLabel}
      </span>
    ) : null,
    <StatusPill
      key="ready"
      ok={readyConfirmed}
      okLabel={`${t('workspace.phase4BadgeReleaseReady')}: ${t('workspace.phaseReleaseReadyConfirmed')}`}
      pendingLabel={`${t('workspace.phase4BadgeReleaseReady')}: ${t('workspace.phaseDeployStatusPending')}`}
    />,
    <StatusPill
      key="uat"
      ok={uatPassed}
      okLabel={t('workspace.phaseUatPass')}
      pendingLabel={t('workspace.phase4UatAwaiting', {
        status: t('workspace.phaseDeployStatusPending'),
      })}
    />,
  ].filter(Boolean);

  if (isLoading) {
    return (
      <div
        className="flex min-h-[12rem] items-center justify-center gap-2 p-6 text-sm text-muted-foreground"
        aria-busy="true"
      >
        <Loader2 className={`h-4 w-4 ${VH_MOTION_SPINNER}`} aria-hidden />
        <span>{t('common.loading')}</span>
      </div>
    );
  }

  if (isLoadError) {
    return (
      <div className="p-4 sm:p-5">
        <AdminLoadErrorState message={loadFailMessage} onRetry={retryLoad} />
      </div>
    );
  }

  return (
    <div className="scrollbar-overlay min-h-0 flex-1 overflow-y-auto bg-background px-3 py-4 sm:px-5 sm:py-5">
      <div className="mx-auto flex max-w-6xl flex-col gap-4">
        <MotionFadeIn delay={0}>
          <header
            className={`${SECTION} relative overflow-hidden ${SECTION_PAD}`}
            aria-labelledby="phase4-overview-hero-title"
          >
            <motion.div
              className={`pointer-events-none absolute inset-x-0 top-0 h-1 ${
                checklistReady
                  ? 'bg-gradient-to-r from-success via-success/70 to-transparent'
                  : 'bg-gradient-to-r from-primary via-primary/60 to-transparent'
              }`}
              aria-hidden
              initial={reduceMotion ? false : { scaleX: 0, originX: 0 }}
              animate={{ scaleX: 1 }}
              transition={motionTransitionSlow}
            />
            {!reduceMotion && checklistReady ? (
              <motion.div
                className="pointer-events-none absolute -right-8 -top-10 h-40 w-40 rounded-full bg-success/10 blur-2xl"
                aria-hidden
                initial={{ opacity: 0, scale: 0.6 }}
                animate={{ opacity: 1, scale: 1 }}
                transition={motionTransitionSlow}
              />
            ) : null}
            <div className="flex flex-wrap items-start justify-between gap-4">
              <div className="min-w-0 max-w-2xl flex-1">
                <MotionFadeIn delay={ITEM_STAGGER}>
                  <p className={EYEBROW}>{t(deliveryPhaseLabelKey('release_handover'))}</p>
                  <h1
                    id="phase4-overview-hero-title"
                    className="mt-1 text-xl font-semibold tracking-tight text-foreground sm:text-2xl"
                  >
                    {t('workspace.phase4OverviewTitle')}
                  </h1>
                  <p className="mt-1.5 text-sm leading-relaxed text-muted-foreground">
                    {t('workspace.phase4OverviewHint')}
                  </p>
                </MotionFadeIn>
                <MotionStagger className="mt-3 flex flex-wrap items-center gap-2">
                  {statusPills}
                </MotionStagger>
              </div>
              <MotionFadeIn delay={ITEM_STAGGER * 2}>
                <div
                  className="flex shrink-0 flex-col items-center gap-1"
                  role="status"
                  aria-label={t('workspace.phaseQaChecklistProgress', {
                    done: checklistDone,
                    total: checklistTotal,
                  })}
                >
                  <ProgressRing progressPct={progressPct} ready={checklistReady} />
                  <span className="text-[11px] font-medium text-muted-foreground">
                    {t('workspace.phaseQaChecklistProgress', {
                      done: checklistDone,
                      total: checklistTotal,
                    })}
                  </span>
                </div>
              </MotionFadeIn>
            </div>
          </header>
        </MotionFadeIn>

        {/* PO complete — chỉ hiện khi checklist 100% + canAccept + canComplete */}
        <MotionFadeIn delay={0.05}>
          {isCompleted ? (
            <div
              className={`${SECTION} flex flex-wrap items-center gap-3 border-success/30 bg-success/5 ${SECTION_PAD}`}
              role="status"
            >
              <span className="flex h-10 w-10 items-center justify-center rounded-xl border border-success/30 bg-success/10 text-success">
                <CheckCircle2 className="h-5 w-5" aria-hidden />
              </span>
              <div className="min-w-0 flex-1">
                <p className="text-sm font-semibold text-success">
                  {t('workspace.phase4ConfirmCompleteProjectDone')}
                </p>
                <p className="mt-0.5 text-[11px] text-muted-foreground">
                  {t('workspace.projectHubCompleteProjectBadge')}
                </p>
              </div>
            </div>
          ) : showCompleteCta ? (
            <div
              className={`${SECTION} relative overflow-hidden border-success/35 bg-gradient-to-br from-success/10 via-surface to-surface ${SECTION_PAD}`}
              role="region"
              aria-labelledby="phase4-complete-cta-title"
            >
              {!reduceMotion ? (
                <motion.div
                  className="pointer-events-none absolute -left-6 top-0 h-24 w-24 rounded-full bg-success/15 blur-xl"
                  aria-hidden
                  animate={{ opacity: [0.45, 0.85, 0.45], scale: [1, 1.08, 1] }}
                  transition={{ duration: 3.2, repeat: Infinity, ease: 'easeInOut' }}
                />
              ) : null}
              <div className="relative flex flex-wrap items-center gap-3">
                <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border border-success/35 bg-success/15 text-success">
                  <PartyPopper className="h-5 w-5" aria-hidden />
                </span>
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <h2
                      id="phase4-complete-cta-title"
                      className="text-sm font-semibold text-foreground"
                    >
                      {t('workspace.phase4ConfirmCompleteProject')}
                    </h2>
                    <span className="rounded-md bg-primary/10 px-2 py-0.5 text-[10px] font-bold uppercase tracking-wide text-primary">
                      {t('workspace.phase4ConfirmCompleteProjectPoOnly')}
                    </span>
                  </div>
                  <p className="mt-1 text-[11px] leading-relaxed text-muted-foreground">
                    {t('workspace.phase4ConfirmCompleteProjectReady')}
                  </p>
                </div>
                <MotionButton
                  type="button"
                  onClick={() => setCompleteOpen(true)}
                  className="inline-flex shrink-0 items-center justify-center rounded-xl bg-success px-4 py-2.5 text-sm font-semibold text-primary-foreground shadow-sm"
                >
                  {t('workspace.phase4ConfirmCompleteProject')}
                </MotionButton>
              </div>
            </div>
          ) : canAccept ? (
            <div
              className={`${SECTION} flex flex-wrap items-start gap-3 border-dashed border-border ${SECTION_PAD}`}
              role="status"
            >
              <span className="mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-border/70 bg-muted/40 text-muted-foreground">
                <ClipboardCheck className="h-4 w-4" aria-hidden />
              </span>
              <div className="min-w-0 flex-1">
                <p className="text-xs font-semibold text-foreground">
                  {t('workspace.phase4ConfirmCompleteProject')}
                  <span className="ml-2 rounded-md bg-muted px-1.5 py-0.5 text-[10px] font-bold uppercase tracking-wide text-muted-foreground">
                    {t('workspace.phase4ConfirmCompleteProjectPoOnly')}
                  </span>
                </p>
                <p className="mt-1 text-[11px] leading-relaxed text-muted-foreground">
                  {t('workspace.phase4ConfirmCompleteProjectWaiting')}
                </p>
              </div>
            </div>
          ) : null}
        </MotionFadeIn>

        <MotionFadeIn delay={0.08}>
          <MotionStagger
            className="grid grid-cols-1 gap-px overflow-hidden rounded-2xl border border-border bg-border sm:grid-cols-3"
            role="list"
            aria-label="Phase 4 readiness"
          >
            {kpiItems.map((item) => {
              const Icon = item.icon;
              const toneCls =
                item.tone === 'success'
                  ? 'text-success'
                  : item.tone === 'primary'
                    ? 'text-primary'
                    : 'text-foreground';
              return (
                <div
                  key={item.key}
                  role="listitem"
                  className="flex items-start gap-3 bg-surface px-4 py-4 sm:px-5"
                >
                  <span
                    className={`mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-border/70 bg-primary/5 ${toneCls}`}
                    aria-hidden
                  >
                    <Icon className="h-4 w-4" />
                  </span>
                  <div className="min-w-0">
                    <p className={`text-base font-semibold tabular-nums leading-tight ${toneCls}`}>
                      {item.value}
                    </p>
                    <p className="mt-0.5 text-[11px] text-muted-foreground">{item.label}</p>
                  </div>
                </div>
              );
            })}
          </MotionStagger>
        </MotionFadeIn>

        <div className="grid gap-4 lg:grid-cols-[1.45fr_1fr]">
          <MotionFadeIn delay={0.11}>
            <section
              className={`${SECTION} ${SECTION_PAD}`}
              aria-labelledby="phase4-overview-checklist"
            >
              <div className="flex flex-wrap items-end justify-between gap-2">
                <h2
                  id="phase4-overview-checklist"
                  className="text-sm font-semibold text-foreground"
                >
                  {t('workspace.phaseQaHandoverChecklistTitle')}
                </h2>
                <Link
                  to={handoverPath}
                  className={`inline-flex items-center gap-1 text-[11px] font-semibold text-primary hover:underline ${FOCUS_LINK} ${VH_MOTION_BTN}`}
                >
                  {t('workspace.phase4OverviewCtaTitle')}
                  <ExternalLink className="h-3 w-3" aria-hidden />
                </Link>
              </div>
              <ul className="mt-3 grid gap-2 sm:grid-cols-2">
                {RELEASE_HANDOVER_CHECKLIST_IDS.map((id, index) => {
                  const on = Boolean(checklist[id]);
                  return (
                    <MotionFadeIn
                      key={id}
                      as="li"
                      delay={0.12 + index * ITEM_STAGGER}
                      className={`flex items-center gap-2.5 rounded-xl border px-3 py-2.5 text-xs ${
                        on
                          ? 'border-success/30 bg-success/5'
                          : 'border-border/70 bg-muted/30'
                      }`}
                    >
                      {on ? (
                        <CheckCircle2 className="h-4 w-4 shrink-0 text-success" aria-hidden />
                      ) : (
                        <Circle className="h-4 w-4 shrink-0 text-muted-foreground" aria-hidden />
                      )}
                      <span
                        className={
                          on ? 'font-semibold text-foreground' : 'text-muted-foreground'
                        }
                      >
                        {t(`workspace.phaseQaChecklist_${id}`)}
                      </span>
                    </MotionFadeIn>
                  );
                })}
              </ul>
              {evidence.pipelineUrl ? (
                <MotionFadeIn delay={0.12 + RELEASE_HANDOVER_CHECKLIST_IDS.length * ITEM_STAGGER}>
                  <a
                    href={evidence.pipelineUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className={`mt-3 inline-flex items-center gap-1 text-[11px] font-semibold text-primary hover:underline ${FOCUS_LINK}`}
                  >
                    {t('workspace.phaseDeployEvidenceUrl')}
                    <ExternalLink className="h-3 w-3" aria-hidden />
                  </a>
                </MotionFadeIn>
              ) : null}
            </section>
          </MotionFadeIn>

          <MotionFadeIn delay={0.14}>
            <section
              className={`${SECTION} ${SECTION_PAD}`}
              aria-labelledby="phase4-overview-actions"
            >
              <h2
                id="phase4-overview-actions"
                className="text-sm font-semibold text-foreground"
              >
                {t('workspace.phase4OverviewCtaTitle')}
              </h2>
              <p className="mt-1 text-[11px] leading-relaxed text-muted-foreground">
                {t('workspace.phase4OverviewCtaHint')}
              </p>
              <MotionStagger className="mt-3 flex flex-col gap-2">
                {ctaItems.map((cta) => {
                  const Icon = cta.icon;
                  return (
                    <Link
                      key={cta.key}
                      to={cta.to}
                      className={`flex items-start gap-3 rounded-xl border border-border/70 bg-muted/20 px-3 py-2.5 hover:border-primary/40 hover:bg-primary/5 ${FOCUS_LINK} ${VH_MOTION_CARD}`}
                    >
                      <span
                        className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-border/60 bg-surface text-primary"
                        aria-hidden
                      >
                        <Icon className="h-3.5 w-3.5" />
                      </span>
                      <span className="min-w-0">
                        <span className="block text-xs font-semibold text-foreground">
                          {cta.title}
                        </span>
                        <span className="mt-0.5 block text-[11px] leading-snug text-muted-foreground">
                          {cta.hint}
                        </span>
                      </span>
                    </Link>
                  );
                })}
              </MotionStagger>
              <MotionFadeIn delay={0.2}>
                <p className="mt-3 text-[11px] leading-relaxed text-muted-foreground">
                  {allGateReady
                    ? t('workspace.phase4ConfirmCompleteProjectHint')
                    : t('workspace.phase4NoDeployHint')}
                </p>
              </MotionFadeIn>
            </section>
          </MotionFadeIn>
        </div>
      </div>

      <ProjectHubCompleteProjectModal
        isOpen={completeOpen}
        projectId={projectId}
        projectTitle={String(projectRow?.title || '').trim()}
        canComplete={showCompleteCta}
        onClose={() => setCompleteOpen(false)}
        onCompleted={async (data) => {
          toast.success(t('workspace.projectHubCompleteProjectSuccess'));
          const closed = data?.project || data || {};
          queryClient.setQueryData(queryKeys.projectHub.project(projectId), (prev) => ({
            ...(prev || {}),
            ...closed,
            status: closed.status || 'closed',
          }));
          await queryClient.invalidateQueries({
            queryKey: queryKeys.projectHub.project(projectId),
          });
          setCompleteOpen(false);
        }}
      />
    </div>
  );
}
