import { useMemo } from 'react';
import { motion } from 'motion/react';
import {
  CheckCircle2,
  CircleDashed,
  FlaskConical,
  ChevronRight,
  XCircle,
} from 'lucide-react';
import { VH_MOTION_CARD } from '../../../motion/classes';
import {
  tcResultBadgeClass,
  tcResultRowClass,
} from './phase3HubUiTokens';

function rowId(row) {
  return String(row?._id || row?.id || '');
}

function normalizeResult(value) {
  return String(value || '')
    .trim()
    .toLowerCase();
}

const listVariants = {
  hidden: { opacity: 0 },
  show: {
    opacity: 1,
    transition: { staggerChildren: 0.04, delayChildren: 0.06 },
  },
};

const cardVariants = {
  hidden: { opacity: 0, y: 10 },
  show: {
    opacity: 1,
    y: 0,
    transition: { type: 'spring', stiffness: 380, damping: 28 },
  },
};

/**
 * Phase 3 — Kiểm thử đầu ra: thẻ TC từ catalog kế hoạch (không phụ thuộc cột Ready for QA).
 */
export default function Phase3OutputTestSuite({
  items = [],
  filter = 'all',
  loading = false,
  muted = 'text-muted-foreground',
  titleCls = 'text-foreground',
  canExecute = false,
  onOpenDetail,
  t,
}) {
  const rows = useMemo(() => {
    const list = Array.isArray(items) ? items : [];
    if (!filter || filter === 'all') return list;
    return list.filter((row) => {
      const r = normalizeResult(row?.lastResult);
      if (filter === 'none') return !r || (r !== 'pass' && r !== 'fail');
      return r === filter;
    });
  }, [items, filter]);

  const counts = useMemo(() => {
    const list = Array.isArray(items) ? items : [];
    let pass = 0;
    let fail = 0;
    let none = 0;
    for (const row of list) {
      const r = normalizeResult(row?.lastResult);
      if (r === 'pass') pass += 1;
      else if (r === 'fail') fail += 1;
      else none += 1;
    }
    return { total: list.length, pass, fail, none };
  }, [items]);

  const resultBadge = (raw) => {
    if (raw === 'pass') {
      return {
        label: t('workspace.phaseQaResultPass'),
        className: tcResultBadgeClass('pass'),
        Icon: CheckCircle2,
      };
    }
    if (raw === 'fail') {
      return {
        label: t('workspace.phaseQaResultFail'),
        className: tcResultBadgeClass('fail'),
        Icon: XCircle,
      };
    }
    return {
      label: t('workspace.phaseQaResultNone'),
      className: tcResultBadgeClass('none'),
      Icon: CircleDashed,
    };
  };

  if (loading && rows.length === 0) {
    return (
      <div className="flex flex-col items-center justify-center gap-2 py-10">
        <FlaskConical className={`h-7 w-7 animate-pulse ${muted}`} aria-hidden />
        <p className={`text-sm ${muted}`}>{t('common.loading')}</p>
      </div>
    );
  }

  if (rows.length === 0) {
    return (
      <div className="flex flex-col items-center justify-center gap-2 py-10 text-center">
        <FlaskConical className={`h-7 w-7 ${muted}`} aria-hidden />
        <p className={`text-sm ${muted}`}>{t('workspace.phaseQaOutputEmpty')}</p>
        <p className={`max-w-md text-[11px] ${muted}`}>{t('workspace.phaseQaOutputEmptyHint')}</p>
      </div>
    );
  }

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap gap-2">
        {[
          { id: 'total', label: t('workspace.phaseQaOutputStatTotal'), n: counts.total },
          { id: 'pass', label: t('workspace.phaseQaFilter_pass'), n: counts.pass },
          { id: 'fail', label: t('workspace.phaseQaFilter_fail'), n: counts.fail },
          { id: 'none', label: t('workspace.phaseQaFilter_none'), n: counts.none },
        ].map((chip) => (
          <span
            key={chip.id}
            className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-[11px] font-semibold ${
              chip.id === 'pass'
                ? 'border-success/35 bg-success/10 text-success'
                : chip.id === 'fail'
                  ? 'border-destructive/35 bg-destructive/10 text-destructive'
                  : 'border-border bg-muted/40 text-muted-foreground'
            }`}
          >
            {chip.label}
            <span className="tabular-nums">{chip.n}</span>
          </span>
        ))}
      </div>

      <motion.ul
        className="grid grid-cols-1 gap-2 sm:grid-cols-2 xl:grid-cols-3"
        variants={listVariants}
        initial="hidden"
        animate="show"
      >
        {rows.map((row) => {
          const id = rowId(row);
          const lastResult = normalizeResult(row.lastResult);
          const badge = resultBadge(lastResult);
          const BadgeIcon = badge.Icon;
          const rowTone = tcResultRowClass(lastResult || 'none');
          return (
            <motion.li key={id} variants={cardVariants} layout>
              <button
                type="button"
                onClick={() => onOpenDetail?.(id)}
                className={`${VH_MOTION_CARD} flex h-full w-full flex-col gap-2 rounded-xl border px-3.5 py-3 text-left outline-none transition-colors focus-visible:ring-2 focus-visible:ring-ring ${rowTone}`}
              >
                <div className="flex items-start justify-between gap-2">
                  <span className={`font-mono text-[10px] font-semibold ${muted}`}>
                    {row.code || row.externalKey || '—'}
                  </span>
                  <span className={`inline-flex shrink-0 items-center gap-0.5 ${badge.className}`}>
                    <BadgeIcon className="h-3 w-3" aria-hidden />
                    {badge.label}
                  </span>
                </div>
                <p className={`line-clamp-2 text-sm font-semibold leading-snug ${titleCls}`}>
                  {row.title || '—'}
                </p>
                <div className="mt-auto flex items-center justify-between gap-2 pt-1">
                  <span className={`truncate text-[10px] ${muted}`}>
                    {row.sourceUcKey
                      ? `UC · ${row.sourceUcKey}`
                      : row.externalKey
                        ? String(row.externalKey)
                        : t('workspace.phaseQaOutputFromPlan')}
                  </span>
                  <span className="inline-flex items-center gap-0.5 text-[10px] font-semibold text-primary">
                    {canExecute
                      ? t('workspace.phaseQaOpenDetail')
                      : t('workspace.phaseQaOpenDetail')}
                    <ChevronRight className="h-3.5 w-3.5" aria-hidden />
                  </span>
                </div>
              </button>
            </motion.li>
          );
        })}
      </motion.ul>
    </div>
  );
}
