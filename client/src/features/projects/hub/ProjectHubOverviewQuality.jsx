import { ClipboardCheck, FlaskConical } from 'lucide-react';
import MotionStagger from '../../../motion/primitives/MotionStagger';
import { VH_MOTION_BTN } from '../../../motion/classes';
import useMotionReveal from './reports/useMotionReveal';
import { REPORT_CARD_PAD, REPORT_CARD_TITLE } from './reports/hubDashboardUi';

const CR_FLOW = ['draft', 'pending', 'reviewing', 'approved', 'applied'];
const CR_SIDE = ['rejected', 'deferred'];

const TRACK =
  'origin-left transition-transform duration-[var(--vh-motion-slow)] ease-[var(--vh-motion-ease)] motion-reduce:transition-none';

function resultAria(t, bucket) {
  return t('workspace.projectHubQualityResultLabel', {
    pass: bucket?.pass || 0,
    fail: bucket?.fail || 0,
    none: bucket?.none || 0,
  });
}

function ResultTrack({ bucket, revealed, label }) {
  const total = Number(bucket?.total) || 0;
  const pass = total ? ((Number(bucket.pass) || 0) / total) * 100 : 0;
  const fail = total ? ((Number(bucket.fail) || 0) / total) * 100 : 0;
  const none = total ? ((Number(bucket.none) || 0) / total) * 100 : 0;
  const scale = revealed ? 'scaleX(1)' : 'scaleX(0)';

  return (
    <div
      className="flex h-2 overflow-hidden rounded-full bg-muted"
      role="img"
      aria-label={label}
    >
      {pass > 0 ? (
        <span
          className={`h-full bg-success ${TRACK}`}
          style={{ width: `${pass}%`, transform: scale }}
        />
      ) : null}
      {fail > 0 ? (
        <span
          className={`h-full bg-destructive ${TRACK}`}
          style={{ width: `${fail}%`, transform: scale }}
        />
      ) : null}
      {none > 0 ? (
        <span
          className={`h-full bg-slate-400 dark:bg-slate-500 ${TRACK}`}
          style={{ width: `${none}%`, transform: scale }}
        />
      ) : null}
    </div>
  );
}

function CountCell({ label, value, tone = '' }) {
  const toneCls =
    tone === 'success'
      ? 'text-emerald-700 dark:text-emerald-300'
      : tone === 'destructive'
        ? 'text-destructive'
        : 'text-foreground';
  return (
    <div className="min-w-0">
      <p className="text-[11px] text-muted-foreground">{label}</p>
      <p className={`mt-0.5 text-lg font-semibold tabular-nums tracking-tight ${toneCls}`}>
        {value}
      </p>
    </div>
  );
}

function TestLane({
  title,
  hint,
  empty,
  bucket,
  extra,
  icon: Icon,
  revealed,
  onOpen,
  openLabel,
  t,
}) {
  const total = Number(bucket?.total) || 0;
  return (
    <section className={`${REPORT_CARD_PAD} flex h-full flex-col gap-3`}>
      <header className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <h3 className={`${REPORT_CARD_TITLE} flex items-center gap-1.5`}>
            <Icon size={15} strokeWidth={2} className="shrink-0 text-primary" aria-hidden />
            {title}
          </h3>
          <p className="mt-1 text-xs leading-relaxed text-muted-foreground">{hint}</p>
        </div>
        {onOpen ? (
          <button
            type="button"
            onClick={onOpen}
            className={`shrink-0 text-xs font-semibold text-primary hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring ${VH_MOTION_BTN}`}
          >
            {openLabel}
          </button>
        ) : null}
      </header>
      {total === 0 ? (
        <p className="text-sm text-muted-foreground">{empty}</p>
      ) : (
        <>
          <ResultTrack bucket={bucket} revealed={revealed} label={resultAria(t, bucket)} />
          <p className="text-xs font-semibold tabular-nums text-foreground">
            {t('workspace.projectHubQualityPassPct', { pct: bucket.passPercent || 0 })}
          </p>
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            <CountCell label={t('workspace.projectHubQualityTotal')} value={total} />
            <CountCell
              label={t('workspace.projectHubQualityPass')}
              value={bucket.pass || 0}
              tone="success"
            />
            <CountCell
              label={t('workspace.projectHubQualityFail')}
              value={bucket.fail || 0}
              tone={bucket.fail > 0 ? 'destructive' : ''}
            />
            <CountCell label={t('workspace.projectHubQualityNone')} value={bucket.none || 0} />
          </div>
          {extra}
        </>
      )}
    </section>
  );
}

function CrStatusCell({ label, value }) {
  const hot = Number(value) > 0;
  return (
    <div className={`rounded-md border px-2.5 py-2 ${hot ? 'border-border bg-card' : 'border-border/70 bg-muted/30'}`}>
      <p className="text-[11px] text-muted-foreground">{label}</p>
      <p
        className={`mt-0.5 text-lg font-semibold tabular-nums ${
          hot ? 'text-foreground' : 'text-muted-foreground'
        }`}
      >
        {value}
      </p>
    </div>
  );
}

function QualitySkeleton() {
  return (
    <div className="space-y-4" aria-busy="true">
      <div className="grid gap-4 lg:grid-cols-2">
        {[0, 1].map((i) => (
          <div
            key={i}
            className="h-44 animate-pulse rounded-lg border border-border bg-muted motion-reduce:animate-none"
          />
        ))}
      </div>
      <div className="h-36 animate-pulse rounded-lg border border-border bg-muted motion-reduce:animate-none" />
    </div>
  );
}

export default function ProjectHubOverviewQuality({
  quality = null,
  loading = false,
  canViewChangeRequests = false,
  canViewTestMetrics = false,
  onOpenChangeRequests,
  onOpenTestCases,
  t,
}) {
  const revealed = useMotionReveal();
  if (!canViewChangeRequests && !canViewTestMetrics) return null;
  if (loading) return <QualitySkeleton />;
  if (!quality) return null;

  const testing = canViewTestMetrics ? quality.testing : null;
  const changeRequests = canViewChangeRequests ? quality.changeRequests : null;
  const dev = testing?.development;
  const output = testing?.output;
  const showOverlap =
    Number(dev?.onWork) > 0 &&
    Number(output?.total) > Number(output?.unlinked || 0);

  const crStatus = (key) => Number(changeRequests?.byStatus?.[key]) || 0;

  return (
    <div className="space-y-4" data-testid="overview-quality">
      {testing ? (
        <div className="space-y-3">
          <h3 className={REPORT_CARD_TITLE}>{t('workspace.projectHubQualityTitle')}</h3>
          <div className="grid items-stretch gap-4 lg:grid-cols-2">
            <TestLane
              title={t('workspace.projectHubQualityDevTitle')}
              hint={t('workspace.projectHubQualityDevHint')}
              empty={t('workspace.projectHubQualityEmptyDev')}
              bucket={dev}
              icon={FlaskConical}
              revealed={revealed}
              onOpen={onOpenTestCases}
              openLabel={t('workspace.projectHubQualityOpenTests')}
              t={t}
              extra={
                Number(dev?.total) > 0 ? (
                  <p className="text-xs text-muted-foreground">
                    {t('workspace.projectHubQualityOnWork', { n: dev.onWork || 0 })}
                    {Number(dev.retest) > 0
                      ? ` · ${t('workspace.projectHubQualityRetest', { n: dev.retest })}`
                      : ''}
                  </p>
                ) : null
              }
            />
            <TestLane
              title={t('workspace.projectHubQualityOutTitle')}
              hint={t('workspace.projectHubQualityOutHint')}
              empty={t('workspace.projectHubQualityEmptyOut')}
              bucket={output}
              icon={ClipboardCheck}
              revealed={revealed}
              onOpen={onOpenTestCases}
              openLabel={t('workspace.projectHubQualityOpenTests')}
              t={t}
              extra={
                Number(output?.unlinked) > 0 ? (
                  <p className="text-xs text-muted-foreground">
                    {t('workspace.projectHubQualityUnlinked', { n: output.unlinked })}
                  </p>
                ) : null
              }
            />
          </div>
          {showOverlap ? (
            <p className="text-xs leading-relaxed text-muted-foreground">
              {t('workspace.projectHubQualityOverlapNote')}
            </p>
          ) : null}
        </div>
      ) : null}

      {changeRequests ? (
        <section className={REPORT_CARD_PAD} aria-labelledby="overview-change-requests">
          <header className="mb-3 flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 id="overview-change-requests" className={REPORT_CARD_TITLE}>
                {t('workspace.projectHubCrPulseTitle')}
              </h3>
              <p className="mt-1 text-xs text-muted-foreground">
                {Number(changeRequests.total) > 0
                  ? t('workspace.projectHubCrPulseOpen', { n: changeRequests.open || 0 })
                  : t('workspace.projectHubCrPulseEmpty')}
              </p>
            </div>
            {onOpenChangeRequests ? (
              <button
                type="button"
                onClick={onOpenChangeRequests}
                className={`text-xs font-semibold text-primary hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring ${VH_MOTION_BTN}`}
              >
                {t('workspace.projectHubCrPulseOpenLink')}
              </button>
            ) : null}
          </header>
          <MotionStagger className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-5">
            {CR_FLOW.map((key) => (
              <CrStatusCell
                key={key}
                label={t(`workspace.projectHubCrStatus_${key}`)}
                value={crStatus(key)}
              />
            ))}
          </MotionStagger>
          <MotionStagger className="mt-2 grid grid-cols-2 gap-2 sm:max-w-xs">
            {CR_SIDE.map((key) => (
              <CrStatusCell
                key={key}
                label={t(`workspace.projectHubCrStatus_${key}`)}
                value={crStatus(key)}
              />
            ))}
          </MotionStagger>
        </section>
      ) : null}
    </div>
  );
}
