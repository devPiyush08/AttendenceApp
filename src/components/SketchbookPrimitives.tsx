import React, { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Info } from 'lucide-react';
import { SessionStatus, formatPct, statusColor } from '../lib/sketchbook';

export function SketchRing({
  percentage,
  size,
  strokeWidth,
  label,
  subLabel,
  target = 75,
}: {
  percentage: number;
  size: number;
  strokeWidth: number;
  label: string;
  subLabel?: string;
  target?: number;
}) {
  const inset = 4;
  const r = (size - strokeWidth) / 2 - inset;
  const circ = 2 * Math.PI * r;
  const center = size / 2;
  const clamped = Math.min(100, Math.max(0, percentage));
  const offset = circ * (1 - clamped / 100);
  // Target tick positioned around the circle starting at 12 o'clock (-90deg)
  const angleRad = ((Math.min(100, Math.max(0, target)) / 100) * 360 - 90) * (Math.PI / 180);
  const innerR = r - strokeWidth / 2 - 2;
  const outerR = r + strokeWidth / 2 + 2;
  const x1 = center + innerR * Math.cos(angleRad);
  const y1 = center + innerR * Math.sin(angleRad);
  const x2 = center + outerR * Math.cos(angleRad);
  const y2 = center + outerR * Math.sin(angleRad);

  return (
    <div
      className="relative grid shrink-0 place-items-center"
      style={{ width: size, height: size }}
    >
      <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} aria-hidden="true">
        <circle
          cx={center}
          cy={center}
          r={r}
          fill="none"
          stroke="var(--track)"
          strokeWidth={strokeWidth}
        />
        {clamped > 0 && (
          <circle
            cx={center}
            cy={center}
            r={r}
            fill="none"
            stroke={statusColor(percentage, target)}
            strokeWidth={strokeWidth}
            strokeLinecap="round"
            strokeDasharray={circ.toFixed(1)}
            strokeDashoffset={offset.toFixed(1)}
            transform={`rotate(-90 ${center} ${center})`}
            style={{
              transition: 'stroke-dashoffset 0.45s cubic-bezier(0.22, 1, 0.36, 1), stroke 0.25s ease',
            }}
          />
        )}
        {clamped > 0 && (
          <line
            x1={x1}
            y1={y1}
            x2={x2}
            y2={y2}
            stroke="var(--ink)"
            strokeWidth={2.5}
            strokeLinecap="round"
          />
        )}
        <text
          x={center}
          y={subLabel ? center - 6 : center}
          textAnchor="middle"
          dominantBaseline="central"
          fill="var(--ink)"
          className="serif tabular"
          style={{
            fontSize: size > 110 ? 24 : 15,
            fontWeight: 700,
          }}
        >
          {label}
        </text>
        {subLabel && (
          <text
            x={center}
            y={center + 11}
            textAnchor="middle"
            dominantBaseline="central"
            fill="var(--muted)"
            className="tabular"
            style={{ fontSize: 11 }}
          >
            {subLabel}
          </text>
        )}
      </svg>
    </div>
  );
}

export function StickerTag({ status }: { status: SessionStatus }) {
  if (status === 'P') return <span className="sk-sticker sk-sticker-P">✓ PRESENT</span>;
  if (status === 'A') return <span className="sk-sticker sk-sticker-A">✗ ABSENT</span>;
  if (status === 'C') return <span className="sk-sticker sk-sticker-C">⊘ CANCELLED</span>;
  return <span className="sk-sticker sk-sticker-U">PENDING</span>;
}

export function MiniTag({ status }: { status: SessionStatus }) {
  if (status === 'P') return <span className="sk-mini-tag sk-mini-P">✓ P</span>;
  if (status === 'A') return <span className="sk-mini-tag sk-mini-A">✗ A</span>;
  if (status === 'C') return <span className="sk-mini-tag sk-mini-C">⊘ C</span>;
  return <span className="sk-mini-tag sk-mini-U">Pending</span>;
}

export function MascotMoodBadge({
  percentage,
  hasData,
  target = 75,
}: {
  percentage: number;
  hasData: boolean;
  target?: number;
}) {
  const safe = !hasData || percentage >= target;
  return (
    <span
      className="hidden sm:inline-flex items-center gap-1.5 rounded-full py-[3px] pl-[5px] pr-[10px] text-[11px] font-bold"
      style={{
        background: 'var(--surface)',
        border: '1.5px solid var(--border)',
        boxShadow: 'var(--shadow-sm)',
        color: 'var(--ink)',
      }}
    >
      <svg width="20" height="20" viewBox="0 0 36 36" fill="none" aria-hidden="true">
        <circle
          cx="18"
          cy="18"
          r="13"
          fill={safe ? 'var(--sage-bg)' : 'var(--terra-bg)'}
          stroke="var(--border)"
          strokeWidth="2.2"
        />
        {safe ? (
          <path
            d="M12 17q2-3 4 0M20 17q2-3 4 0M14 22q4 3 8 0"
            stroke="var(--ink)"
            strokeWidth="2"
            strokeLinecap="round"
          />
        ) : (
          <>
            <circle cx="13" cy="17" r="1.6" fill="var(--ink)" />
            <circle cx="23" cy="17" r="1.6" fill="var(--ink)" />
            <path
              d="M14 24q4-3 8 0"
              stroke="var(--ink)"
              strokeWidth="2"
              strokeLinecap="round"
            />
          </>
        )}
      </svg>
      <span>{!hasData ? 'Ready' : safe ? 'On track' : 'Catch up'}</span>
    </span>
  );
}

export function CornerPlaneDoodle() {
  return (
    <svg
      className="pointer-events-none absolute right-3.5 top-3 opacity-45"
      width="34"
      height="26"
      viewBox="0 0 40 30"
      fill="none"
      stroke="var(--sage-d)"
      strokeWidth="1.6"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d="M3 16L36 4L24 26L17 17L3 16Z M17 17L36 4" />
    </svg>
  );
}

export function CornerSparkleDoodle() {
  return (
    <svg
      className="pointer-events-none absolute right-3.5 top-3 opacity-45"
      width="22"
      height="22"
      viewBox="0 0 24 24"
      fill="none"
      stroke="var(--honey)"
      strokeWidth="1.8"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d="M12 2l2.3 7.2L22 12l-7.7 2.8L12 22l-2.3-7.2L2 12l7.7-2.8z" />
    </svg>
  );
}

export function spawnSparkles(el: HTMLElement | null) {
  if (!el) return;
  const r = el.getBoundingClientRect();
  const cx = r.left + r.width / 2;
  const cy = r.top + r.height / 2;
  const cols = ['#6F9574', '#D9A43B', '#C8644B'];
  for (let i = 0; i < 6; i++) {
    const ang = (Math.PI * 2 * i) / 6 + 0.25;
    const dist = 24 + (i % 2) * 10;
    const p = document.createElement('div');
    p.className = 'sparkle-fx';
    p.style.left = `${cx - 4}px`;
    p.style.top = `${cy - 4}px`;
    p.style.setProperty('--tx', `${Math.cos(ang) * dist}px`);
    p.style.setProperty('--ty', `${Math.sin(ang) * dist}px`);
    p.innerHTML = `<svg width="9" height="9" viewBox="0 0 16 16"><path d="M8 0l2 6 6 2-6 2-2 6-2-6-6-2 6-2z" fill="${cols[i % 3]}"/></svg>`;
    document.body.appendChild(p);
    window.setTimeout(() => p.remove(), 650);
  }
}

export function PlainMathLine({
  attended,
  total,
  target = 75,
}: {
  attended: number;
  total: number;
  target?: number;
}) {
  if (total === 0) {
    return <span style={{ color: 'var(--muted)' }}>No lectures logged yet</span>;
  }
  const tFrac = target / 100;
  if (tFrac <= 0) return <span className="up">Any class can be skipped</span>;
  const pct = (attended / total) * 100;
  if (pct < target) {
    if (tFrac >= 1) return <span className="dn">Unreachable at 100%</span>;
    const need = Math.max(0, Math.ceil((tFrac * total - attended) / (1 - tFrac) - 1e-9));
    return (
      <span className="dn">
        Need {need} more {need === 1 ? 'class' : 'classes'}
      </span>
    );
  }
  const skip = Math.max(0, Math.floor(attended / tFrac - total + 1e-9));
  if (skip === 0) {
    if (Math.abs(pct - target) < 1e-9) {
      return <span className="warn">Right at {formatPct(target)}% · can’t skip</span>;
    }
    return <span className="warn">On track · can’t skip next</span>;
  }
  return (
    <span className="up">
      Can skip {skip} {skip === 1 ? 'class' : 'classes'}
    </span>
  );
}

export function InfoButton({
  title,
  text,
}: {
  title?: string;
  text: string;
  align?: 'left' | 'right';
}) {
  const [open, setOpen] = useState(false);
  const [coords, setCoords] = useState<{ top: number; left: number; width: number } | null>(null);
  const btnRef = useRef<HTMLButtonElement | null>(null);
  const popRef = useRef<HTMLDivElement | null>(null);

  const updatePosition = useCallback(() => {
    const btn = btnRef.current;
    if (!btn) return;
    const triggerRect = btn.getBoundingClientRect();
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    const margin = 12;
    const width = Math.min(245, vw - margin * 2);
    const left = Math.max(margin, Math.min(triggerRect.left, vw - width - margin));
    const popHeight = popRef.current?.offsetHeight || 72;
    let top = triggerRect.bottom + 8;
    if (top + popHeight > vh - margin) {
      top = Math.max(margin, triggerRect.top - popHeight - 8);
    }
    setCoords({ top, left, width });
  }, []);

  useLayoutEffect(() => {
    if (!open) {
      setCoords(null);
      return;
    }
    updatePosition();
  }, [open, updatePosition]);

  useEffect(() => {
    if (!open) return;
    let rafId = 0;
    const scheduleUpdate = () => {
      if (rafId) cancelAnimationFrame(rafId);
      rafId = requestAnimationFrame(updatePosition);
    };
    const onPointerDown = (e: PointerEvent) => {
      const target = e.target as Node;
      if (btnRef.current?.contains(target)) return;
      if (popRef.current?.contains(target)) return;
      setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    document.addEventListener('pointerdown', onPointerDown);
    document.addEventListener('keydown', onKey);
    window.addEventListener('resize', scheduleUpdate);
    window.addEventListener('scroll', scheduleUpdate, true);
    return () => {
      if (rafId) cancelAnimationFrame(rafId);
      document.removeEventListener('pointerdown', onPointerDown);
      document.removeEventListener('keydown', onKey);
      window.removeEventListener('resize', scheduleUpdate);
      window.removeEventListener('scroll', scheduleUpdate, true);
    };
  }, [open, updatePosition]);

  return (
    <span className="relative inline-flex items-center align-middle">
      <button
        ref={btnRef}
        type="button"
        onClick={(e) => {
          e.stopPropagation();
          setOpen((v) => !v);
        }}
        aria-label={title ? `Info: ${title}` : 'More info'}
        aria-expanded={open}
        className="grid h-[19px] w-[19px] cursor-pointer place-items-center rounded-full transition-opacity hover:opacity-80"
        style={{
          background: open ? 'var(--ink)' : 'var(--surface-2)',
          color: open ? 'var(--surface)' : 'var(--muted)',
          border: '1.5px solid var(--border-soft)',
        }}
      >
        <Info className="h-[11px] w-[11px]" strokeWidth={2.6} />
      </button>

      {open &&
        typeof document !== 'undefined' &&
        createPortal(
          <div
            ref={popRef}
            role="dialog"
            onClick={(e) => e.stopPropagation()}
            className="fixed z-[100] whitespace-normal break-words rounded-[11px] p-2.5 text-left text-[11.5px] font-normal leading-relaxed"
            style={{
              top: coords ? `${coords.top}px` : '-9999px',
              left: coords ? `${coords.left}px` : '-9999px',
              width: coords ? `${coords.width}px` : 'min(245px, calc(100vw - 24px))',
              visibility: coords ? 'visible' : 'hidden',
              background: 'var(--surface)',
              color: 'var(--ink)',
              border: '1.8px solid var(--border)',
              boxShadow: 'var(--shadow)',
            }}
          >
            {title && (
              <strong
                className="mb-0.5 block text-[11.5px] font-bold"
                style={{ color: 'var(--ink)' }}
              >
                {title}
              </strong>
            )}
            <span className="block whitespace-normal break-words" style={{ color: 'var(--muted)' }}>
              {text}
            </span>
          </div>,
          document.body
        )}
    </span>
  );
}
