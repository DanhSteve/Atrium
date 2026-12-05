import { useMemo, useState } from 'react';
import { Loader2, Play } from 'lucide-react';
import {
  HOW_RERUN_SECTIONS,
  howToolLabel,
  resolveHowRerunClosure,
  toolsForHowSections,
} from './howRerunClosure';

/**
 * Selective HOW re-run by result section. Supervisor expands the section
 * into the tool closure (seed writers + dependents).
 */
export default function HowRerunToolPicker({
  disabled = false,
  busy = false,
  onRerunFull,
  onRerunSelected,
  t,
}) {
  const [selected, setSelected] = useState(() => new Set());

  const seedTools = useMemo(
    () => toolsForHowSections([...selected]),
    [selected]
  );
  const closure = useMemo(
    () => resolveHowRerunClosure(seedTools),
    [seedTools]
  );
  const scheduleShared =
    closure.includes('ScheduleTool') &&
    (selected.has('assignments') || selected.has('releases'));

  const toggle = (id) => {
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const labelOf = (key, fallback) => {
    try {
      const v = typeof t === 'function' ? t(key) : null;
      return v && v !== key ? v : fallback;
    } catch {
      return fallback;
    }
  };

  return (
    <div className="mt-3 rounded-md border border-border bg-muted/30 px-3 py-2.5">
      <p className="text-xs font-semibold text-foreground">
        {labelOf(
          'requirements.aiHitlHowRerunPickerTitle',
          'Chọn phần HOW chạy lại'
        )}
      </p>
      <p className="mt-0.5 text-[11px] text-muted-foreground">
        {labelOf(
          'requirements.aiHitlHowRerunPickerHint',
          'Supervisor tự chọn tool theo DAG. Phần không chọn giữ kết quả cũ.'
        )}
      </p>
      <ul className="mt-2 space-y-1.5">
        {HOW_RERUN_SECTIONS.map((section) => (
          <li key={section.id} className="flex items-center gap-2 text-xs">
            <label className="inline-flex cursor-pointer items-center gap-2">
              <input
                type="checkbox"
                className="h-3.5 w-3.5 rounded border-border"
                checked={selected.has(section.id)}
                disabled={disabled || busy}
                onChange={() => toggle(section.id)}
              />
              <span className="font-medium text-foreground">
                {labelOf(section.labelKey, section.fallback)}
              </span>
            </label>
          </li>
        ))}
      </ul>
      {closure.length ? (
        <p className="mt-1.5 text-[11px] text-muted-foreground">
          {labelOf('requirements.aiHitlHowRerunSupervisor', 'Supervisor sẽ chạy')}:{' '}
          {closure.map(howToolLabel).join(', ')}
        </p>
      ) : null}
      {scheduleShared ? (
        <p className="mt-1 text-[11px] text-muted-foreground">
          {labelOf(
            'requirements.aiHitlHowRerunScheduleShared',
            'Phân công, lịch và sprint được ghi lại trong cùng bước lịch.'
          )}
        </p>
      ) : null}
      <div className="mt-2.5 flex flex-wrap gap-2">
        <button
          type="button"
          disabled={disabled || busy || !selected.size}
          onClick={() => onRerunSelected?.([...selected])}
          className="inline-flex items-center gap-1.5 rounded-md border border-border bg-background px-2.5 py-1.5 text-xs font-semibold text-foreground hover:bg-muted disabled:opacity-40"
        >
          {busy ? (
            <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden />
          ) : (
            <Play className="h-3.5 w-3.5" aria-hidden />
          )}
          {labelOf(
            'requirements.aiHitlHowRerunSelected',
            'Chạy lại phần đã chọn'
          )}
        </button>
        <button
          type="button"
          disabled={disabled || busy}
          onClick={() => onRerunFull?.()}
          className="inline-flex items-center gap-1.5 rounded-md border border-border bg-background px-2.5 py-1.5 text-xs font-semibold text-foreground hover:bg-muted disabled:opacity-40"
          title={labelOf(
            'requirements.aiHitlRerunHowHint',
            'Chạy lại toàn bộ HOW — Gate 2 reset về PM'
          )}
        >
          {busy ? (
            <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden />
          ) : (
            <Play className="h-3.5 w-3.5" aria-hidden />
          )}
          {labelOf('requirements.aiHitlRerunHow', 'Chạy lại HOW')}
        </button>
      </div>
    </div>
  );
}
