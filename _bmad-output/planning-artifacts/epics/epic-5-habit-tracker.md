# Epic 5: Habit Tracker

Mel can define daily or weekly habits, check them off with a single tap, track streaks, and visualize 90 days of completion history.

## Story 5.1: Habit API, Prisma models, and streak computation

As Mel,
I want to create, log, and archive habits with automatic streak computation,
So that my progress is always accurate without manual calculation.

**Acceptance Criteria:**

**Given** `POST /api/v1/habits` with `{ name, icon, colour, frequency: 'daily' }`,
**When** created,
**Then** `{ data: { id, name, icon, colour, frequency, streak: 0, archived: false }, error: null }` is returned.

**Given** `POST /api/v1/habits/:id/log` with `{ completed: true, date: '2026-06-18' }`,
**When** processed,
**Then** a HabitLog is created and the streak is recomputed: 5 consecutive completed days → streak = 5.

**Given** a skipped day (`completed: false`) is logged for a daily habit,
**When** the streak is computed,
**Then** it returns 0 (streak is broken).

**Given** `PUT /api/v1/habits/:id` with `{ archived: true }`,
**When** processed,
**Then** the habit no longer appears in `GET /api/v1/habits` (active list) but its HabitLogs remain in the database.

**Given** `GET /api/v1/habits`, when called,
**Then** all active (non-archived) habits with their current streak count are returned.

---

## Story 5.2: Web — Habit list and daily check-in

As Mel,
I want to see all my active habits and check them off with a single click,
So that I can complete my daily tracking in seconds.

**Acceptance Criteria:**

**Given** the Habits sidebar link is clicked, when the Habits view loads,
**Then** each active habit is displayed as a HabitRow: left color dot (habit's custom colour), centre name + current streak in `meta` size, right 40×40 check circle.

**Given** a check circle is clicked, when the HabitLog is recorded (`POST /api/v1/habits/:id/log`),
**Then** the circle fills with the habit's color + white checkmark, and the streak counter increments immediately (optimistic update).

**Given** a long-press on a HabitRow, when the context menu appears,
**Then** "Edit" and "Archive" options are available.

**Given** no habits exist, when the Habits view loads,
**Then** empty state: "No habits yet. Create your first habit to start tracking." + CTA.

---

## Story 5.3: Web — Habit detail with 90-day heatmap

As Mel,
I want to open any habit and see 90 days of completion history as a heatmap,
So that I can visualize my consistency at a glance.

**Acceptance Criteria:**

**Given** a HabitRow body is clicked (not the check circle), when the Habit Detail view opens,
**Then** the habit name, current streak, frequency, and a 90-day heatmap calendar are displayed.

**Given** the 90-day heatmap, when a cell is hovered,
**Then** a tooltip shows the date + "Completed" or "Skipped" (or "No data" if no log exists for that day).

**Given** 90 days of HabitLog data, when the heatmap renders,
**Then** it displays without perceptible lag.

**Given** the Habit Detail view, when the "Edit" button is clicked,
**Then** an edit form opens pre-filled with the habit's name, icon, colour, and frequency.

---

## Story 5.4: Mobile — Habitudes tab with check-in and streak

As Mel,
I want to check off habits on my phone from the Habitudes tab,
So that I can complete my daily tracking throughout the day from my phone.

**Acceptance Criteria:**

**Given** the Habitudes tab is open, when habits load,
**Then** they are displayed as HabitRow components: color dot, name, streak counter, check circle.

**Given** a check circle is tapped, when the HabitLog is created,
**Then** the circle animates to filled (haptic feedback via Taptic Engine on iOS, vibration on Android), and the streak counter updates in place.

**Given** a HabitRow body is tapped (not the check circle),
**Then** the Habit Detail screen opens.

**Given** a long-press on a HabitRow, when the context menu appears,
**Then** "Edit" and "Archive" options are available.

---

## Story 5.5: Mobile — Habit detail screen with heatmap

As Mel,
I want to view my habit history on mobile with the 90-day heatmap,
So that I can track consistency anywhere.

**Acceptance Criteria:**

**Given** the Habit Detail screen opens (tapping the HabitRow body), when the view renders,
**Then** the 90-day heatmap is shown with cells colored by completion density (darker = more completions).

**Given** a heatmap cell is tapped, when the tooltip appears,
**Then** it shows the date and "Completed" or "Skipped".

**Given** 90 days of data, when the heatmap renders,
**Then** it loads without perceptible lag on mobile hardware.

---
