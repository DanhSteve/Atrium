/**
 * Execution capacity widget — Allocation / Actual / Remaining / Available.
 */
export default function ForecastWorkloadBreakdown({ data, t, compact = false }) {
  if (!data) {
    return (
      <p className="text-xs text-muted-foreground">{t('workspace.phase1ForecastNoData')}</p>
    );
  }

  const allocation = data.allocationHours ?? data.breakdown?.allocationHours;
  const actual = data.actualHours ?? data.breakdown?.actualHours;
  const remaining =
    data.remainingCommittedHours ?? data.breakdown?.remainingCommittedHours;
  const available = data.availableHours;

  return (
    <div className={`space-y-2 ${compact ? 'text-xs' : 'text-sm'}`}>
      {data.capacityStatus === 'missing_calendar' ? (
        <p className="rounded-lg border border-amber-500/30 bg-amber-500/10 px-2 py-1.5 text-xs text-amber-800 dark:text-amber-200">
          {t('workspace.phase1ForecastMissingCalendar')}
        </p>
      ) : null}
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
        <div className="rounded-lg border border-border bg-muted/20 px-2 py-1.5">
          <p className="text-[10px] uppercase tracking-wide text-muted-foreground">
            {t('workspace.phase1ForecastAllocation')}
          </p>
          <p className="font-semibold tabular-nums">
            {allocation != null ? `${allocation}h` : '—'}
          </p>
        </div>
        <div className="rounded-lg border border-border bg-muted/20 px-2 py-1.5">
          <p className="text-[10px] uppercase tracking-wide text-muted-foreground">
            {t('workspace.phase1ForecastActual')}
          </p>
          <p className="font-semibold tabular-nums">
            {actual != null ? `${actual}h` : '—'}
          </p>
        </div>
        <div className="rounded-lg border border-border bg-muted/20 px-2 py-1.5">
          <p className="text-[10px] uppercase tracking-wide text-muted-foreground">
            {t('workspace.phase1ForecastRemaining')}
          </p>
          <p className="font-semibold tabular-nums">
            {remaining != null ? `${remaining}h` : '—'}
          </p>
        </div>
        <div className="rounded-lg border border-border bg-muted/20 px-2 py-1.5">
          <p className="text-[10px] uppercase tracking-wide text-muted-foreground">
            {t('workspace.phase1ForecastAvailable')}
          </p>
          <p className="font-semibold tabular-nums">
            {available != null ? `${available}h` : '—'}
          </p>
        </div>
      </div>
      <ul className="space-y-0.5 text-[11px] text-muted-foreground">
        <li>
          {t('workspace.phase1ForecastWorkload')}:{' '}
          <span className="tabular-nums text-foreground">
            {data.forecastWorkloadPct != null ? `${Math.round(data.forecastWorkloadPct)}%` : '—'}
          </span>
        </li>
        {data.deprecatedView ? (
          <li className="text-[10px] opacity-70">{t('workspace.phase1ForecastDeprecatedAlias')}</li>
        ) : null}
      </ul>
    </div>
  );
}
