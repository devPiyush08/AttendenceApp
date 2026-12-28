import React, { useEffect, useState } from 'react';
import { Navigate } from 'react-router-dom';
import { Check, Moon, Sun, CalendarDays, Flame, Target, Download, ArrowRight, ArrowLeft, Star, ExternalLink } from 'lucide-react';
import { collection, getDocs, orderBy, query } from 'firebase/firestore';
import { useAuth } from '../contexts/AuthContext';
import { useTheme } from '../contexts/ThemeContext';
import { useToast } from '../contexts/ToastContext';
import { db } from '../lib/firebase';
import { isAppPlatform } from '../lib/platform';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '../components/ui/dialog';

/** Set this URL once the Android APK or Play Store listing is live. */
const APP_DOWNLOAD_URL = 'https://github.com/devPiyush08/AttendenceApp/releases/latest/download/attendance-release.apk';
/** Live Version 1 URL. */
const V1_URL = 'https://attendence-app-v1.vercel.app';

interface PublicReview {
  id: string;
  rating: number;
  message?: string;
  displayName?: string;
  createdAt?: string;
}

function ReviewsSection() {
  const [reviews, setReviews] = useState<PublicReview[]>([]);
  const [modalOpen, setModalOpen] = useState(false);

  useEffect(() => {
    getDocs(query(collection(db, 'reviews'), orderBy('createdAt', 'desc')))
      .then((snap) => {
        const list: PublicReview[] = snap.docs
          .map((d) => {
            const data = d.data() as Partial<PublicReview>;
            return {
              id: d.id,
              rating: typeof data.rating === 'number' ? data.rating : 0,
              message: typeof data.message === 'string' ? data.message : '',
              displayName:
                typeof data.displayName === 'string' && data.displayName.trim()
                  ? data.displayName.trim()
                  : 'Student',
              createdAt: typeof data.createdAt === 'string' ? data.createdAt : '',
            };
          })
          .filter((r) => r.rating >= 1 && r.rating <= 5);
        setReviews(list);
      })
      .catch(() => {
        // Offline or permission error: keep compact header row cleanly
      });
  }, []);

  const avgValue =
    reviews.length > 0
      ? reviews.reduce((sum, r) => sum + r.rating, 0) / reviews.length
      : 0;
  const avgRating = reviews.length > 0 ? avgValue.toFixed(1) : null;
  const filledStars = Math.round(avgValue);
  const distribution = [5, 4, 3, 2, 1].map((star) => {
    const count = reviews.filter((r) => r.rating === star).length;
    const pct = reviews.length > 0 ? (count / reviews.length) * 100 : 0;
    return { star, count, pct };
  });
  const previewReviews = reviews.slice(0, 3);

  const renderCard = (review: PublicReview, inModal = false) => (
    <article
      key={review.id}
      className={inModal ? 'flex flex-col gap-2 rounded-[12px] p-4' : 'sk-card flex flex-col gap-2 p-5'}
      style={
        inModal
          ? {
              background: 'var(--surface-2)',
              border: '1.5px solid var(--border)',
              boxShadow: 'var(--shadow-sm)',
            }
          : undefined
      }
    >
      <div className="flex items-center justify-between gap-2">
        <span className="serif truncate text-[14.5px] font-bold" style={{ color: 'var(--ink)' }}>
          {review.displayName || 'Student'}
        </span>
        <span className="inline-flex shrink-0 items-center gap-0.5" aria-label={`${review.rating} out of 5 stars`}>
          {[1, 2, 3, 4, 5].map((n) => (
            <Star
              key={n}
              className="h-3.5 w-3.5"
              style={{
                color: n <= review.rating ? 'var(--honey)' : 'var(--border-soft)',
                fill: n <= review.rating ? 'var(--honey)' : 'transparent',
              }}
            />
          ))}
        </span>
      </div>
      {review.message ? (
        <p className="text-[13px] leading-relaxed" style={{ color: 'var(--muted)' }}>
          {review.message}
        </p>
      ) : (
        <p className="text-[12px] italic" style={{ color: 'var(--muted)' }}>
          Rated {review.rating}/5
        </p>
      )}
    </article>
  );

  return (
    <section className="flex flex-col gap-4 pt-1">
      <div className="sk-card p-4 sm:p-5">
        <div className="grid grid-cols-1 items-center gap-5 md:grid-cols-[auto_1fr_auto] md:gap-7">
          {/* Left column: Score */}
          <div className="flex flex-col items-start gap-1">
            <h2 className="serif text-[16px] font-bold leading-none" style={{ color: 'var(--ink)' }}>
              Reviews
            </h2>
            <div className="serif tabular mt-1 text-[34px] font-bold leading-none" style={{ color: 'var(--ink)' }}>
              {avgRating ?? '—'}
            </div>
            <div className="flex items-center gap-0.5" aria-label={avgRating ? `${avgRating} out of 5 stars` : 'No ratings yet'}>
              {[1, 2, 3, 4, 5].map((n) => (
                <Star
                  key={n}
                  className="h-3.5 w-3.5"
                  style={{
                    color: n <= filledStars ? 'var(--honey)' : 'var(--border-soft)',
                    fill: n <= filledStars ? 'var(--honey)' : 'transparent',
                  }}
                />
              ))}
            </div>
            <span className="tabular text-[11.5px] font-semibold" style={{ color: 'var(--muted)' }}>
              {reviews.length === 0
                ? 'No reviews yet'
                : `${reviews.length} ${reviews.length === 1 ? 'review' : 'reviews'}`}
            </span>
          </div>

          {/* Middle column: 5★–1★ Distribution Bars */}
          <div className="flex min-w-0 flex-col gap-1.5">
            {distribution.map(({ star, count, pct }) => (
              <div key={star} className="flex items-center gap-2 text-[11px] font-bold">
                <span className="tabular w-[22px] shrink-0 text-right" style={{ color: 'var(--muted)' }}>
                  {star}★
                </span>
                <div
                  className="h-[8px] flex-1 overflow-hidden rounded-full"
                  style={{
                    background: 'var(--surface-2)',
                    border: '1px solid var(--border-soft)',
                  }}
                >
                  <div
                    className="h-full rounded-full transition-all duration-300"
                    style={{
                      width: `${pct}%`,
                      background: 'var(--honey)',
                    }}
                  />
                </div>
                <span className="tabular w-[18px] shrink-0 text-right" style={{ color: 'var(--muted)' }}>
                  {count}
                </span>
              </div>
            ))}
          </div>

          {/* Right column: Read-only hint */}
          <div className="flex flex-col items-start gap-1.5 md:items-end">
            <span className="text-[12px] font-medium md:text-right" style={{ color: 'var(--muted)' }}>
              Rate us from Profile after signing in
            </span>
            {reviews.length > 3 && (
              <button
                type="button"
                onClick={() => setModalOpen(true)}
                className="cursor-pointer border-0 bg-transparent px-0 text-[12px] font-bold"
                style={{ color: 'var(--sage-d)' }}
              >
                View more
              </button>
            )}
          </div>
        </div>
      </div>

      {reviews.length > 0 && (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-3 md:gap-5">
          {previewReviews.map((r) => renderCard(r, false))}
        </div>
      )}

      <Dialog open={modalOpen} onOpenChange={setModalOpen}>
        <DialogContent className="sm:max-w-[520px]">
          <DialogHeader>
            <DialogTitle className="serif text-[20px]">All Reviews</DialogTitle>
            <DialogDescription>
              {avgRating
                ? `Average ★ ${avgRating} from ${reviews.length} ${reviews.length === 1 ? 'review' : 'reviews'}`
                : 'Student feedback'}
            </DialogDescription>
          </DialogHeader>
          <div className="mt-2 flex max-h-[60vh] flex-col gap-2.5 overflow-y-auto pr-1">
            {reviews.map((r) => renderCard(r, true))}
          </div>
        </DialogContent>
      </Dialog>
    </section>
  );
}

type HmCell = 'complete' | 'partial' | 'missed' | 'holiday' | 'free' | 'empty';

const PREVIEW_ROWS = [
  { name: 'Algorithms', time: '9:00 AM', pct: '86%', status: 'P' as const, label: 'Present' },
  { name: 'Operating Systems', time: '11:00 AM', pct: '74%', status: 'A' as const, label: 'Absent' },
  { name: 'Database Lab', time: '2:00 PM', pct: '92%', status: 'U' as const, label: 'Pending' },
];

const DAY_RAIL_LABELS = ['Mon', '', 'Wed', '', 'Fri', '', ''];

const HEATMAP_STYLES: Record<
  Exclude<HmCell, 'empty'>,
  { bg: string; border: string; label: string }
> = {
  complete: { bg: 'var(--hm-complete)', border: 'var(--border)', label: 'Done' },
  partial: { bg: 'var(--hm-partial)', border: 'var(--border)', label: 'Partial' },
  missed: { bg: 'var(--hm-missed)', border: 'var(--border)', label: 'Pending' },
  holiday: { bg: 'var(--hm-holiday)', border: 'var(--hm-holiday-border)', label: 'Holiday' },
  free: { bg: 'var(--hm-free)', border: 'var(--border-soft)', label: 'No classes' },
};

// Deterministic realistic 12-month sample mirroring Dashboard's LeetCode-style heatmap
const MONTH_META = [
  { label: 'Jan', weeks: 5, firstPad: 2, lastKeep: 5 },
  { label: 'Feb', weeks: 4, firstPad: 0, lastKeep: 7 },
  { label: 'Mar', weeks: 5, firstPad: 0, lastKeep: 3 },
  { label: 'Apr', weeks: 5, firstPad: 2, lastKeep: 4 },
  { label: 'May', weeks: 5, firstPad: 4, lastKeep: 5 },
  { label: 'Jun', weeks: 4, firstPad: 0, lastKeep: 7 },
  { label: 'Jul', weeks: 5, firstPad: 1, lastKeep: 5 },
  { label: 'Aug', weeks: 5, firstPad: 4, lastKeep: 6 },
  { label: 'Sep', weeks: 5, firstPad: 0, lastKeep: 2 },
  { label: 'Oct', weeks: 5, firstPad: 2, lastKeep: 5 },
  { label: 'Nov', weeks: 4, firstPad: 0, lastKeep: 7 },
  { label: 'Dec', weeks: 4, firstPad: 1, lastKeep: 5 },
];

const SAMPLE_MONTHS = MONTH_META.map((m, mIdx) => {
  const weeks: HmCell[][] = [];
  for (let w = 0; w < m.weeks; w++) {
    const col: HmCell[] = [];
    for (let d = 0; d < 7; d++) {
      if ((w === 0 && d < m.firstPad) || (w === m.weeks - 1 && d >= m.lastKeep)) {
        col.push('empty');
        continue;
      }
      if (d === 5 || d === 6) {
        col.push('holiday');
        continue;
      }
      const seed = (mIdx * 31 + w * 13 + d * 7) % 19;
      if (seed === 0 || seed === 11) col.push('missed');
      else if (seed === 3 || seed === 9 || seed === 16) col.push('partial');
      else if (seed === 2 || seed === 5 || seed === 6 || seed === 12 || seed === 15 || seed === 18) col.push('free');
      else if (seed === 14) col.push('holiday');
      else col.push('complete');
    }
    weeks.push(col);
  }
  return { label: m.label, key: m.label, weeks };
});

const HIGHLIGHTS = [
  {
    tag: '01',
    icon: Target,
    title: 'Exact target math',
    body: 'See how many classes you can skip or need to stay above your goal percentage.',
  },
  {
    tag: '02',
    icon: CalendarDays,
    title: 'Schedule & holidays',
    body: 'Organize regular lectures, extra classes, labs, tasks, and weekly holidays together.',
  },
  {
    tag: '03',
    icon: Flame,
    title: 'Full year history',
    body: 'Review streaks across month-by-month heatmaps and export CSV or JSON anytime.',
  },
];

function BrandLogo({ size = 32 }: { size?: number }) {
  return (
    <span
      className="grid shrink-0 place-items-center rounded-[9px]"
      style={{
        width: size,
        height: size,
        background: 'var(--sage-d)',
        color: 'var(--cream)',
        border: '1.8px solid var(--border)',
        boxShadow: 'var(--shadow-sm)',
      }}
      aria-hidden="true"
    >
      <Check className="h-[52%] w-[52%]" strokeWidth={3} />
    </span>
  );
}

function GoogleMark() {
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" aria-hidden="true" className="shrink-0">
      <path
        fill="#4285F4"
        d="M23.74 12.27c0-.79-.07-1.54-.19-2.27H12v4.51h6.6c-.29 1.48-1.14 2.73-2.4 3.58v3h3.86c2.26-2.09 3.68-5.17 3.68-8.82z"
      />
      <path
        fill="#34A853"
        d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.86-3c-1.08.72-2.45 1.16-4.07 1.16-3.13 0-5.78-2.11-6.73-4.96H1.29v3.09C3.26 21.3 7.31 24 12 24z"
      />
      <path
        fill="#FBBC05"
        d="M5.27 14.29c-.25-.72-.38-1.49-.38-2.29s.14-1.57.38-2.29V6.62H1.29C.47 8.24 0 10.06 0 12s.47 3.76 1.29 5.38l3.98-3.09z"
      />
      <path
        fill="#EA4335"
        d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C17.95 1.19 15.24 0 12 0 7.31 0 3.26 2.7 1.29 6.62l3.98 3.09c.95-2.85 3.6-4.96 6.73-4.96z"
      />
    </svg>
  );
}

interface LoginViewProps {
  signingIn: boolean;
  authError: string | null;
  signInWithGoogle: () => void;
  theme: string;
  toggleTheme: () => void;
  onBack?: () => void;
}

/** Clean full-bleed 50/50 split login screen matching the reference mockup. */
function AppLogin({ signingIn, authError, signInWithGoogle, theme, toggleTheme, onBack }: LoginViewProps) {
  const isDark = theme === 'dark';
  const cardBg = isDark ? '#22221F' : '#FBF8F1';
  const cardBorder = isDark ? '#4E4D47' : '#2B2A24';
  const cardInk = isDark ? '#EDE7DC' : '#2B2A24';
  const cardMuted = isDark ? '#A6A196' : '#6E685C';
  const cardRule = isDark ? '#3A3A35' : '#E5DEC9';
  const cardShadow = isDark ? '5px 5px 0 rgba(0, 0, 0, 0.45)' : '5px 5px 0 rgba(16, 26, 20, 0.35)';
  const ringR = 24;
  const ringC = 2 * Math.PI * ringR;
  const previewPct = 82;

  return (
    <div className="grid min-h-[100dvh] w-full grid-cols-1 lg:grid-cols-2">
      {/* Left 50%: Default creamy dotted paper — centered auth */}
      <section
        className="flex min-h-[100dvh] flex-col px-6 py-6 sm:px-10 sm:py-8 lg:px-12"
        style={{
          backgroundColor: 'var(--paper)',
          backgroundImage: 'radial-gradient(var(--dot-color) 1.2px, transparent 1.2px)',
          backgroundSize: '18px 18px',
          color: 'var(--ink)',
        }}
      >
        {/* Top Row: Brand mark on left, Back pill on far right */}
        <div className="flex items-center justify-between gap-4">
          <div className="flex shrink-0 items-center gap-2.5 whitespace-nowrap">
            <span
              className="grid h-8 w-8 shrink-0 place-items-center rounded-[9px]"
              style={{
                background: 'var(--sage-d)',
                color: 'var(--cream)',
                border: '1.8px solid var(--border)',
                boxShadow: '2px 2px 0 var(--border)',
              }}
              aria-hidden="true"
            >
              <Check className="h-[17px] w-[17px]" strokeWidth={3} />
            </span>
            <span className="serif text-[20px] font-bold tracking-tight" style={{ color: 'var(--ink)' }}>
              Attendance
            </span>
          </div>

          {onBack && (
            <button
              type="button"
              onClick={onBack}
              className="inline-flex h-8 shrink-0 cursor-pointer items-center gap-1.5 rounded-full px-3.5 text-[12.5px] font-bold transition-transform active:translate-x-[1px] active:translate-y-[1px]"
              style={{
                background: 'var(--surface)',
                color: 'var(--ink)',
                border: '1.6px solid var(--border)',
                boxShadow: '2px 2px 0 var(--border)',
              }}
            >
              <ArrowLeft className="h-[14px] w-[14px]" />
              Back
            </button>
          )}
        </div>

        {/* Centered Auth Form */}
        <div className="mx-auto flex w-full max-w-[380px] flex-1 flex-col items-center justify-center py-10 text-center">
          <h1
            className="serif text-[34px] font-bold leading-[1.08] tracking-tight sm:text-[39px]"
            style={{ color: 'var(--ink)' }}
          >
            Sign in to Attendance
          </h1>
          <p className="mt-2.5 text-[15.5px] leading-relaxed" style={{ color: 'var(--muted)' }}>
            Pick up right where you left off.
          </p>

          {authError && (
            <div
              role="alert"
              className="mt-5 w-full rounded-[12px] px-4 py-3 text-left text-[13px] font-semibold leading-snug"
              style={{
                background: 'var(--terra-bg)',
                color: 'var(--terra)',
                border: '1.8px solid var(--terra)',
                boxShadow: '2px 2px 0 var(--terra)',
              }}
            >
              {authError}
            </div>
          )}

          <button
            type="button"
            onClick={signInWithGoogle}
            disabled={signingIn}
            className="mt-7 flex h-12 w-full cursor-pointer items-center justify-center gap-3 rounded-[12px] px-5 text-[14.5px] font-bold whitespace-nowrap transition-transform active:translate-x-[1px] active:translate-y-[1px] disabled:opacity-60"
            style={{
              background: isDark ? '#282824' : '#FFFFFF',
              color: isDark ? '#EDE7DC' : '#2B2A24',
              border: isDark ? '1.8px solid #595851' : '1.8px solid #2B2A24',
              boxShadow: isDark ? '3px 3px 0 rgba(0, 0, 0, 0.5)' : '3px 3px 0 #2B2A24',
            }}
          >
            <GoogleMark />
            <span>{signingIn ? 'Opening Google Sign-In…' : 'Continue with Google'}</span>
          </button>

          <p className="mt-3.5 text-[12.5px] font-medium" style={{ color: 'var(--muted)' }}>
            Private to your Google account
          </p>
        </div>
      </section>

      {/* Right 50%: Deep forest sage with faint dot-grid + binder-clipped index card stack */}
      <section
        className="relative hidden min-h-[100dvh] flex-col items-center justify-center overflow-hidden p-10 lg:flex"
        style={{
          backgroundColor: '#2F4838',
          backgroundImage: 'radial-gradient(rgba(251, 248, 241, 0.12) 1px, transparent 1px)',
          backgroundSize: '20px 20px',
        }}
        aria-label="Sample attendance cards"
      >
        {/* Top-right compact theme toggle */}
        <button
          type="button"
          onClick={toggleTheme}
          aria-label={theme === 'dark' ? 'Switch to light theme' : 'Switch to dark theme'}
          className="absolute right-8 top-7 grid h-9 w-9 cursor-pointer place-items-center rounded-[10px] transition-transform active:translate-x-[1px] active:translate-y-[1px]"
          style={{
            background: isDark ? '#282824' : '#FFFFFF',
            color: isDark ? '#EDE7DC' : '#2B2A24',
            border: isDark ? '1.8px solid #595851' : '1.8px solid #2B2A24',
            boxShadow: isDark ? '2px 2px 0 rgba(0, 0, 0, 0.45)' : '2px 2px 0 rgba(16, 26, 20, 0.4)',
          }}
        >
          {theme === 'dark' ? <Sun className="h-[16px] w-[16px]" /> : <Moon className="h-[16px] w-[16px]" />}
        </button>

        {/* Binder-Clipped Index Card Stack */}
        <div className="relative mt-4 w-full max-w-[420px]">
          {/* Peeking Mini Calendar Card on left behind */}
          <div
            className="absolute -left-6 top-8 z-0 h-[190px] w-[150px] rounded-[14px] p-4"
            style={{
              background: cardBg,
              border: `2px solid ${cardBorder}`,
              boxShadow: cardShadow,
              transform: 'rotate(-8deg)',
            }}
            aria-hidden="true"
          >
            <div className="h-2.5 w-16 rounded-full" style={{ background: isDark ? '#3A3A35' : '#E2DAC9' }} />
            <div className="mt-5 flex gap-3 text-[11px] font-bold" style={{ color: cardMuted }}>
              <span>S</span>
              <span>M</span>
              <span>T</span>
            </div>
            <div className="mt-3 flex items-center gap-2.5">
              <span className="h-2.5 w-2.5 rounded-[3px]" style={{ background: isDark ? '#3A3A35' : '#E2DAC9' }} />
              <span className="h-2.5 w-2.5 rounded-full" style={{ background: isDark ? '#7EA986' : '#3F6A4A' }} />
            </div>
          </div>

          {/* Dark charcoal metal binder clip */}
          <div className="pointer-events-none relative z-30 mx-auto -mb-[20px] flex w-[76px] flex-col items-center">
            <svg width="76" height="48" viewBox="0 0 76 48" fill="none" aria-hidden="true">
              <path
                d="M26 24 C19 6, 31 2, 38 2 C45 2, 57 6, 50 24"
                stroke="#1E201C"
                strokeWidth="3.2"
                strokeLinecap="round"
                fill="none"
              />
              <path
                d="M26 24 C19 6, 31 2, 38 2 C45 2, 57 6, 50 24"
                stroke="#5A5E56"
                strokeWidth="1.2"
                strokeLinecap="round"
                fill="none"
              />
              <rect
                x="14"
                y="21"
                width="48"
                height="21"
                rx="4"
                fill="#2B2D28"
                stroke="#141512"
                strokeWidth="2"
              />
              <rect x="20" y="26.5" width="36" height="3.5" rx="1.75" fill="#4D5148" />
            </svg>
          </div>

          {/* Peeking Attendance Card Behind */}
          <div
            className="relative z-10 ml-10 -mb-[30px] rounded-[16px] p-5 pb-12"
            style={{
              background: cardBg,
              border: `2px solid ${cardBorder}`,
              boxShadow: cardShadow,
              transform: 'rotate(2.2deg)',
            }}
          >
            {/* Pastel sage stitched SAFE tag hanging over top-right corner */}
            <span
              className="absolute -right-3 top-6 inline-flex items-center rounded-[7px] px-2.5 py-1 text-[10.5px] font-bold uppercase leading-none tracking-wider"
              style={{
                background: isDark ? '#1F3828' : '#D8EAE0',
                color: isDark ? '#BCE5C4' : '#2E5E42',
                border: isDark ? '1.5px solid #6DA67A' : '1.6px solid #7BA88C',
                boxShadow: isDark ? '0 1px 0 rgba(0, 0, 0, 0.45)' : '2px 2px 0 rgba(43, 42, 36, 0.16)',
                transform: 'rotate(7deg)',
              }}
            >
              ✓ SAFE
            </span>

            <div className="flex items-center gap-4">
              <div className="relative grid h-[64px] w-[64px] shrink-0 place-items-center">
                <svg width={64} height={64} viewBox="0 0 64 64" aria-hidden="true">
                  <circle
                    cx={32}
                    cy={32}
                    r={ringR}
                    fill="none"
                    stroke={isDark ? '#383832' : '#E6E0D3'}
                    strokeWidth={6}
                  />
                  <circle
                    cx={32}
                    cy={32}
                    r={ringR}
                    fill="none"
                    stroke={isDark ? '#84B08B' : '#50805E'}
                    strokeWidth={6}
                    strokeLinecap="round"
                    strokeDasharray={ringC.toFixed(1)}
                    strokeDashoffset={(ringC * (1 - previewPct / 100)).toFixed(1)}
                    transform="rotate(-90 32 32)"
                  />
                </svg>
                <span
                  className="serif tabular absolute text-[15px] font-bold leading-none"
                  style={{ color: isDark ? '#9BC7A1' : '#3F6A4A' }}
                >
                  82%
                </span>
              </div>

              <div className="min-w-0">
                <p className="serif text-[19px] font-bold leading-tight" style={{ color: cardInk }}>
                  Attendance
                </p>
                <p className="tabular mt-0.5 text-[12.5px] font-semibold" style={{ color: cardMuted }}>
                  14 of 17 attended
                </p>
              </div>
            </div>
          </div>

          {/* Front Card: Today's Classes (clean ruled rows + pastel stitched tags) */}
          <div
            className="relative z-20 mr-6 rounded-[16px] p-5 sm:p-6"
            style={{
              background: isDark ? '#282824' : '#FBF8F1',
              border: `2px solid ${cardBorder}`,
              boxShadow: isDark ? '6px 6px 0 rgba(0, 0, 0, 0.5)' : '6px 6px 0 rgba(16, 26, 20, 0.42)',
            }}
          >
            <h2
              className="serif pb-3 text-[19px] font-bold tracking-tight"
              style={{ color: cardInk, borderBottom: `1px solid ${cardRule}` }}
            >
              Today&apos;s Classes
            </h2>

            <div className="flex flex-col divide-y" style={{ borderColor: cardRule }}>
              {PREVIEW_ROWS.map((row) => {
                const isP = row.status === 'P';
                const isA = row.status === 'A';
                return (
                  <div
                    key={row.name}
                    className="flex items-center justify-between gap-3 py-3.5 first:pt-3.5 last:pb-1"
                  >
                    <p className="truncate text-[13.5px]" style={{ color: cardInk }}>
                      <span className="font-bold">{row.name}</span>
                      <span className="tabular font-medium" style={{ color: cardMuted }}>
                        {' '}· {row.time}
                      </span>
                    </p>

                    {isP ? (
                      <span
                        className="inline-flex shrink-0 items-center rounded-[6px] px-2 py-0.5 text-[10px] font-semibold uppercase leading-none tracking-wide whitespace-nowrap"
                        style={{
                          background: isDark ? '#1F3828' : '#D8EAE0',
                          color: isDark ? '#BCE5C4' : '#2E5E42',
                          border: isDark ? '1.5px solid #6DA67A' : '1.5px dashed #7BA88C',
                          transform: 'rotate(-2deg)',
                        }}
                      >
                        ✓ Present
                      </span>
                    ) : isA ? (
                      <span
                        className="inline-flex shrink-0 items-center rounded-[6px] px-2 py-0.5 text-[10px] font-semibold uppercase leading-none tracking-wide whitespace-nowrap"
                        style={{
                          background: isDark ? '#442322' : '#F7D7D2',
                          color: isDark ? '#F5BDB6' : '#9E3E2E',
                          border: isDark ? '1.5px solid #C96F66' : '1.5px dashed #D38B7E',
                          transform: 'rotate(2deg)',
                        }}
                      >
                        × Absent
                      </span>
                    ) : (
                      <span
                        className="inline-flex shrink-0 items-center rounded-[6px] px-2 py-0.5 text-[10px] font-semibold uppercase leading-none tracking-wide whitespace-nowrap"
                        style={{
                          background: isDark ? '#423519' : '#FBEBC6',
                          color: isDark ? '#F7DC94' : '#8A5E11',
                          border: isDark ? '1.5px solid #CFA34B' : '1.5px dashed #D6B15C',
                          transform: 'rotate(-1.5deg)',
                        }}
                      >
                        Pending
                      </span>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      </section>
    </div>
  );
}

interface WebLandingProps {
  theme: string;
  toggleTheme: () => void;
  onContinueOnWeb: () => void;
  onDownloadApp: () => void;
}

/** Desktop/web main landing page before signing in. */
function WebLanding({
  theme,
  toggleTheme,
  onContinueOnWeb,
  onDownloadApp,
}: WebLandingProps) {
  const ringRadius = 28;
  const ringCirc = 2 * Math.PI * ringRadius;
  const previewPct = 82.4;

  return (
    <div className="flex min-h-screen flex-col">
      {/* Top Bar */}
      <header
        className="sticky top-0 z-20 w-full backdrop-blur-md"
        style={{
          background: 'var(--bar-bg)',
          borderBottom: '1.8px solid var(--border)',
        }}
      >
        <div className="mx-auto flex h-16 max-w-[1160px] items-center justify-between gap-4 px-4 sm:px-8">
          <div className="flex shrink-0 items-center gap-2.5 whitespace-nowrap">
            <BrandLogo size={32} />
            <span className="serif shrink-0 whitespace-nowrap text-[20px] font-bold tracking-tight">
              Attendance
            </span>
          </div>

          <div className="flex shrink-0 items-center gap-2.5">
            <button
              type="button"
              onClick={toggleTheme}
              aria-label={theme === 'dark' ? 'Switch to light theme' : 'Switch to dark theme'}
              className="sk-btn grid h-9 w-9 shrink-0 place-items-center rounded-[10px] p-0"
            >
              {theme === 'dark' ? (
                <Sun className="h-[17px] w-[17px]" />
              ) : (
                <Moon className="h-[17px] w-[17px]" />
              )}
            </button>
          </div>
        </div>
      </header>

      {/* Main Content */}
      <main className="mx-auto flex w-full max-w-[1160px] flex-1 flex-col justify-center gap-8 px-4 py-8 sm:px-8 lg:py-10">
        {/* Row 1: Login details aligned with Dashboard preview card */}
        <div className="grid grid-cols-1 items-center gap-8 lg:grid-cols-[1.05fr_0.95fr] lg:gap-12">
          <div className="flex flex-col items-start">
            <h1
              className="serif font-bold tracking-tight"
              style={{
                fontSize: 'clamp(2.2rem, 4.2vw, 3.4rem)',
                lineHeight: 1.07,
                textWrap: 'balance',
                color: 'var(--ink)',
              }}
            >
              Know where your attendance stands.
            </h1>

            <p
              className="mt-4 max-w-[44ch] text-[15.5px] leading-[1.6] sm:text-[16.5px]"
              style={{ color: 'var(--muted)' }}
            >
              Log daily classes, keep track of your target percentage, and see how many lectures you can skip or need.
            </p>

            <div className="mt-7 flex w-full max-w-[420px] flex-col items-start gap-2.5">
              <div className="grid w-full grid-cols-1 gap-2.5 sm:grid-cols-2">
                <button
                  type="button"
                  onClick={onContinueOnWeb}
                  className="sk-btn sk-btn-sage flex h-12 w-full items-center justify-center gap-2 rounded-[13px] px-4 text-[14px] font-bold whitespace-nowrap"
                >
                  <span>Continue on Web</span>
                  <ArrowRight className="h-[16px] w-[16px]" />
                </button>

                <button
                  type="button"
                  onClick={onDownloadApp}
                  className="sk-btn flex h-12 w-full items-center justify-center gap-2 rounded-[13px] px-4 text-[14px] font-bold whitespace-nowrap"
                  style={{
                    background: 'var(--surface)',
                    color: 'var(--ink)',
                  }}
                >
                  <Download className="h-[16px] w-[16px]" />
                  <span>Download App</span>
                </button>

                <a
                  href={V1_URL}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="sk-btn flex h-12 w-full items-center justify-center gap-2 rounded-[13px] px-4 text-[14px] font-bold whitespace-nowrap no-underline"
                  style={{
                    background: 'var(--surface)',
                    color: 'var(--ink)',
                    border: '1.5px solid var(--border)',
                  }}
                >
                  <ExternalLink className="h-[16px] w-[16px]" />
                  <span>Visit Version 1</span>
                </a>

                <a
                  href="https://github.com/devPiyush08/AttendenceApp"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="sk-btn flex h-12 w-full items-center justify-center gap-2 rounded-[13px] px-4 text-[14px] font-bold whitespace-nowrap no-underline"
                  style={{
                    background: 'var(--surface)',
                    color: 'var(--ink)',
                    border: '1.5px solid var(--border)',
                  }}
                >
                  <Star className="h-[16px] w-[16px]" style={{ color: 'var(--honey)' }} />
                  <span>Check out GitHub</span>
                </a>
              </div>

              <p className="text-[12.5px] font-medium" style={{ color: 'var(--muted)' }}>
                Available for Web &amp; Android · Private &amp; offline-ready
              </p>
            </div>
          </div>

          {/* Right: Dashboard Subject Card Preview (heatmap separated below) */}
          <div
            aria-label="Sample attendance overview"
            className="sk-card p-5 pt-6 sm:p-6 sm:pt-7"
          >
            <span className="sk-sticker sk-sticker-P">✓ Safe</span>

            <div className="flex items-center justify-between gap-4">
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-1.5">
                  <span
                    className="text-[11px] font-bold uppercase tracking-wider"
                    style={{ color: 'var(--muted)' }}
                  >
                    CS301
                  </span>
                  <span className="text-[11px]" style={{ color: 'var(--muted)' }}>
                    · Sample
                  </span>
                </div>
                <h2 className="serif mt-0.5 truncate text-[21px] font-bold tracking-tight">
                  Data Structures
                </h2>
                <p
                  className="tabular mt-0.5 text-[12.5px] font-semibold"
                  style={{ color: 'var(--muted)' }}
                >
                  14 of 17 attended ·{' '}
                  <span style={{ color: 'var(--sage-d)' }}>Can skip 1</span>
                </p>
              </div>

              <div className="relative grid h-[72px] w-[72px] shrink-0 place-items-center">
                <svg width={72} height={72} viewBox="0 0 72 72" aria-hidden="true">
                  <circle
                    cx={36}
                    cy={36}
                    r={ringRadius}
                    fill="var(--surface-2)"
                    stroke="var(--track)"
                    strokeWidth={7}
                  />
                  <circle
                    cx={36}
                    cy={36}
                    r={ringRadius}
                    fill="none"
                    stroke="var(--sage-d)"
                    strokeWidth={7}
                    strokeLinecap="round"
                    strokeDasharray={ringCirc.toFixed(1)}
                    strokeDashoffset={(ringCirc * (1 - previewPct / 100)).toFixed(1)}
                    transform="rotate(-90 36 36)"
                  />
                  <circle
                    cx={36}
                    cy={36}
                    r={33}
                    fill="none"
                    stroke="var(--border)"
                    strokeWidth={1.1}
                    strokeDasharray="2.5 2.5"
                    opacity={0.35}
                  />
                </svg>
                <span
                  className="serif tabular absolute text-[15px] font-bold leading-none"
                  style={{ color: 'var(--sage-d)' }}
                >
                  82%
                </span>
              </div>
            </div>

            {/* Progress Track with Target Tick */}
            <div className="mt-4">
              <div
                className="relative h-[10px] w-full rounded-full"
                style={{
                  background: 'var(--track)',
                  border: '1.3px solid var(--border)',
                }}
              >
                <div
                  className="h-full rounded-full"
                  style={{ width: '82.4%', background: 'var(--sage)' }}
                />
                <div
                  className="absolute -bottom-[3px] -top-[3px] w-[2px] rounded-full"
                  style={{ left: '75%', background: 'var(--ink)' }}
                  title="75% target"
                />
              </div>
            </div>

            {/* Today's Class Rows */}
            <div
              className="mt-5 flex flex-col gap-2 pt-4"
              style={{ borderTop: '1.5px dashed var(--border-soft)' }}
            >
              {PREVIEW_ROWS.map((row) => (
                <div
                  key={row.name}
                  className="flex items-center justify-between gap-2.5 rounded-[11px] px-3 py-2"
                  style={{
                    background: 'var(--surface-2)',
                    border: '1.5px solid var(--border)',
                    boxShadow: 'var(--shadow-sm)',
                  }}
                >
                  <div className="min-w-0">
                    <p className="serif truncate text-[14.5px] font-bold leading-tight">
                      {row.name}
                    </p>
                    <p
                      className="tabular mt-0.5 text-[11px] font-semibold"
                      style={{ color: 'var(--muted)' }}
                    >
                      {row.time} · {row.pct}
                    </p>
                  </div>
                  <span
                    className={`sk-mini-tag shrink-0 ${
                      row.status === 'P'
                        ? 'sk-mini-P'
                        : row.status === 'A'
                        ? 'sk-mini-A'
                        : 'sk-mini-U'
                    }`}
                  >
                    {row.status === 'P' ? '✓ ' : row.status === 'A' ? '✗ ' : ''}
                    {row.label}
                  </span>
                </div>
              ))}
            </div>
          </div>
        </div>

        {/* Row 2: Horizontal Feature Cards with top-right hanging sticker tags */}
        <section className="grid grid-cols-1 gap-4 pt-1 md:grid-cols-3 md:gap-5">
          {HIGHLIGHTS.map((item) => {
            const Icon = item.icon;
            return (
              <div
                key={item.tag}
                className="sk-card relative flex flex-col gap-1.5 p-5 pt-6"
              >
                <span className="sk-sticker sk-sticker-P">{item.tag}</span>
                <div className="flex items-center gap-2">
                  <span
                    className="grid h-7 w-7 shrink-0 place-items-center rounded-[8px]"
                    style={{
                      background: 'var(--surface-2)',
                      border: '1.4px solid var(--border)',
                      color: 'var(--sage-d)',
                    }}
                  >
                    <Icon className="h-[14px] w-[14px]" />
                  </span>
                  <h3 className="serif text-[17.5px] font-bold tracking-tight">
                    {item.title}
                  </h3>
                </div>
                <p
                  className="mt-1 text-[13.5px] leading-relaxed"
                  style={{ color: 'var(--muted)' }}
                >
                  {item.body}
                </p>
              </div>
            );
          })}
        </section>

        {/* Row 3: Full-Year LeetCode Activity Heatmap — exact match to Dashboard */}
        <section className="sk-card relative p-4 sm:p-5">
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="serif text-[18px] font-bold">Activity</h2>
              <span
                className="inline-flex items-center gap-1 rounded-[7px] px-2 py-0.5 text-[11px] font-bold"
                style={{
                  background: 'var(--sage-bg)',
                  color: 'var(--sage-d)',
                  border: '1.2px solid var(--border)',
                }}
              >
                <Flame className="h-3 w-3" />
                14d streak
              </span>
              <span
                className="rounded-[7px] px-2 py-0.5 text-[10.5px] font-bold"
                style={{
                  background: 'var(--surface-2)',
                  color: 'var(--muted)',
                  border: '1px solid var(--border-soft)',
                }}
              >
                Sample preview
              </span>
              <span
                className="tabular text-[11.5px] font-semibold"
                style={{ color: 'var(--muted)' }}
              >
                182 done · 112 hol
              </span>
            </div>

            <span
              className="rounded-[8px] px-2.5 py-1 text-[12px] font-bold"
              style={{
                background: 'var(--surface-2)',
                border: '1.5px solid var(--border)',
                color: 'var(--ink)',
              }}
            >
              Last 1 Year
            </span>
          </div>

          <div className="w-full overflow-x-auto pb-1 pt-1 lg:overflow-x-visible">
            <div className="flex min-w-max items-stretch lg:w-full lg:min-w-0">
              {/* Day Labels Rail (Mon / Wed / Fri) */}
              <div
                className="sticky left-0 z-10 flex w-[30px] shrink-0 flex-col gap-[5px] pr-1.5"
                style={{ background: 'var(--surface)' }}
                aria-hidden="true"
              >
                <div className="grid flex-1 grid-rows-7 gap-[3px]">
                  {DAY_RAIL_LABELS.map((lbl, i) => (
                    <span
                      key={i}
                      className="flex items-center justify-end text-[9.5px] font-bold leading-none"
                      style={{ color: i === 4 ? 'var(--ink)' : 'var(--muted)' }}
                    >
                      {lbl}
                    </span>
                  ))}
                </div>
                <span className="h-[14px]" aria-hidden="true" />
              </div>

              {/* Separated Month Clusters */}
              <div className="hm-month-row flex-1">
                {SAMPLE_MONTHS.map((month, mIdx) => (
                  <div
                    key={month.key}
                    className="hm-month-cluster"
                    style={{ '--m-cols': month.weeks.length } as React.CSSProperties}
                  >
                    <div className="hm-month-grid">
                      {month.weeks.map((week, wIdx) => (
                        <div key={wIdx} className="flex flex-col gap-[3px]">
                          {week.map((state, dIdx) => {
                            if (state === 'empty') {
                              return (
                                <span
                                  key={`pad_${month.key}_${wIdx}_${dIdx}`}
                                  className="aspect-square w-full"
                                  aria-hidden="true"
                                />
                              );
                            }
                            const isSampleToday =
                              mIdx === SAMPLE_MONTHS.length - 1 &&
                              wIdx === month.weeks.length - 1 &&
                              dIdx === 4;
                            const st = HEATMAP_STYLES[state];
                            return (
                              <span
                                key={`${month.key}_${wIdx}_${dIdx}`}
                                title={st.label}
                                className="relative aspect-square w-full rounded-[2.5px]"
                                style={{
                                  background: st.bg,
                                  opacity: state === 'free' ? 0.55 : isSampleToday ? 1 : 0.72,
                                  border: isSampleToday
                                    ? '1.5px solid var(--ink)'
                                    : `1px solid ${st.border}`,
                                  boxShadow: isSampleToday
                                    ? '0 0 0 1.5px var(--surface), 0 0 0 2.8px var(--honey)'
                                    : 'none',
                                  zIndex: isSampleToday ? 2 : 1,
                                }}
                              />
                            );
                          })}
                        </div>
                      ))}
                    </div>
                    <span
                      className="h-[14px] whitespace-nowrap text-center text-[10.5px] font-bold leading-[14px]"
                      style={{ color: 'var(--muted)' }}
                    >
                      {month.label}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          </div>

          {/* Exact Dashboard Legend Row */}
          <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2">
            <div
              className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] font-semibold"
              style={{ color: 'var(--muted)' }}
            >
              <span className="inline-flex items-center gap-1">
                <span
                  className="h-[10px] w-[10px] rounded-[2.5px]"
                  style={{ background: 'var(--hm-complete)', border: '1.2px solid var(--border)' }}
                />
                Done
              </span>
              <span className="inline-flex items-center gap-1">
                <span
                  className="h-[10px] w-[10px] rounded-[2.5px]"
                  style={{ background: 'var(--hm-partial)', border: '1.2px solid var(--border)' }}
                />
                Partial
              </span>
              <span className="inline-flex items-center gap-1">
                <span
                  className="h-[10px] w-[10px] rounded-[2.5px]"
                  style={{ background: 'var(--hm-missed)', border: '1.2px solid var(--border)' }}
                />
                Pending
              </span>
              <span className="inline-flex items-center gap-1">
                <span
                  className="h-[10px] w-[10px] rounded-[2.5px]"
                  style={{
                    background: 'var(--hm-holiday)',
                    border: '1.2px solid var(--hm-holiday-border)',
                  }}
                />
                Holiday
              </span>
              <span className="inline-flex items-center gap-1">
                <span
                  className="h-[10px] w-[10px] rounded-[2.5px]"
                  style={{ background: 'var(--hm-free)', border: '1.2px solid var(--border-soft)' }}
                />
                No classes
              </span>
              <span className="inline-flex items-center gap-1">
                <span
                  className="h-[10px] w-[10px] rounded-[2.5px]"
                  style={{
                    background: 'transparent',
                    border: '1.5px solid var(--ink)',
                    boxShadow: '0 0 0 1.4px var(--surface), 0 0 0 2.6px var(--honey)',
                  }}
                />
                Today
              </span>
            </div>
          </div>
        </section>

        {/* Row 4: Public Reviews */}
        <ReviewsSection />
      </main>

      {/* Quiet Footer */}
      <footer style={{ borderTop: '1.5px dashed var(--border-soft)' }}>
        <div
          className="mx-auto flex h-14 max-w-[1160px] items-center justify-between px-4 text-[12.5px] font-medium sm:px-8"
          style={{ color: 'var(--muted)' }}
        >
          <span className="serif font-bold" style={{ color: 'var(--ink)' }}>
            Attendance
          </span>
          <span>Synced with Google</span>
        </div>
      </footer>
    </div>
  );
}

export default function Login() {
  const { user, loading, signingIn, authError, signInWithGoogle } = useAuth();
  const { theme, toggleTheme } = useTheme();
  const { showToast } = useToast();
  const [webStep, setWebStep] = useState<'landing' | 'login'>('landing');
  const [transitioning, setTransitioning] = useState(false);

  if (loading) {
    return (
      <div className="flex min-h-screen items-center justify-center">
        <div
          className="h-9 w-9 animate-spin rounded-full border-[3px]"
          style={{ borderColor: 'var(--border-soft)', borderTopColor: 'var(--sage-d)' }}
        />
      </div>
    );
  }

  if (user) return <Navigate to="/" replace />;

  const handleContinueOnWeb = () => {
    setTransitioning(true);
    window.setTimeout(() => {
      setWebStep('login');
      setTransitioning(false);
    }, 360);
  };

  const handleBackToLanding = () => {
    setTransitioning(true);
    window.setTimeout(() => {
      setWebStep('landing');
      setTransitioning(false);
    }, 240);
  };

  const handleDownloadApp = () => {
    if (APP_DOWNLOAD_URL) {
      window.open(APP_DOWNLOAD_URL, '_blank', 'noopener,noreferrer');
      return;
    }
    showToast({ message: 'Android APK coming soon' });
  };

  const viewProps: LoginViewProps = {
    signingIn,
    authError,
    signInWithGoogle,
    theme,
    toggleTheme,
  };

  if (isAppPlatform()) {
    return <AppLogin {...viewProps} />;
  }

  return (
    <div
      className="transition-all duration-300 ease-out"
      style={{
        opacity: transitioning ? 0 : 1,
        transform: transitioning ? 'translateY(10px) scale(0.99)' : 'translateY(0) scale(1)',
      }}
    >
      {webStep === 'landing' ? (
        <WebLanding
          theme={theme}
          toggleTheme={toggleTheme}
          onContinueOnWeb={handleContinueOnWeb}
          onDownloadApp={handleDownloadApp}
        />
      ) : (
        <AppLogin {...viewProps} onBack={handleBackToLanding} />
      )}
    </div>
  );
}
