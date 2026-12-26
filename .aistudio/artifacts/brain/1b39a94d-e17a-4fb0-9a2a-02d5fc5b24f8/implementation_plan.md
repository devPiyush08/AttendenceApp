# Smart Attendance Manager Overhaul

A complete visual, architectural, and workflow redesign transforming Smart Attendance Manager from a basic per-subject counter into a fast, responsive daily attendance cockpit with quick-mark controls, a weekly timetable, interactive analytics, full editing, and reliable offline cloud sync.

---

## User Review & Critical Decisions

> [!IMPORTANT]
> Because you asked for my verdict and to move forward before answering the preference modal, I selected the recommended defaults below so you have a concrete blueprint to approve or adjust before any code is changed. Let me know if you want to swap any choice.

- **Visual Theme (Default — Dark Cockpit with Light Toggle):** Deep cool-slate dark interface (`#0B1120` canvas, `#111827` flat surfaces, cobalt-blue primary action accent) paired with a properly engineered Light Mode toggle (`#F8FAFC` canvas, `#FFFFFF` surfaces).
- **Navigation & Layout (Default — Adaptive Shell):** Responsive desktop workspace with a `240px` left sidebar and wide multi-column canvas, collapsing seamlessly into a mobile-first bottom tab bar (`Today`, `Subjects`, `Analytics`, `Settings`) with `>= 44px` touch targets.
- **Included New Capabilities:** Quick-mark directly on Today and Subject cards, full subject editing (name, code, target %, weekly schedule), custom date/time + note + excused/cancelled support when logging, interactive what-if target simulator slider, activity heatmap & trend chart, CSV export, and cascading history deletion.
- **Data Persistence (Default — Keep Firebase Cloud Sync):** Preserves your existing Google Sign-In, Firestore database (`ai-studio-43e80057-3224-4211-8735-54bda5bf119e`), and offline IndexedDB cache—upgraded cleanly while remaining backward-compatible with all existing records.

---

## 1. Overview & Core Concept

- **What It Does:** Gives students a single place to see today's classes, mark attendance in one tap, track exact safe-bunk and recovery thresholds across every course, explore historical trends, and simulate future attendance scenarios.
- **Target Audience / Persona:** College and university students managing 4–10 courses across strict institutional attendance mandates (typically 75%–85%), primarily logging quickly between lectures on mobile or planning ahead on desktop.
- **Key Value:** Cuts daily logging from 4 taps per subject down to 1 tap, eliminates blind spots around overall semester standing, and fixes every usability gap in the current version (hidden mobile undo, missing edits/notes, pastel status bars, orphaned history records, and the `0%` target math bug).

---

## 2. User Experience & Visual Design

### Key User Flows

1. **First Launch / Sign-In:** Clean split-screen welcome view (brand statement + Google Sign-In button alongside a crisp abstract academic preview graphic) that transitions directly into the workspace once authenticated.
2. **Today View (Daily Command Hub):** Horizontal day-of-week scroller at the top, compact overall semester KPI strip (Overall Attendance, Safe Courses, At-Risk Courses, Classes Today), followed by today's scheduled classes (or quick-mark checklist for all subjects when no timetable is set) with one-tap `Present`, `Absent`, and `Excused` buttons plus an inline Undo toast.
3. **Subjects Directory:** Searchable, filterable grid (`All`, `At Risk`, `On Track`, `Excused Heavy`) showing every course with a crisp SVG attendance ring, tabular ratio (`18 / 24`), exact recovery or safe-bunk readout, unboxed metadata separators (`CS-201 · Target 75%`), quick `Present` / `Absent` triggers, and a modal to add or edit courses (including weekly schedule slots).
4. **Subject Detail & Simulator:** Breadcrumb header with Edit and Delete actions (cascading confirmation modal), large hero attendance ring with linear progress bar toward target, **Interactive What-If Simulator** (range sliders for attending next `N` or missing next `M` classes updating projected percentage live), Smart Recovery/Safe-Bunk readout, manual historical log button (date/time, status, note), and a touch-friendly history ledger with visible Edit/Delete/Undo controls on every row.
5. **Analytics & Timetable:** Full weekly grid displaying scheduled classes across Mon–Sun (click any slot to jump to the subject or log attendance), a semester attendance trend line chart, per-subject comparison bars against target thresholds, and a monthly activity heatmap showing present/absent/excused days.
6. **Settings & Export:** Dark/Light appearance toggle, default global target percentage preference (used when adding new subjects), one-click CSV export of all subjects and attendance history, and account sign-out.

### Visual Identity & Theme

- **Aesthetic Direction:** Precision academic instrument—calm, geometric, crisp, and distraction-free. Zero pill-badge clutter, zero thick left accent stripes, zero decorative pulsing dots, and maximum single-level flat elevation using `1px` hairline borders.
- **Color Palette & Mood (60-30-10 Allocation):**
  - *Dark Mode (Default):* 60% deep cool-slate canvas (`#0B1120`), 30% elevated surface (`#111827`) with subtle borders (`#1F2937`), crisp slate text (`#F8FAFC` / `#94A3B8`).
  - *Light Mode (Toggleable via `@custom-variant dark`):* 60% crisp off-white canvas (`#F8FAFC`), 30% pure white surfaces (`#FFFFFF`) with hairline borders (`#E2E8F0`), ink-slate text (`#0F172A` / `#64748B`).
  - *10% Primary Accent:* Cobalt Blue (`#3B82F6` dark / `#2563EB` light) reserved strictly for active navigation, primary buttons, and focus rings.
  - *Semantic States (always paired with explicit text labels or icons, never hue alone):*
    - On Track / Safe (`>= target + 5%`): Emerald (`#10B981` / `#059669`)
    - Borderline (`>= target` and `< target + 5%`): Amber (`#F59E0B` / `#D97706`)
    - At Risk (`< target`): Crimson (`#EF4444` / `#DC2626`)
    - Excused / Cancelled: Muted Slate (`#64748B`)
- **Typography & Hierarchy:**
  - *Display & Navigation:* `Plus Jakarta Sans` (weights 600–700) with balanced headline wrapping.
  - *Body & Labels:* `DM Sans` (weights 400–500) at 14px–16px for fast scanning.
  - *Metrics, Percentages & Dates:* `JetBrains Mono` with `tabular-nums` so every ratio, counter, and timestamp aligns vertically without jitter.
- **Component Styling & Layout:**
  - *Desktop (`>= 1024px`):* Fixed `240px` left sidebar (brand wordmark, 4 navigation links, user footer) + single-row minimal top header (`56px`, contextual title + primary `+ Add Subject` action) + wide `max-w-7xl` content canvas.
  - *Mobile (`< 1024px`):* Compact `52px` sticky header + fixed `64px` bottom tab bar (combined sticky height stays within the 15% mobile viewport budget), `rounded-2xl` cards, slide-up dialogs/sheets, and `>= 44px` hit targets.
  - *Metadata Discipline:* Static metadata (course codes, targets, timestamps) uses quiet inline text with `·` separators; interactive filter bars use clean segmented `<button>` controls.
- **Interactive Feedback & Motion:** Crisp `150ms–200ms` transitions animating only `transform` and `opacity` (honoring `prefers-reduced-motion`). Skeleton loading rows during initial Firestore fetch, clear empty states with primary CTAs, error boundary recovery for Firestore permissions/offline errors, and an action toast with one-tap Undo immediately after logging a class.

---

## 3. Key Product Decisions & Trade-Offs

- **Decision 1: Preserve & Extend Existing Firestore Schema**
  - *Chosen Approach:* Keep the existing `users/{userId}/subjects/{subjectId}/history/{historyId}` hierarchy and add optional backward-compatible fields (`code`, `excusedCount`, `schedule`, and `status: "excused" | "cancelled"`).
  - *Why:* Existing student data stays intact with zero destructive migration while unlocking timetables, notes, and excused/cancelled classes.
  - *Alternatives Considered:* Splitting into a brand-new collection structure (would orphan existing user data).
- **Decision 2: True Cascading Delete & Counter Integrity**
  - *Chosen Approach:* Deleting a subject fetches its history subcollection and deletes records in chunked Firestore `writeBatch` commits before removing the parent document. Editing or deleting an existing history record atomically adjusts `totalClasses`, `presentCount`, and `excusedCount`.
  - *Why:* Eliminates orphaned cloud documents and guarantees counters never drift out of sync with history.
- **Decision 3: Exclude Excused/Cancelled Classes from Penalty Ratio**
  - *Chosen Approach:* `excused` and `cancelled` logs are preserved in the history ledger and notes, without lowering the student's attendance percentage (only `present` and `absent` count toward `totalClasses` for percentage calculation, with `excusedCount` tracked separately for transparency).
  - *Why:* Matches standard university medical/duty-leave and cancelled-lecture rules.
- **Decision 4: Fix Edge-Case Attendance Math**
  - *Chosen Approach:* Guard `safeBunksAvailable` when `targetPercentage === 0` (returning `Infinity` displayed cleanly as "Unlimited"), handle `100%` target recovery accurately, and expose a multi-class `projectAttendance(present, total, addPresent, addAbsent)` helper for the live simulator.
  - *Why:* Prevents `Infinity`/`NaN` UI glitches and centralizes all calculation logic in one tested helper.

---

## 4. Technical Architecture & Data Strategy *(Technical Reference)*

### Architecture & Component Diagram

```text
┌─────────────────────────────────────────────────────────────────────┐
│                     Firebase Auth & Firestore                       │
│  Google Sign-In · Offline IndexedDB Cache · Owner-Only Rules        │
│  users/{uid} ──► subjects/{id} (optional schedule) ──► history/{id} │
└───────────────────────────────┬─────────────────────────────────────┘
                                │ real-time snapshots & atomic batches
                                ▼
┌─────────────────────────────────────────────────────────────────────┐
│                        App Providers & Core                         │
│  ErrorBoundary · ThemeProvider (dark/light) · AuthProvider          │
│  Data Hook Layer (subjects, history, CRUD, batch mark/undo/export)  │
│  Pure Attendance Engine (%, safe bunks, recovery, simulator)        │
└───────────────────────────────┬─────────────────────────────────────┘
                                │
                                ▼
┌─────────────────────────────────────────────────────────────────────┐
│                   Adaptive Navigation Shell                         │
│  Desktop: 240px Sidebar + Top Header  │  Mobile: Header + BottomTab │
└───────────────────────────────┬─────────────────────────────────────┘
                                │
          ┌─────────────────────┼─────────────────────┐
          ▼                     ▼                     ▼
┌──────────────────┐  ┌──────────────────┐  ┌──────────────────┐
│   Today Hub      │  │   Subjects &     │  │   Analytics &    │
│ • Day Scroller   │  │   Detail View    │  │   Settings       │
│ • KPI Summary    │  │ • Search/Filter  │  │ • Weekly Grid    │
│ • Quick-Mark     │  │ • SVG Ring Card  │  │ • Trend Chart    │
│ • Undo Toast     │  │ • What-If Slider │  │ • Heatmap        │
│                  │  │ • History Ledger │  │ • Theme & CSV    │
└──────────────────┘  └──────────────────┘  └──────────────────┘
```

### Data Model & State

- **User Profile (`users/{userId}`):** `email`, `createdAt`, plus optional preferences (`defaultTarget`, `theme`) saved only when explicitly changed by the user.
- **Subject (`users/{userId}/subjects/{subjectId}`):** `ownerId`, `name` (`<= 100` chars), `totalClasses` (`>= 0`), `presentCount` (`>= 0`), `targetPercentage` (`0–100`), `createdAt`, `updatedAt`, plus optional `code` (`<= 20` chars), `excusedCount` (`>= 0`), and bounded `schedule` array (`<= 14` objects with `day: 0–6`, `startTime`, `endTime`, `room`).
- **History Entry (`users/{userId}/subjects/{subjectId}/history/{historyId}`):** `ownerId`, `date` (ISO string), `status` (`present` | `absent` | `excused` | `cancelled`), optional `note` (`<= 500` chars), `createdAt`.
- **Blueprint & Security Rules Sync:** Update `firebase-blueprint.json`, re-run the hardened Firestore security rules workflow (strict key allowlists, `affectedKeys().hasOnly(...)` action branches, `isValidId`, bounded array size checks, server timestamps, `email_verified` check), verify with `@firebase/eslint-plugin-security-rules`, and deploy via `DeployRules` RPC.
- **Quota Efficiency:** Bound history queries with `limit(100)` plus optional "Load older" pagination, reserve `onSnapshot` strictly for active authenticated views, keep drafts in React state until explicit Save/Submit, and avoid unnecessary per-item listeners.

### Interactive Component & State Mapping

- **Quick-Mark Controls (Today & Subject Cards):** Clicking `Present`, `Absent`, or `Excused` executes an atomic Firestore batch update (incrementing subject counters + writing a history entry), triggers an Undo toast retaining the created record ID, and disables duplicate taps while submitting.
- **Subject Create / Edit Modal:** Validates non-empty name, `0–100` target percentage, optional course code length, and valid time slot ranges before writing; supports adding/removing weekly timetable slots in local form state and saving once on submit.
- **What-If Simulator (Subject Detail):** Pure client-side React state bound to two range sliders (`Attend next N`, `Miss next M`, `0–30`), recalculating projected percentage and status threshold instantaneously without Firestore writes.
- **Manual History Log & Row Actions:** Allows picking a custom date/time, status (`present`, `absent`, `excused`, `cancelled`), and optional note. Editing an existing row computes the counter delta and updates both the history doc and parent subject doc atomically. Deleting a row reverses its counter delta atomically.
- **Filters & Search (Subjects & Analytics):** Pure client-side state filtering courses by name/code and status segment (`All`, `At Risk`, `On Track`).
- **Theme Toggle & CSV Export:** Theme toggle switches `.dark` on `document.documentElement` and persists preference in `localStorage`. CSV export flattens loaded subjects and attendance history into a safe downloadable `.csv` file entirely on the client.
- **Error Recovery & Connection Health:** Includes the startup `testConnection()` check, `handleFirestoreError` JSON context logging inside every Firestore callback, and a React error boundary presenting a clean retry state if a request fails or the user hits a quota limit.

### Key Sequences & Dependencies

- **Charting Library:** Install `recharts` (single batched package install) for the crisp responsive attendance trend chart and subject comparison bar chart.
- **HTML Metadata Sync:** Update `index.html` `<title>` and meta description to match `Smart Attendance Manager`, and load `Plus Jakarta Sans`, `DM Sans`, and `JetBrains Mono` from Google Fonts.
