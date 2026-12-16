# Epic 4: Dream Journal

Mel can record structured dreams with custom emotions and symbols, search his dream history, and browse his journal on web and mobile.

## Story 4.1: Dream API and Prisma Dream model

As Mel,
I want full CRUD operations for dreams with structured fields and full-text search,
So that my dream journal is reliably stored and searchable.

**Acceptance Criteria:**

**Given** `POST /api/v1/dreams` with `{ title, narrative, emotions, symbols, clarityRating }`,
**When** created,
**Then** `{ data: { id, title, narrative, emotions, symbols, clarityRating, createdAt }, error: null }` is returned, all fields are stored in PostgreSQL, and a `generate-embeddings` BullMQ job is enqueued.

**Given** all fields except `narrative` are optional, when `POST /api/v1/dreams` is called with only `{ narrative: "I was flying…" }`,
**Then** the dream is created with `title: null`, `emotions: []`, `symbols: []`, `clarityRating: null`.

**Given** `GET /api/v1/dreams?q=bridge`, when called,
**Then** dreams where `title` or `narrative` contains "bridge" are returned within 1 second for up to 500 dreams.

**Given** `GET /api/v1/dreams?emotion=Fear`, when called,
**Then** only dreams tagged with emotion "Fear" are returned.

**Given** `DELETE /api/v1/dreams/:id`, when called,
**Then** the dream is hard-deleted from PostgreSQL and a `delete-graph-node` job is enqueued for Neo4j cleanup.

---

## Story 4.2: Web — Dream journal list and detail view

As Mel,
I want to browse my dream journal on the web and read full dream entries,
So that I can revisit past dreams and their emotional context.

**Acceptance Criteria:**

**Given** the Dreams sidebar link is clicked, when the Dreams view loads,
**Then** dreams are displayed as EntryRow components with the `cat-dreams` purple CategoryChip and the dream title (or first line of narrative if no title).

**Given** the Dreams view loads with no data,
**When** SkeletonRow components are shown,
**Then** they match the height of real EntryRow components.

**Given** no dreams exist, when the Dreams view loads,
**Then** an empty state is shown: illustration + "No dreams yet. Tap + to record your first." + CTA.

**Given** a dream EntryRow is clicked, when the detail view opens,
**Then** title, narrative, emotions as CategoryChips, symbols as text tags, clarity rating (displayed as 1–5 filled dots), and creation date are all visible.

**Given** a search input is visible in the Dreams view, when a keyword is typed,
**Then** the list filters in real-time to matching dreams (title or narrative) within 1 second.

---

## Story 4.3: Web — Dream form (new and edit) with custom emotions

As Mel,
I want to create and edit dreams with all structured fields including custom emotions I add myself,
So that I can capture the full richness of my dream experience.

**Acceptance Criteria:**

**Given** the "New Dream" button is clicked, when the dream form opens,
**Then** fields for title (optional text), narrative (textarea, optional), emotions (multi-select), symbols (free tag input), and clarity rating (1–5 star/dot selector) are shown.

**Given** the emotions multi-select, when opened,
**Then** a preset list of emotions is shown (e.g., Fear, Joy, Sadness, Curiosity, Calm) plus an "Add custom…" input.

**Given** Mel types "Melancholy" in the custom emotion input and saves it,
**When** the dream form is reopened later,
**Then** "Melancholy" appears in the emotions preset list.

**Given** a dream is saved with only a narrative (all other fields left empty),
**When** submitted,
**Then** `POST /api/v1/dreams` succeeds and the dream appears in the list.

**Given** an existing dream is opened for editing, when the form opens,
**Then** all fields are pre-filled with existing values; saving calls `PUT /api/v1/dreams/:id` and the detail view reflects the updates.

---

## Story 4.4: Mobile — Dreams list in Capture Hub

As Mel,
I want to browse my dreams on mobile in the same tab as Notes,
So that both capture types are accessible from one place.

**Acceptance Criteria:**

**Given** the Capture Hub tab is open and the "Dreams" segment is selected,
**When** data loads,
**Then** dreams are displayed as EntryRow items with the `cat-dreams` CategoryChip.

**Given** dreams are loading, when the segment is selected,
**Then** SkeletonRow components are shown.

**Given** a dream EntryRow is tapped, when the Dream detail screen opens,
**Then** full content (title, narrative, emotions, symbols, clarity rating, creation date) is displayed.

**Given** swipe-left is performed on a dream EntryRow, when the confirmation sheet appears and is confirmed,
**Then** `DELETE /api/v1/dreams/:id` is called and the dream is removed from the list.

---

## Story 4.5: Mobile — Dream entry screen (full-screen form)

As Mel,
I want to record a dream on mobile with all structured fields from a full-screen form,
So that I can capture details quickly before they fade after waking.

**Acceptance Criteria:**

**Given** the CaptureSheet "Dream" tab is tapped (or "New Dream" from Dream list), when the Dream Entry screen opens,
**Then** it opens full-screen with fields for title, narrative (textarea, auto-focused), emotions (multi-select bottom sheet), symbols (tag chips input), and clarity rating (1–5 tappable dots).

**Given** the emotions multi-select, when tapped,
**Then** a bottom sheet shows preset emotions; an "Add custom…" option allows creating a new one.

**Given** the form is filled and saved while connected,
**When** submitted,
**Then** `POST /api/v1/dreams` is called and the Dream Entry screen dismisses back to the Dreams list.

**Given** the form is saved while offline,
**When** submitted,
**Then** the dream is stored in WatermelonDB `DreamModel` with `pending_sync: true` and the screen dismisses; the dream is visible in the local Dreams list.

---
