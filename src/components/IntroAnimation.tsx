import React, { useEffect, useRef, useState } from 'react';

interface IntroAnimationProps {
  durationMs?: number;
  chimeEnabled?: boolean;
  onComplete: () => void;
}

const TRACK_START = 56;
const TRACK_SPAN = 246;

function easePull(t: number): number {
  if (t < 0.72) return Math.pow(t / 0.72, 1.06) * 0.76;
  const p = (t - 0.72) / 0.28;
  return 0.76 + (1 - Math.pow(1 - p, 2.3)) * 0.24;
}

function playCelebrationChime(enabled: boolean) {
  if (!enabled) return;
  try {
    const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    const now = ctx.currentTime;
    [523.25, 659.25, 783.99].forEach((freq, i) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq, now + i * 0.06);
      gain.gain.setValueAtTime(0.0001, now + i * 0.06);
      gain.gain.exponentialRampToValueAtTime(0.08, now + i * 0.06 + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + i * 0.06 + 0.36);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now + i * 0.06);
      osc.stop(now + i * 0.06 + 0.4);
    });
  } catch {
    // Ignore if blocked
  }
}

export function IntroAnimation({
  durationMs = 2200,
  chimeEnabled = false,
  onComplete,
}: IntroAnimationProps) {
  const [exiting, setExiting] = useState(false);
  const [active, setActive] = useState(false);
  const [celebrated, setCelebrated] = useState(false);
  const celebratedRef = useRef(false);
  const exitingRef = useRef(false);
  const rafRef = useRef<number | null>(null);
  const timerRef = useRef<number | null>(null);

  const thumbGroupRef = useRef<SVGGElement>(null);
  const sliderFillRef = useRef<SVGRectElement>(null);
  const livePctRef = useRef<SVGTextElement>(null);
  const thumbRingRef = useRef<SVGCircleElement>(null);
  const mascotWrapRef = useRef<SVGGElement>(null);
  const footLRef = useRef<SVGEllipseElement>(null);
  const footRRef = useRef<SVGEllipseElement>(null);
  const pullRopeRef = useRef<SVGPathElement>(null);

  const handleSkip = () => {
    if (exitingRef.current) return;
    exitingRef.current = true;
    if (rafRef.current) cancelAnimationFrame(rafRef.current);
    if (timerRef.current) window.clearTimeout(timerRef.current);
    setExiting(true);
    timerRef.current = window.setTimeout(() => {
      onComplete();
    }, 450);
  };

  useEffect(() => {
    celebratedRef.current = false;
    exitingRef.current = false;
    setActive(true);

    const startDelay = 300;
    const pullDuration = Math.max(950, durationMs - 760);
    const startTime = performance.now();

    const tick = (now: number) => {
      if (exitingRef.current) return;
      const elapsed = now - startTime;
      const rawT = elapsed < startDelay ? 0 : Math.min(1, (elapsed - startDelay) / pullDuration);
      const progress = easePull(rawT);
      const pct = Math.round(progress * 100);
      const thumbX = TRACK_START + progress * TRACK_SPAN;

      thumbGroupRef.current?.setAttribute('transform', `translate(${thumbX.toFixed(1)}, 121)`);
      if (livePctRef.current) livePctRef.current.textContent = `${pct}%`;

      const fillW = Math.max(18, thumbX - 47 + 15);
      sliderFillRef.current?.setAttribute('width', fillW.toFixed(1));

      if (!celebratedRef.current && progress >= 0.42) {
        sliderFillRef.current?.setAttribute('fill', 'var(--honey)');
        thumbRingRef.current?.setAttribute('stroke', 'var(--honey)');
        livePctRef.current?.setAttribute('fill', 'var(--honey)');
      }

      if (!celebratedRef.current && progress >= 0.75) {
        celebratedRef.current = true;
        setCelebrated(true);
        sliderFillRef.current?.setAttribute('fill', 'var(--sage)');
        thumbRingRef.current?.setAttribute('stroke', 'var(--sage)');
        livePctRef.current?.setAttribute('fill', 'var(--sage)');
        playCelebrationChime(chimeEnabled);
      }

      const mascotX = thumbX + 54;
      const isCeleb = celebratedRef.current;
      const stride = isCeleb ? 0 : Math.sin(progress * Math.PI * 11) * 5;
      const bob = isCeleb ? 0 : Math.abs(Math.sin(progress * Math.PI * 11)) * -2.8;
      const leanAngle = isCeleb ? 0 : -11;

      mascotWrapRef.current?.setAttribute(
        'transform',
        `translate(${mascotX.toFixed(1)}, ${(60 + bob).toFixed(1)}) rotate(${leanAngle} 35 80)`
      );
      footLRef.current?.setAttribute('cx', (25 + stride).toFixed(1));
      footRRef.current?.setAttribute('cx', (45 - stride).toFixed(1));

      const ropeStartX = thumbX + 16;
      const ropeEndX = isCeleb ? mascotX + 10 : mascotX + 6;
      const ropeEndY = isCeleb ? 124 : 114 + bob;
      const ropeMidX = (ropeStartX + ropeEndX) / 2;
      const ropeSag = isCeleb ? 132 : 119 + Math.abs(bob);
      pullRopeRef.current?.setAttribute(
        'd',
        `M${ropeStartX.toFixed(1)} 121 Q ${ropeMidX.toFixed(1)} ${ropeSag.toFixed(1)}, ${ropeEndX.toFixed(1)} ${ropeEndY.toFixed(1)}`
      );

      if (rawT < 1) {
        rafRef.current = requestAnimationFrame(tick);
      } else {
        timerRef.current = window.setTimeout(handleSkip, 440);
      }
    };

    rafRef.current = requestAnimationFrame(tick);

    return () => {
      if (rafRef.current) cancelAnimationFrame(rafRef.current);
      if (timerRef.current) window.clearTimeout(timerRef.current);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [durationMs, chimeEnabled]);

  return (
    <div
      role="button"
      tabIndex={0}
      aria-label="Tap anywhere to skip intro"
      onClick={handleSkip}
      onKeyDown={(e) => {
        if (e.key === 'Enter' || e.key === ' ' || e.key === 'Escape') handleSkip();
      }}
      className={`intro-stage ${active ? 'stage-active' : ''} ${exiting ? 'is-exiting' : ''}`}
    >
      {/* Floating Delicate 2D Campus Doodles */}
      <div className="pointer-events-none absolute inset-0 overflow-hidden" aria-hidden="true">
        <svg
          className="doodle-float absolute left-[6%] top-[10%] w-12 opacity-55 sm:left-[12%] sm:w-14"
          style={{ '--bob-dur': '4.6s', '--r-from': '-8deg', '--r-to': '-2deg' } as React.CSSProperties}
          viewBox="0 0 64 48"
          fill="none"
        >
          <path
            className="sketch-stroke draw-doodle"
            style={{ '--len': 160, '--delay': '0.2s' } as React.CSSProperties}
            d="M6 26 L56 8 L38 40 L28 28 L6 26 Z M28 28 L56 8"
            stroke="var(--ink-soft)"
            strokeWidth="1.8"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
          <path
            className="sketch-stroke draw-doodle"
            style={{ '--len': 40, '--delay': '0.45s' } as React.CSSProperties}
            d="M12 36 C 18 39, 22 36, 26 32"
            stroke="var(--sage)"
            strokeWidth="1.5"
            strokeDasharray="3 3"
            strokeLinecap="round"
          />
        </svg>

        <svg
          className="doodle-float absolute right-[8%] top-[12%] w-11 opacity-65 sm:right-[14%] sm:w-12"
          style={{ '--bob-dur': '3.9s', '--r-from': '4deg', '--r-to': '-3deg' } as React.CSSProperties}
          viewBox="0 0 56 56"
          fill="none"
        >
          <path
            className="sketch-stroke draw-doodle"
            style={{ '--len': 80, '--delay': '0.3s' } as React.CSSProperties}
            d="M28 6 Q29 22 44 23 Q29 24 28 40 Q27 24 12 23 Q27 22 28 6 Z"
            stroke="var(--honey)"
            strokeWidth="1.8"
            strokeLinejoin="round"
          />
          <path
            className="sketch-stroke draw-doodle"
            style={{ '--len': 36, '--delay': '0.55s' } as React.CSSProperties}
            d="M44 36 Q44.5 42 50 42.5 Q44.5 43 44 49 Q43.5 43 38 42.5 Q43.5 42 44 36 Z"
            stroke="var(--sage)"
            strokeWidth="1.5"
            strokeLinejoin="round"
          />
        </svg>

        <svg
          className="doodle-float absolute bottom-[12%] left-[7%] w-12 opacity-50 sm:left-[13%] sm:w-14"
          style={{ '--bob-dur': '5s', '--r-from': '-3deg', '--r-to': '3deg' } as React.CSSProperties}
          viewBox="0 0 64 60"
          fill="none"
        >
          <path
            className="sketch-stroke draw-doodle"
            style={{ '--len': 120, '--delay': '0.36s' } as React.CSSProperties}
            d="M14 24 H42 V44 C42 49 38 52 28 52 C18 52 14 49 14 44 Z M42 29 H47 C51 29 51 39 47 39 H42"
            stroke="var(--ink-soft)"
            strokeWidth="1.8"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
          <path
            className="sketch-stroke draw-doodle"
            style={{ '--len': 34, '--delay': '0.55s' } as React.CSSProperties}
            d="M22 18 Q20 14 23 10 M31 18 Q29 14 32 10"
            stroke="var(--terra)"
            strokeWidth="1.6"
            strokeLinecap="round"
          />
        </svg>

        <svg
          className="doodle-float absolute bottom-[14%] right-[8%] w-14 opacity-50 sm:right-[14%]"
          style={{ '--bob-dur': '4.3s', '--r-from': '2deg', '--r-to': '-4deg' } as React.CSSProperties}
          viewBox="0 0 68 56"
          fill="none"
        >
          <circle
            className="sketch-stroke draw-doodle"
            style={{ '--len': 90, '--delay': '0.4s' } as React.CSSProperties}
            cx="26"
            cy="24"
            r="13"
            stroke="var(--sage)"
            strokeWidth="1.7"
          />
          <path
            className="sketch-stroke draw-doodle"
            style={{ '--len': 32, '--delay': '0.58s' } as React.CSSProperties}
            d="M20 24.5 L24.5 29 L33 19.5"
            stroke="var(--sage)"
            strokeWidth="2"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
          <path
            className="sketch-stroke draw-doodle"
            style={{ '--len': 70, '--delay': '0.48s' } as React.CSSProperties}
            d="M18 46 H58 M24 46 V41 M32 46 V43 M40 46 V40 M48 46 V43 M56 46 V41"
            stroke="var(--ink-muted)"
            strokeWidth="1.5"
            strokeLinecap="round"
          />
        </svg>

        <svg
          className="doodle-float absolute left-[22%] top-[24%] hidden w-10 opacity-40 sm:block"
          style={{ '--bob-dur': '4.8s', '--r-from': '0deg', '--r-to': '6deg' } as React.CSSProperties}
          viewBox="0 0 48 32"
          fill="none"
        >
          <path
            className="sketch-stroke draw-doodle"
            style={{ '--len': 95, '--delay': '0.42s' } as React.CSSProperties}
            d="M4 22 C12 22, 16 6, 22 6 C28 6, 26 24, 18 22 C12 20, 26 10, 44 12"
            stroke="var(--terra)"
            strokeWidth="1.6"
            strokeLinecap="round"
          />
        </svg>
      </div>

      {/* Centerpiece */}
      <div
        className={`relative z-10 flex w-full max-w-[490px] flex-col items-center ${
          celebrated ? 'stage-pop' : ''
        }`}
      >
        <div
          className="font-hand mb-[-6px] text-lg tracking-wide opacity-75 sm:text-xl"
          style={{ color: 'var(--ink-soft)' }}
        >
          Smart · Offline-First
        </div>

        <div className="calligraphy-wrap">
          <div className="calligraphy-word">Attendance</div>
          <svg className="pen-nib-runner" viewBox="0 0 32 32" fill="none">
            <path
              d="M5 27 L12 12 L24 5 L27 8 L20 20 L5 27 Z"
              fill="var(--honey)"
              stroke="var(--ink)"
              strokeWidth="1.8"
              strokeLinejoin="round"
            />
            <line
              x1="5"
              y1="27"
              x2="15"
              y2="17"
              stroke="var(--ink)"
              strokeWidth="1.5"
              strokeLinecap="round"
            />
            <circle cx="16.2" cy="15.8" r="1.6" fill="var(--ink)" />
          </svg>
        </div>

        <svg viewBox="0 0 360 32" className="-mt-2 mb-4 w-[82%] max-w-[330px] overflow-visible" fill="none">
          <path
            className="sketch-stroke draw-flourish"
            style={{ '--len': 370 } as React.CSSProperties}
            d="M16 14 C 95 28, 232 24, 322 10 C 338 8, 344 16, 332 20 C 318 24, 294 14, 260 15"
            stroke="var(--sage)"
            strokeWidth="2.6"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </svg>

        <div className="w-full px-1">
          <svg viewBox="0 0 460 178" className="h-auto w-full overflow-visible" fill="none">
            <path
              d="M22 146 Q 125 148, 230 146 T 438 146"
              stroke="var(--border-sketch)"
              strokeWidth="2"
              strokeLinecap="round"
            />

            {/* 75% Flag */}
            <g transform="translate(241, 146)">
              <line
                x1="0"
                y1="-102"
                x2="0"
                y2="0"
                stroke="var(--ink-muted)"
                strokeWidth="1.8"
                strokeDasharray="4 4"
                opacity="0.65"
              />
              <g transform="translate(0, -102)" className={celebrated ? 'flag-pop' : ''}>
                <circle cx="0" cy="-2" r="2.2" fill="var(--ink-soft)" />
                <path
                  d="M0 0 C 14 -3, 28 3, 42 -1 L36 12 L42 23 C 28 26, 14 21, 0 23 Z"
                  fill={celebrated ? 'var(--sage-soft)' : 'var(--honey-soft)'}
                  stroke={celebrated ? 'var(--sage)' : 'var(--honey)'}
                  strokeWidth="1.8"
                  strokeLinejoin="round"
                />
                <text
                  x="19"
                  y="16"
                  textAnchor="middle"
                  className="font-hand"
                  fontSize="16"
                  fontWeight="700"
                  fill={celebrated ? 'var(--sage)' : 'var(--ink-soft)'}
                >
                  75%
                </text>
              </g>
            </g>

            {/* Track */}
            <rect
              x="44"
              y="110"
              width="264"
              height="22"
              rx="11"
              fill="var(--surface-pill)"
              stroke="var(--border-sketch)"
              strokeWidth="1.4"
            />
            <rect
              x="46"
              y="112"
              width="260"
              height="18"
              rx="9"
              fill="none"
              stroke="var(--ink-muted)"
              strokeWidth="0.9"
              opacity="0.28"
              strokeDasharray="8 4"
            />
            <rect ref={sliderFillRef} x="47" y="113" width="18" height="16" rx="8" fill="var(--terra)" />

            <path
              ref={pullRopeRef}
              d="M68 121 Q 96 124, 122 114"
              stroke="var(--ink)"
              strokeWidth="2.2"
              strokeLinecap="round"
              opacity="0.72"
            />

            {/* Burst */}
            <g transform="translate(241, 121)" className={celebrated ? 'celebrate' : ''}>
              <circle className="burst-ring burst-el" cx="0" cy="0" r="8" stroke="var(--sage-bright)" fill="none" />
              <line className="burst-ray burst-el" style={{ '--tx': '0px', '--ty': '-44px', '--d': '0s' } as React.CSSProperties} x1="0" y1="-10" x2="0" y2="-24" stroke="var(--honey)" strokeWidth="2.8" strokeLinecap="round" />
              <line className="burst-ray burst-el" style={{ '--tx': '-30px', '--ty': '-30px', '--d': '0.02s' } as React.CSSProperties} x1="-7" y1="-7" x2="-17" y2="-17" stroke="var(--sage-bright)" strokeWidth="2.8" strokeLinecap="round" />
              <line className="burst-ray burst-el" style={{ '--tx': '30px', '--ty': '-30px', '--d': '0.02s' } as React.CSSProperties} x1="7" y1="-7" x2="17" y2="-17" stroke="var(--sage-bright)" strokeWidth="2.8" strokeLinecap="round" />
              <line className="burst-ray burst-el" style={{ '--tx': '-42px', '--ty': '0px', '--d': '0.04s' } as React.CSSProperties} x1="-10" y1="0" x2="-24" y2="0" stroke="var(--honey)" strokeWidth="2.6" strokeLinecap="round" />
              <line className="burst-ray burst-el" style={{ '--tx': '42px', '--ty': '0px', '--d': '0.04s' } as React.CSSProperties} x1="10" y1="0" x2="24" y2="0" stroke="var(--honey)" strokeWidth="2.6" strokeLinecap="round" />
              <line className="burst-ray burst-el" style={{ '--tx': '-24px', '--ty': '24px', '--d': '0.06s' } as React.CSSProperties} x1="-7" y1="7" x2="-15" y2="15" stroke="var(--terra)" strokeWidth="2.4" strokeLinecap="round" />
              <line className="burst-ray burst-el" style={{ '--tx': '24px', '--ty': '24px', '--d': '0.06s' } as React.CSSProperties} x1="7" y1="7" x2="15" y2="15" stroke="var(--terra)" strokeWidth="2.4" strokeLinecap="round" />
              <circle className="burst-conf burst-el" style={{ '--tx': '-38px', '--ty': '-46px', '--d': '0.04s' } as React.CSSProperties} cx="0" cy="0" r="3.6" fill="var(--sage-bright)" />
              <circle className="burst-conf burst-el" style={{ '--tx': '40px', '--ty': '-42px', '--d': '0.06s' } as React.CSSProperties} cx="0" cy="0" r="3.4" fill="var(--honey)" />
              <circle className="burst-conf burst-el" style={{ '--tx': '6px', '--ty': '-56px', '--d': '0.02s' } as React.CSSProperties} cx="0" cy="0" r="3" fill="var(--terra)" />
              <polygon className="burst-conf burst-el" style={{ '--tx': '-52px', '--ty': '-20px', '--d': '0.07s' } as React.CSSProperties} points="0,-5 4.5,3.5 -4.5,3.5" fill="var(--honey)" />
              <polygon className="burst-conf burst-el" style={{ '--tx': '54px', '--ty': '-16px', '--d': '0.05s' } as React.CSSProperties} points="0,-5 4.5,3.5 -4.5,3.5" fill="var(--sage)" />
              <rect className="burst-conf burst-el" style={{ '--tx': '-18px', '--ty': '-54px', '--d': '0.08s' } as React.CSSProperties} x="-3" y="-3" width="6" height="6" rx="1.5" fill="var(--terra)" />
            </g>

            {/* Thumb */}
            <g ref={thumbGroupRef} transform="translate(56, 121)">
              <text
                ref={livePctRef}
                x="0"
                y="-26"
                textAnchor="middle"
                fontSize="14"
                fontWeight="700"
                className="tabular"
                fill="var(--terra)"
              >
                0%
              </text>
              <circle
                ref={thumbRingRef}
                cx="0"
                cy="0"
                r="16.5"
                fill="var(--cream)"
                stroke="var(--terra)"
                strokeWidth="3.2"
              />
              {!celebrated && <circle cx="0" cy="0" r="4" fill="var(--terra)" />}
              <g opacity={celebrated ? 1 : 0} className={celebrated ? 'p-pop' : ''}>
                <text x="-1" y="5.5" textAnchor="middle" fontSize="15" fontWeight="800" fill="var(--sage)">
                  P
                </text>
                <path
                  d="M5 -7 L7.5 -4.5 L12 -9.5"
                  stroke="var(--sage-bright)"
                  strokeWidth="2"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
              </g>
            </g>

            {/* Mascot */}
            <g
              ref={mascotWrapRef}
              className={celebrated ? 'is-celebrating' : 'is-pulling'}
              transform="translate(110, 60)"
            >
              <g className={celebrated ? 'mascot-jump' : ''}>
                <g className="sweat-tick mascot-effort">
                  <path d="M52 14 C56 10, 60 12, 57 17 C54 19, 50 17, 52 14 Z" fill="var(--honey)" />
                  <line x1="60" y1="26" x2="68" y2="23" stroke="var(--ink-muted)" strokeWidth="1.8" strokeLinecap="round" />
                  <line x1="62" y1="32" x2="70" y2="33" stroke="var(--ink-muted)" strokeWidth="1.6" strokeLinecap="round" />
                </g>

                <path
                  d="M22 48 C16 52, 15 68, 19 74 C24 77, 46 77, 51 74 C55 68, 54 52, 48 48 Z"
                  fill="var(--mascot-hoodie)"
                  stroke="var(--ink)"
                  strokeWidth="2.4"
                  strokeLinejoin="round"
                />
                <path
                  d="M20 45 C28 50, 42 50, 50 45 C52 48, 51 54, 48 55 C40 58, 28 58, 21 54 Z"
                  fill="var(--mascot-scarf)"
                  stroke="var(--ink)"
                  strokeWidth="2"
                  strokeLinejoin="round"
                />
                <path
                  d="M47 51 C56 52, 62 56, 64 62 C59 63, 52 60, 46 56 Z"
                  fill="var(--mascot-scarf)"
                  stroke="var(--ink)"
                  strokeWidth="1.9"
                  strokeLinejoin="round"
                />
                <path
                  d="M32 10 C30 2, 39 1, 38 9 C42 4, 47 7, 43 13"
                  fill="none"
                  stroke="var(--ink)"
                  strokeWidth="2.3"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
                <ellipse
                  cx="35"
                  cy="29"
                  rx="20"
                  ry="18.5"
                  fill="var(--mascot-skin)"
                  stroke="var(--ink)"
                  strokeWidth="2.4"
                />
                <ellipse cx="22" cy="34" rx="4.2" ry="2.6" fill="var(--blush)" opacity="0.65" />
                <ellipse cx="46" cy="34" rx="4.2" ry="2.6" fill="var(--blush)" opacity="0.65" />

                <g opacity={celebrated ? 0 : 1}>
                  <path d="M23 22 L30 24.5" stroke="var(--ink)" strokeWidth="2" strokeLinecap="round" />
                  <path d="M46 22 L39 24.5" stroke="var(--ink)" strokeWidth="2" strokeLinecap="round" />
                  <circle cx="27" cy="28" r="2.2" fill="var(--ink)" />
                  <circle cx="42" cy="28" r="2.2" fill="var(--ink)" />
                  <path d="M30 37 Q34.5 34.5 39 37" stroke="var(--ink)" strokeWidth="2" strokeLinecap="round" />
                </g>

                <g opacity={celebrated ? 1 : 0}>
                  <path d="M22.5 29 Q26.8 23.5 31 29" stroke="var(--ink)" strokeWidth="2.4" strokeLinecap="round" fill="none" />
                  <path d="M38 29 Q42.2 23.5 46.5 29" stroke="var(--ink)" strokeWidth="2.4" strokeLinecap="round" fill="none" />
                  <path
                    d="M28.5 34.5 Q34.5 43.5 40.5 34.5"
                    stroke="var(--ink)"
                    strokeWidth="2.2"
                    strokeLinecap="round"
                    fill="var(--terra)"
                    fillOpacity="0.28"
                  />
                </g>

                <g opacity={celebrated ? 0 : 1}>
                  <path d="M20 55 L4 54" stroke="var(--ink)" strokeWidth="5.2" strokeLinecap="round" />
                  <path d="M20 55 L4 54" stroke="var(--mascot-hoodie)" strokeWidth="2.4" strokeLinecap="round" />
                  <circle cx="3.5" cy="54" r="3.6" fill="var(--mascot-skin)" stroke="var(--ink)" strokeWidth="2" />
                </g>

                <g opacity={celebrated ? 1 : 0}>
                  <path d="M20 54 L6 36" stroke="var(--ink)" strokeWidth="5.2" strokeLinecap="round" />
                  <path d="M20 54 L6 36" stroke="var(--mascot-hoodie)" strokeWidth="2.4" strokeLinecap="round" />
                  <circle cx="5.5" cy="35" r="3.6" fill="var(--mascot-skin)" stroke="var(--ink)" strokeWidth="2" />
                  <path d="M50 54 L64 36" stroke="var(--ink)" strokeWidth="5.2" strokeLinecap="round" />
                  <path d="M50 54 L64 36" stroke="var(--mascot-hoodie)" strokeWidth="2.4" strokeLinecap="round" />
                  <circle cx="64.5" cy="35" r="3.6" fill="var(--mascot-skin)" stroke="var(--ink)" strokeWidth="2" />
                </g>

                <ellipse ref={footLRef} cx="25" cy="81" rx="6.5" ry="4" fill="var(--ink)" />
                <ellipse ref={footRRef} cx="45" cy="81" rx="6.5" ry="4" fill="var(--ink)" />

                <g className="mascot-effort" opacity="0.55">
                  <circle cx="56" cy="83" r="2.2" fill="var(--ink-muted)" />
                  <circle cx="62" cy="80" r="1.5" fill="var(--ink-muted)" />
                </g>
              </g>
            </g>
          </svg>
        </div>

        <div className="mt-2 text-xs font-medium tracking-wide opacity-65" style={{ color: 'var(--ink-muted)' }}>
          Tap anywhere to skip
        </div>
      </div>
    </div>
  );
}
