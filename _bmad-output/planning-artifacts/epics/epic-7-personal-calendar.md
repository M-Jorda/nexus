# Epic 7: Personal Calendar

Mel can create and manage personal events in monthly and weekly calendar views on web and mobile.

## Story 7.1: Event API and Prisma Event model

As Mel,
I want to create, read, update, and delete personal calendar events through the API,
So that my schedule is persisted reliably in NEXUS.

**Acceptance Criteria:**

**Given** `POST /api/v1/events` with `{ title, date, startTime, endTime, description, allDay }`,
**When** created,
**Then** `{ data: Event, error: null }` is returned with all fields stored.

**Given** `GET /api/v1/events?from=2026-06-01&to=2026-06-30`, when called,
**Then** all events within the date range for the authenticated user are returned.

**Given** all-day events (`allDay: true`) and timed events (`startTime`, `endTime` set), when retrieved,
**Then** both types are returned and distinguishable by the `allDay` field.

**Given** `PUT /api/v1/events/:id`, when called with updated fields,
**Then** the event is updated and the new values are returned.

**Given** `DELETE /api/v1/events/:id`, when called,
**Then** the event is removed from all subsequent API responses.

---

## Story 7.2: Web — Calendar monthly view and event management

As Mel,
I want to see all my events in a monthly calendar with the ability to create, edit, and delete events,
So that I can manage my schedule visually.

**Acceptance Criteria:**

**Given** the Calendar sidebar link is clicked, when the monthly view loads,
**Then** each day cell shows EventChip components for that day's events (height 22px, `cat-calendar` blue at 20% bg, truncated to one line).

**Given** a day cell is clicked, when selected,
**Then** a detail panel (or section below the grid) shows all events for that day.

**Given** "New event" is clicked, when the event form opens,
**Then** fields for title (required), date, start time (optional), end time (optional), description (optional), and all-day toggle are shown.

**Given** an EventChip is clicked, when the Event Detail sheet opens,
**Then** title, date/time, description, and "Edit" / "Delete" actions are shown.

**Given** past events exist, when navigating to a previous month,
**Then** they remain visible in the calendar history.

---

## Story 7.3: Web — Calendar weekly view

As Mel,
I want a weekly calendar view for more detailed scheduling,
So that I can see my week with time slots.

**Acceptance Criteria:**

**Given** the monthly view is displayed, when a "Week" view toggle is clicked,
**Then** a 7-day week grid is displayed with time-slot rows.

**Given** timed events exist, when the weekly view renders,
**Then** events are positioned in their time slots within the appropriate day column.

**Given** an event block is clicked in the weekly view, when the Event Detail sheet opens,
**Then** the same edit/delete actions as the monthly view are available.

---

## Story 7.4: Mobile — Calendar view

As Mel,
I want to access the calendar on my phone by tapping the Dashboard calendar widget,
So that I can view and create events on the go.

**Acceptance Criteria:**

**Given** the Dashboard calendar widget is tapped, when the Calendar screen opens (full-screen),
**Then** a monthly view is displayed with EventChip items in day cells.

**Given** a day is tapped in the mobile calendar, when selected,
**Then** events for that day are listed below the month grid.

**Given** "New event" is tapped, when the event form opens,
**Then** Mel can create an event with title, date, and optional time fields.

**Given** an event is created while offline, when the form is saved,
**Then** the event is stored in WatermelonDB `EventModel` with `pending_sync: true`.

---
