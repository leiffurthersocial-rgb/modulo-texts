import { useEffect, useId, useRef, type ReactNode } from 'react';
import type { Format } from '../schema/settings';
import { t } from '../i18n';

/** A panel beside the page. The page stays visible and usable, so every change can be seen. */
export function SidePanel({ title, className = '', onClose, children }: { title: string; className?: string; onClose: () => void; children: ReactNode }) {
  const ref = useRef<HTMLElement>(null);
  const id = useId();
  useEffect(() => ref.current?.focus(), []);
  return (
    <section
      ref={ref}
      className={`side-panel ${className}`}
      tabIndex={-1}
      role="dialog"
      aria-labelledby={id}
      onKeyDown={(event) => {
        if (event.key !== 'Escape') return;
        event.stopPropagation();
        onClose();
      }}
    >
      <header>
        <h2 id={id}>{title}</h2>
        <button type="button" className="quiet" onClick={onClose}>{t('Close')}</button>
      </header>
      {children}
    </section>
  );
}

export function Tabs<T extends string>({ tabs, current, label, onChange, children }: { tabs: readonly (readonly [T, string])[]; current: T; label: string; onChange: (tab: T) => void; children: ReactNode }) {
  const id = useId();
  const list = useRef<HTMLDivElement>(null);
  const panel = useRef<HTMLDivElement>(null);
  useEffect(() => void panel.current?.scrollTo(0, 0), [current]);
  const move = (by: number) => {
    const at = (tabs.findIndex(([tab]) => tab === current) + by + tabs.length) % tabs.length;
    onChange(tabs[at]![0]);
    list.current?.querySelectorAll('button')[at]?.focus();
  };
  return (
    <>
      <div
        ref={list}
        className="tabs"
        role="tablist"
        aria-label={label}
        onKeyDown={(event) => {
          if (event.key !== 'ArrowRight' && event.key !== 'ArrowLeft') return;
          event.preventDefault();
          move(event.key === 'ArrowRight' ? 1 : -1);
        }}
      >
        {tabs.map(([tab, name]) => (
          <button key={tab} type="button" role="tab" id={`${id}-${tab}`} aria-selected={tab === current} aria-controls={`${id}-panel`} tabIndex={tab === current ? 0 : -1} onClick={() => onChange(tab)}>{name}</button>
        ))}
      </div>
      <div ref={panel} className="tab-panel" role="tabpanel" id={`${id}-panel`} aria-labelledby={`${id}-${current}`} tabIndex={-1}>{children}</div>
    </>
  );
}

/** A few choices, all visible at once. */
export function Segments<T extends string | number>({ label, value, options, onChange, stacked, hint }: {
  label: string;
  value: T;
  options: readonly (readonly [T, ReactNode])[];
  onChange: (value: T) => void;
  /** The choices on a line of their own, below the label. */
  stacked?: boolean;
  hint?: string;
}) {
  const id = useId();
  return (
    <div className={`setting ${stacked ? 'is-stacked' : ''}`} role="radiogroup" aria-labelledby={id}>
      <span className="setting-name" id={id}>{label}{hint && <small>{hint}</small>}</span>
      <span className="segments">
        {options.map(([option, name]) => (
          <label key={option}>
            <input type="radio" name={id} checked={option === value} onChange={() => onChange(option)} />
            <span>{name}</span>
          </label>
        ))}
      </span>
    </div>
  );
}

export function Switch({ label, hint, checked, onChange }: { label: string; hint?: string; checked: boolean; onChange: (on: boolean) => void }) {
  return (
    <label className="setting switch">
      <span className="setting-name">{label}{hint && <small>{hint}</small>}</span>
      <input type="checkbox" role="switch" checked={checked} onChange={(event) => onChange(event.target.checked)} />
    </label>
  );
}

/** One step smaller or larger. */
export function Stepper({ label, value, steps, show, onChange }: { label: string; value: number; steps: readonly number[]; show: (value: number) => string; onChange: (value: number) => void }) {
  const smaller = steps.findLast((step) => step < value);
  const larger = steps.find((step) => step > value);
  return (
    <div className="setting" role="group" aria-label={label}>
      <span className="setting-name">{label}</span>
      <span className="stepper">
        <button type="button" aria-label={`${t('Smaller')}: ${label}`} disabled={smaller === undefined} onClick={() => onChange(smaller!)}>−</button>
        <output aria-live="polite">{show(value)}</output>
        <button type="button" aria-label={`${t('Larger')}: ${label}`} disabled={larger === undefined} onClick={() => onChange(larger!)}>+</button>
      </span>
    </div>
  );
}

/** Lines of text, as they look from far away. */
const Lines = ({ x, y, width, count, gap, last = 0.6 }: { x: number; y: number; width: number; count: number; gap: number; last?: number }) => (
  <>{Array.from({ length: count }, (_, i) => <rect key={i} x={x} y={y + i * gap} width={i === count - 1 ? width * last : width} height="1.5" />)}</>
);

/** The first page of each format in small. */
export function PageSample({ format }: { format: Format }) {
  const title = (x: number, y: number, size: number, anchor: 'middle' | 'start' = 'middle', weight = 700) =>
    <text x={x} y={y} fontSize={size} textAnchor={anchor} fontWeight={weight}>{t('Title')}</text>;
  return (
    <svg className="page-sample" viewBox="0 0 84 118" aria-hidden>
      <rect className="page-sample-paper" width="84" height="118" />
      {format === 'paper' && <>{title(42, 21, 11)}<Lines x={30} y={26} width={24} count={1} gap={4} last={1} /><Lines x={20} y={34} width={44} count={4} gap={4} /><Lines x={12} y={57} width={60} count={5} gap={4} /><Lines x={12} y={82} width={60} count={6} gap={4} /></>}
      {format === 'journal' && <>{title(42, 18, 11)}<Lines x={30} y={23} width={24} count={1} gap={4} last={1} /><Lines x={8} y={32} width={31.5} count={19} gap={4} /><rect className="page-sample-figure" x="44.5" y="32" width="31.5" height="20" /><Lines x={44.5} y={57} width={31.5} count={13} gap={4} last={0.8} /></>}
      {format === 'manuscript' && <>{title(42, 21, 11)}<Lines x={30} y={26} width={24} count={1} gap={4} last={1} /><Lines x={14} y={38} width={58} count={9} gap={8} />{Array.from({ length: 9 }, (_, i) => <text key={i} className="page-sample-number" x="9" y={40.6 + i * 8} fontSize="4.5" textAnchor="end">{i + 1}</text>)}</>}
      {format === 'report' && <>{title(15, 30, 16, 'start')}<Lines x={15} y={36} width={24} count={1} gap={4} last={1} /><Lines x={15} y={52} width={54} count={4} gap={5} /><Lines x={15} y={78} width={54} count={5} gap={5} /></>}
      {format === 'thesis' && <>{title(42, 46, 13)}<Lines x={28} y={53} width={28} count={1} gap={4} last={1} /><Lines x={32} y={59} width={20} count={1} gap={4} last={1} /></>}
    </svg>
  );
}
