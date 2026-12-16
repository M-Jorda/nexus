# Epic 8: Dashboard

Mel gets a unified daily view of habits, events, notes, nutrition, and streaks across web and mobile.

## Story 8.1: Dashboard summary API endpoint

As Mel,
I want a single fast API endpoint that aggregates all module data for the Dashboard,
So that the home screen loads in one request within 2 seconds.

**Acceptance Criteria:**

**Given** `GET /api/v1/dashboard/summary`, when called by an authenticated user,
**Then** `{ data: { habits, events, notes, nutrition, streaks }, error: null }` is returned where:
- `habits`: `{ pending: Habit[], completedToday: number, totalToday: number }`
- `events`: `{ today: Event[], upcoming: Event[] }` (today + next 7 days)
- `notes`: `{ recent: Note[] }` (last 3 notes)
- `nutrition`: `{ totalCalories: number, targets: NutritionTargets, macros: MacroTotals }`
- `streaks`: `{ active: Array<{ habit: Habit; streak: number }> }`

**Given** all sub-queries run in parallel (`Promise.all`), when the response is built,
**Then** it arrives within 2 seconds on the local network.

**Given** one module's sub-query throws an error, when the aggregate runs,
**Then** the other modules' data is still included in the response (partial results, no total failure).

---

## Story 8.2: Web — Dashboard layout with all widgets

As Mel,
I want the web Dashboard to display all my daily data across modules in one screen,
So that I can assess my day at a glance without navigating to individual modules.

**Acceptance Criteria:**

**Given** the Dashboard loads (`/`), when the summary API responds,
**Then** widgets for habits pending, upcoming events, recent notes, nutrition totals, and active streaks are all displayed.

**Given** the Dashboard is loading, when TanStack Query is fetching,
**Then** skeleton rows are shown for each widget section.

**Given** a widget is clicked, when navigation occurs,
**Then** the full module view for that widget opens (e.g., clicking the habits widget navigates to `/habits`).

**Given** screen width ≥ 1100px, when the Dashboard renders,
**Then** a 2-column grid is displayed: habits + nutrition on the left, calendar + streaks on the right; Idea Graph preview section below full-width.

**Given** the Calendar widget, when rendered,
**Then** today's events and upcoming events for the next 7 days are listed as EventChip items.

---

## Story 8.3: Web — Quick capture always visible from Dashboard

As Mel,
I want the Quick Capture button to be visible on the Dashboard without scrolling,
So that capturing a thought is always one click away.

**Acceptance Criteria:**

**Given** the Dashboard at any screen width ≥ 768px, when the page renders,
**Then** the Quick Capture button is visible in the viewport without any scrolling.

**Given** the Quick Capture button is clicked, when the note form opens,
**Then** the text area auto-focuses immediately.

**Given** a note is saved from the Dashboard Quick Capture, when TanStack Query invalidates `['notes', 'list']`,
**Then** the recent notes widget on the Dashboard updates to show the new note.

---

## Story 8.4: Mobile — Dashboard tab with all widgets

As Mel,
I want the mobile Dashboard to show my daily summary in a clean card layout,
So that I can assess my day at a glance when I open the app.

**Acceptance Criteria:**

**Given** the Dashboard tab is opened and the device is connected, when the summary loads,
**Then** MetricCard components display: pending habit count, today's calorie total vs target, and the longest active streak count — each with one `display`-size number and one `meta` label.

**Given** upcoming events exist, when the calendar widget renders,
**Then** EventChip items list today's events and events for the next 7 days.

**Given** recent notes exist, when the notes widget renders,
**Then** the last 3 notes are shown as EntryRow items.

**Given** the Dashboard opens offline, when WatermelonDB data is available,
**Then** stale data from the last sync is displayed; the SyncStatusBar shows "Offline — data from last sync."

**Given** a widget is tapped, when navigation occurs,
**Then** the corresponding tab or full-screen view opens (habits → Habitudes tab, calendar → Calendar screen, etc.).

---
