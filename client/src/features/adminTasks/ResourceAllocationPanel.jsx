import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AdminUserFormCard,
  AdminUserPanelShell,
  adminInputClass,
  adminSecondaryBtnClass,
} from '../../components/adminUsers/adminUserPanelUi';
import {
  AdminBusySpinner,
  AdminEmptyState,
  AdminListSkeleton,
  AdminLoadErrorState,
} from '../../components/adminUsers/adminPanelStates';
import { useAppStrings } from '../../locales/appStrings';
import { projectAPI } from '../../services/api/projectAPI';
import { resolveApiErrorMessage } from '../../utils/resolveApiErrorMessage';

function unwrap(res) {
  return res?.data?.data ?? res?.data ?? res;
}

function mondayOfWeek(date = new Date()) {
  const d = new Date(date);
  const day = d.getDay();
  const diff = day === 0 ? -6 : 1 - day;
  d.setDate(d.getDate() + diff);
  return d.toISOString().slice(0, 10);
}

/**
 * Admin — Resource Allocation (execution ledger): Allocation / Actual / Remaining / Available.
 */
export default function ResourceAllocationPanel({ orgId }) {
  const { t } = useAppStrings();
  const [loading, setLoading] = useState(false);
  const [weekStart, setWeekStart] = useState(() => mondayOfWeek());
  const [data, setData] = useState(null);
  const [loadError, setLoadError] = useState('');
  const [selectedUserId, setSelectedUserId] = useState('');

  const load = useCallback(async () => {
    if (!orgId) return;
    setLoading(true);
    setLoadError('');
    try {
      const res = await projectAPI.getExecutionCapacity(orgId, { weekStart });
      setData(unwrap(res));
    } catch (error) {
      setLoadError(
        resolveApiErrorMessage(error, {
          t,
          fallback: t('adminTasks.resourceAllocationLoadFail'),
        })
      );
      setData(null);
    } finally {
      setLoading(false);
    }
  }, [orgId, weekStart, t]);

  useEffect(() => {
    load();
  }, [load]);

  const items = Array.isArray(data?.items) ? data.items : [];
  const selected = useMemo(() => {
    if (!items.length) return null;
    if (selectedUserId) {
      return items.find((r) => String(r.userId) === String(selectedUserId)) || items[0];
    }
    return items[0];
  }, [items, selectedUserId]);

  useEffect(() => {
    if (selected && String(selected.userId) !== String(selectedUserId)) {
      setSelectedUserId(String(selected.userId));
    }
  }, [selected, selectedUserId]);

  return (
    <AdminUserPanelShell
      title={t('adminDomains.projects.resourceAllocation')}
      hint={t('adminTasks.resourceAllocationHint')}
      wide
      actions={
        <div className="flex flex-wrap items-center gap-2">
          <input
            type="date"
            value={weekStart}
            aria-label={t('adminTasks.resourceAllocationWeekAria')}
            onChange={(e) => setWeekStart(e.target.value)}
            className={adminInputClass('!w-auto !py-1.5')}
          />
          <button
            type="button"
            className={adminSecondaryBtnClass()}
            onClick={load}
            disabled={loading}
            aria-busy={loading}
          >
            <AdminBusySpinner busy={loading} />
            {t('common.refresh')}
          </button>
        </div>
      }
    >
      {loading && !items.length && !loadError ? (
        <AdminListSkeleton rows={6} />
      ) : loadError ? (
        <AdminLoadErrorState message={loadError} onRetry={load} disabled={loading} />
      ) : !items.length ? (
        <AdminEmptyState message={t('adminTasks.resourceAllocationEmpty')} />
      ) : (
        <div className="grid gap-4 lg:grid-cols-[minmax(220px,280px)_1fr]">
          <AdminUserFormCard title={t('adminTasks.resourceAllocationPeople')}>
            <ul className="max-h-[60vh] space-y-1 overflow-y-auto">
              {items.map((row) => {
                const active = String(row.userId) === String(selectedUserId);
                return (
                  <li key={row.userId}>
                    <button
                      type="button"
                      className={`w-full rounded-lg px-2.5 py-2 text-left text-sm transition-colors ${
                        active ? 'bg-muted font-medium' : 'hover:bg-muted/60'
                      }`}
                      onClick={() => setSelectedUserId(String(row.userId))}
                    >
                      <span className="block truncate">{row.displayName || row.userId}</span>
                      <span className="mt-0.5 block text-[11px] tabular-nums text-muted-foreground">
                        {t('adminTasks.resourceAllocationAvailLine', {
                          n: row.availableHours ?? 0,
                        })}
                      </span>
                    </button>
                  </li>
                );
              })}
            </ul>
          </AdminUserFormCard>

          {selected ? (
            <div className="space-y-4">
              <AdminUserFormCard
                title={
                  selected.displayName ||
                  t('adminTasks.resourceAllocationPersonFallback')
                }
              >
                <p className="mb-3 text-xs text-muted-foreground">
                  {t('adminTasks.resourceAllocationWeekLabel', { week: selected.weekStart })}
                  {selected.jobTitle ? ` · ${selected.jobTitle}` : ''}
                </p>
                <div className="grid gap-3 sm:grid-cols-4">
                  {[
                    {
                      label: t('adminTasks.resourceAllocationAlloc'),
                      value: `${selected.allocationHours ?? 0}h`,
                    },
                    {
                      label: t('adminTasks.resourceAllocationActual'),
                      value: `${selected.actualHours ?? 0}h`,
                    },
                    {
                      label: t('adminTasks.resourceAllocationRemaining'),
                      value: `${selected.remainingCommittedHours ?? 0}h`,
                    },
                    {
                      label: t('adminTasks.resourceAllocationAvailable'),
                      value: `${selected.availableHours ?? 0}h`,
                    },
                  ].map((card) => (
                    <div
                      key={card.label}
                      className="rounded-xl border border-border bg-card px-3 py-2.5"
                    >
                      <p className="text-[11px] uppercase tracking-wide text-muted-foreground">
                        {card.label}
                      </p>
                      <p className="mt-1 text-lg font-semibold tabular-nums">{card.value}</p>
                    </div>
                  ))}
                </div>
              </AdminUserFormCard>

              <AdminUserFormCard title={t('adminTasks.resourceAllocationCommitments')}>
                {!selected.commitments?.length ? (
                  <AdminEmptyState message={t('adminTasks.resourceAllocationNoCommitments')} />
                ) : (
                  <ul className="space-y-2">
                    {selected.commitments.map((c) => (
                      <li
                        key={`${c.taskId}-${c.weekStart}`}
                        className="flex flex-wrap items-baseline justify-between gap-2 rounded-lg border border-border px-3 py-2 text-sm"
                      >
                        <span className="font-mono text-xs text-muted-foreground">
                          {String(c.taskId).slice(-8)}
                        </span>
                        <span className="tabular-nums text-muted-foreground">
                          {t('adminTasks.resourceAllocationCommitmentLine', {
                            planned: c.plannedHours,
                            actual: c.actualHours,
                            remaining: c.remainingHours,
                            released: c.releasedHours,
                          })}
                        </span>
                      </li>
                    ))}
                  </ul>
                )}
              </AdminUserFormCard>
            </div>
          ) : null}
        </div>
      )}
    </AdminUserPanelShell>
  );
}
