# Epic 2: Notes & Quick Capture

Mel can capture and manage text thoughts instantly from any web or mobile screen, with automatic language detection and category tagging.

## Story 2.1: Note API, language detection, and category tagging

As Mel,
I want the system to automatically detect the language and category of my notes when I save them,
So that I can organize and filter my thoughts without manual tagging.

**Acceptance Criteria:**

**Given** `POST /api/v1/notes` with `{ content: "Acheter du pain demain" }`,
**When** the note is created,
**Then** `{ data: { id, userId, content, tags: ['task'], language: 'fr', createdAt }, error: null }` is returned and a `generate-embeddings` BullMQ job is enqueued.

**Given** English content "Buy groceries tomorrow", when saved,
**Then** `language: 'en'` and at least one tag (e.g., `'task'`) are stored in the Note record.

**Given** `GET /api/v1/notes`, when called by an authenticated user,
**Then** all notes for that user are returned sorted by `createdAt` descending.

**Given** `PUT /api/v1/notes/:id` with updated content,
**When** the note is updated,
**Then** `updatedAt` is refreshed, `createdAt` is unchanged, and language/tags are re-computed.

**Given** `DELETE /api/v1/notes/:id`,
**When** called,
**Then** the note is removed from all API responses immediately and a `delete-graph-node` job is enqueued.

**Given** category tagging, when the content contains words matching the keyword rule set (e.g., "buy", "tomorrow", "acheter"),
**Then** at least one semantically appropriate tag is assigned.

---

## Story 2.2: Web — Notes list with skeleton loading and empty state

As Mel,
I want to browse all my notes in a list with proper loading states,
So that I can quickly find and read any captured thought.

**Acceptance Criteria:**

**Given** the Notes sidebar link is clicked and data is loading,
**When** TanStack Query is fetching,
**Then** SkeletonRow components (same height as real EntryRow) are displayed — no spinner.

**Given** notes exist, when the Notes view renders,
**Then** each note is displayed as an EntryRow with: a CategoryChip (category color at 15% opacity bg, full-opacity text), content preview, and creation timestamp.

**Given** no notes exist, when the Notes view renders,
**Then** a centered empty state is shown with an illustration, the text "No notes yet. Tap + to capture your first thought.", and a primary CTA button.

**Given** the Notes list, when an EntryRow is clicked,
**Then** the Note detail view opens (route `/notes/:id`).

**Given** the sidebar at ≥1100px, when Notes is the active route,
**Then** the Notes sidebar item is highlighted with the accent color underline.

---

## Story 2.3: Web — Quick capture button, note form, note detail, edit, and delete

As Mel,
I want to quickly create, view, edit, and delete notes from any web screen,
So that capturing and managing thoughts has zero friction.

**Acceptance Criteria:**

**Given** any web screen at ≥768px, when the page loads,
**Then** the Quick Capture button is visible without scrolling.

**Given** the Quick Capture button is clicked, when the note form opens,
**Then** a text area auto-focuses and is ready for input immediately.

**Given** a note is typed and saved,
**When** the form is submitted,
**Then** the note appears in the Notes list within 1 second, TanStack Query cache for `['notes', 'list']` is invalidated, and the form closes.

**Given** a note's EntryRow is clicked,
**When** the note detail view (`/notes/:id`) opens,
**Then** full content, creation timestamp, last-modified timestamp (if edited), category tags as chips, and detected language are displayed.

**Given** the edit button is clicked in the detail view, when content is modified and saved,
**Then** `updatedAt` is updated, `createdAt` is preserved, and the view reflects the edited content.

**Given** the delete button is clicked, when a confirmation dialog is shown and confirmed,
**Then** `DELETE /api/v1/notes/:id` is called, the note is removed from the list, and the user is navigated back to the Notes list.

---

## Story 2.4: Mobile — Notes list in Capture Hub (online mode)

As Mel,
I want to browse my notes on mobile and navigate to note details,
So that my captured thoughts are always accessible on my phone.

**Acceptance Criteria:**

**Given** the Capture Hub tab is open on the "Notes" segment and the device is connected to the PC,
**When** notes load via TanStack Query,
**Then** notes are displayed as EntryRow items with category chip and creation date.

**Given** notes are loading, when the segment is opened,
**Then** SkeletonRow components are shown until data arrives.

**Given** a note EntryRow is tapped,
**Then** the Note detail screen (`/notes/[id]`) opens with full content.

**Given** swipe-left is performed on an EntryRow,
**When** the delete action is triggered,
**Then** a confirmation bottom sheet appears; upon confirmation, `DELETE /api/v1/notes/:id` is called and the note is removed from the list.

**Given** pull-to-refresh is performed when connected,
**Then** the note list refetches from the PC API.

---

## Story 2.5: Mobile — Capture Sheet (text mode) and FAB

As Mel,
I want a floating capture button and bottom sheet that open instantly from any screen,
So that I can create a note in under 5 seconds.

**Acceptance Criteria:**

**Given** any mobile tab, when the screen renders,
**Then** the Quick Capture FAB (56px, accent blue `#4F7FFA`, `rounded.full`) is fixed above the tab bar and visible.

**Given** the FAB is tapped, when the CaptureSheet opens,
**Then** it slides up to 90% screen height and the text area auto-focuses within 300ms.

**Given** the CaptureSheet in "Note" mode (default tab), when text is entered and the save button is tapped,
**Then** `POST /api/v1/notes` is called (online) or a WatermelonDB NoteModel entry is created (offline), the sheet dismisses, and the note is visible in the Notes list.

**Given** the CaptureSheet is open, when swipe-down is performed or outside the sheet is tapped,
**Then** the sheet dismisses without saving any content.

**Given** the user is in full-screen text edit mode (e.g., Note detail edit screen),
**When** that screen is active,
**Then** the FAB is hidden.

**Given** a "Dream" tab toggle at the top of the CaptureSheet, when tapped,
**Then** the sheet switches to Dream mode with the structured dream fields (used in Epic 4 Story 4.5).

---
