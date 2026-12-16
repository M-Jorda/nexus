---
title: NEXUS — Personal Second Brain
status: final
created: 2026-06-18
updated: 2026-09-25
---

# PRD: NEXUS — Personal Second Brain

## 0. Document Purpose

This PRD defines the V1 requirements for NEXUS, a self-hosted personal second brain for Mel. It is the authoritative reference for downstream architecture, epics, and story creation. Features are grouped with nested FRs carrying globally stable IDs. Technical stack and infrastructure details live in `addendum.md` (sourced from NEXUS_project.md). `[ASSUMPTION]` tags mark inferred decisions pending confirmation; all are indexed in §9.

**Update 2026-09-25 — note-centred pivot.** Sources: product brief `briefs/brief-NEXUS-2026-09-25/` (final) and the approved `sprint-change-proposal-2026-09-24-gemini.md`. The note becomes the entry point of the whole app (§1, §4.11, FR-32–FR-43); the Gemini API replaces Ollama; new work is mobile-only. Earlier sections are amended in place and marked *(Amended 2026-09-25)*.

---

## 1. Vision

NEXUS is a self-hosted, privacy-first personal second brain that centralises Mel's memory, habits, health data, dreams, ideas, and schedule in a single place. NEXUS runs on local infrastructure — PC as the host server, phone as a mobile client — and all data is stored there. The one deliberate exception is the AI engine (Gemini API), which receives note content to sort, link and answer questions *(Amended 2026-09-25, see Cross-Cutting NFRs → Privacy)*.

V1 delivers seven capability areas: quick thought capture, a dream journal, a habit tracker, nutrition and sport logging (with a free ingredient database), a personal standalone calendar, an interactive idea graph, and a global dashboard — unified across web (PC) and mobile (iOS/Android) in French, English, and Spanish. The mobile app works offline and syncs automatically when the phone and PC share the same local network.

The goal is simple: one reliable place where Mel can capture anything and find it again.

**The note at the centre (2026-09-25).** After fifteen epics NEXUS is an excellent health and training tracker, but the notes — the part that makes a second brain — sit unused, because nothing ever comes back out of them. The next release makes the note the entry point: Mel speaks, almost always while walking; the AI files what he said as the right kind of thing (a reminder, a fact about a person, a place, a recipe, something learned, a coding stumble, a job application), links it, and **brings it back when it is useful** — the evening before an interview, on a person's card, on Accueil. Mel never files anything by hand. The health half stays exactly as it is and becomes one of the second brain's senses.

---

## 2. Target User

### 2.1 Jobs To Be Done

- Capture a thought, feeling, or idea before it disappears — in any language, in under 5 seconds.
- Record a dream immediately upon waking before the details fade.
- Track daily habits and see streaks without switching between apps.
- Log meals and workouts with minimal friction, knowing the nutritional data is accurate.
- Manage personal events and deadlines alongside everything else in one place.
- See how ideas and notes connect to each other over time.
- Access all of the above from a phone, even when away from the PC.
- Say something out loud while walking, in one gesture, and trust it will be filed without doing anything else. *(Added 2026-09-25)*
- Be handed the right knowledge before he needs it — before an interview, a code correction, or seeing someone. *(Added 2026-09-25)*
- Ask questions about what he noted, ate and trained, and get advice and encouragement grounded in his own data. *(Added 2026-09-25)*

### 2.2 Key User Journeys

- **UJ-1. Mel captures a thought at his desk.** Authenticated on the web app. Opens Quick Capture, types or dictates a thought. System tags the category automatically. Entry saved with timestamp and visible on the dashboard immediately.

- **UJ-2. Mel logs a meal on his phone while out.** In Offline Mode (PC not reachable). Opens the Nutrition module, searches an ingredient by name or scans a barcode. Adjusts quantity. Entry saved locally. When he returns home and joins the local WiFi, the entry syncs automatically to the PC.

- **UJ-3. Mel records a dream upon waking.** Opens the dream widget before getting out of bed. Taps quick-entry, narrates by voice or types. Dream saved locally in Offline Mode, synced later.

- **UJ-4. Mel checks his day from the dashboard.** The Dashboard (Accueil) shows today's Event and the week ahead, calories and macros remaining, his weight trend, his workout progress and his watch data — everything read without searching. *(Amended 2026-09-24 — habits and latest notes are off the Dashboard for now; see sprint-change-proposal-2026-09-24.md, UX DL-V2-6.)*

- **UJ-5. Mel explores how his ideas connect.** Opens the Idea Graph (Esprit → Graphe on mobile, or the web app). Pans and zooms to find a Note from last week. Clicks its Node — sees it connected to a Dream and two other Notes linked automatically by the graph engine.

- **UJ-6. Mel dictates while walking.** On the way home, Mel pulls down Quick Settings and taps the NEXUS tile — recording starts at once. He says: "Rappelle-moi d'envoyer le CV à Acme avant vendredi, et au fait Julie m'a dit qu'elle part à Lyon en mars." He taps stop and pockets the phone. Back home, the dictation is transcribed and sorted: a task "Envoyer le CV à Acme" due Thursday evening, and a fact "Part à Lyon en mars" on Julie's card. Nothing else to do; "Ce que l'IA a fait" lists both, each with undo. *(Added 2026-09-25)*

- **UJ-7. Mel revises before an interview.** Tuesday evening, the day before an interview with Acme in the calendar, a notification arrives: "Entretien Acme demain — 3 notions à revoir." It opens a short list: the two notions he stumbled on in his last technical interview and a coding stumble on closures from a school correction, each as a short rewritten card with its original dictation one tap away. *(Added 2026-09-25)*

---

## 3. Glossary

- **Entry** — Any user-created content item in NEXUS: a Note, Dream, Habit Log, Meal Log, Workout Log, or Event.
- **Quick Capture** — The fast-entry surface (text or voice) that creates a Note in under 5 seconds.
- **Note** — A free-text Entry (thought, reflection, idea) with auto-generated category tags.
- **Dream** — A structured Entry with fields: title, narrative, emotions, symbols, clarity rating.
- **Habit** — A recurring behaviour defined by Mel, tracked on a daily or weekly cadence.
- **Habit Log** — A timestamped record of a single Habit check-in (completed / skipped).
- **Streak** — Count of consecutive days (or weeks) a Habit has been completed without a gap.
- **Meal Log** — A daily nutrition record composed of one or more Meal Entries.
- **Meal Entry** — A single food item in a Meal Log, with quantity, unit, calories, and macros.
- **Ingredient** — A food item sourced from the Ingredient API, carrying calorie and macro data per 100g or per serving.
- **Exercise** — An entry in Mel's exercise catalog (e.g. "Squat", "Tractions", "Course à pied"), with a tracking type that defines what a set records: weight + reps, bodyweight reps (with optional added load or assistance), duration (holds), or distance + duration (cardio). The catalog is pre-seeded and user-extensible.
- **Workout Log** — A training session on a given date, composed of an ordered list of Exercises performed, each with its Sets.
- **Set** — One performed effort of an Exercise within a Workout Log (e.g. 8 reps @ 80 kg, a 45 s plank hold, a 5 km run in 27 min). A Set is "completed" once checked off.
- **Event** — A calendar item with a title, date, optional time range, and optional description.
- **Node** — A vertex in the Idea Graph representing an Entry (Note, Dream, etc.).
- **Edge** — A connection between two Nodes, detected automatically by the graph engine via embedding similarity.
- **Dashboard** — The home surface ("Accueil" on mobile) aggregating today's summary: today's and upcoming Events, nutrition totals vs. targets, weight trend, workout progress and watch activity.
- **Offline Mode** — The mobile app state when the PC backend is not reachable; Entries are queued locally for Sync.
- **Sync** — The process by which mobile offline Entries are reconciled with the PC-hosted backend when both devices share the same local network.
- **Person** — A directory entry representing someone in Mel's real life: name, optional photo, optional useful links (phone, email, GitHub, LinkedIn, website), relation type, free note.
- **Mention** — A manual link created via `@mention` between an Entry (Note, Dream, or Event) and a Person, allowing Mel to reopen a Person's profile and see everything that references them.
- **Dictation** — A voice capture made through a one-gesture entry point (FR-32). Its transcript is kept verbatim and immutable; the AI works on a copy.
- **Item** — A typed piece of knowledge the AI extracts from a Dictation or Note: Task, Person Fact, Place, Recipe draft, Knowledge Card, Coding Stumble or Job Application. One Dictation can yield several Items; each links back to its source.
- **Task** — An Item describing something to do, with an optional due date and time; a dated Task is a reminder.
- **Person Fact** — A short fact attached to a Person's card (e.g. "part à Lyon en mars", a birthday).
- **Place** — A card for a location that matters to Mel (name, optional address, facts), structured like a Person.
- **Knowledge Card** — A short, rewritten note of something Mel learned, meant to be revised.
- **Coding Stumble** — A Knowledge Card recording a coding problem Mel hit: problem, fix, project, and context (school or work).
- **Job Application** — A record of one application: company, role, date, status, interviews, and notions stumbled on.
- **Resurfacing** — NEXUS bringing an Item back unprompted at the moment it is useful (before an Event, on a card, on Accueil).
- **AI Activity Log** — The list "Ce que l'IA a fait": every action the AI took, each with one-tap undo.
- **Dev Digest** — The five daily developer articles selected by Mel's own scheduled Claude task, shown on Accueil. *(Glossary terms from Dictation onward added 2026-09-25.)*

---

## 4. Features

### 4.1 Quick Capture

**Description:** The fastest path to saving a thought. Available on web from the Dashboard and main screens; on mobile, from the home-screen widget and the Esprit space. Accepts text or voice input; the system assigns a category tag automatically. Realizes UJ-1, UJ-3.

**Functional Requirements:**

#### FR-1: Text quick capture and note management
Mel can type a free-text Note from any main screen and save it in one tap. The system timestamps the entry automatically. Mel can also edit or delete any existing Note after creation.

**Consequences (testable):**
- Entry appears in the Notes list within 1 second of saving.
- Entry carries a creation timestamp matching the save moment (UTC).
- Edited Notes preserve their original creation timestamp and display a last-modified timestamp.
- Deleted Notes are removed immediately from all views.

#### FR-2: Voice capture with transcription
Mel can record a voice note; the system transcribes it to text *(amended 2026-09-25: with the Gemini API — the local Whisper `base` mangled names and apostrophes; Whisper stays as a fallback, Mel's decision)*. When in Offline Mode, the audio file is saved locally and queued for transcription when the mobile reconnects to the PC backend (Sync).

**Consequences (testable):**
- Transcription returned within 5 seconds for clips under 60 seconds when connected.
- Transcribed text is editable before saving.
- In Offline Mode, the entry appears as "pending transcription" until Sync completes; the raw audio is preserved locally and never lost.
- After Sync, the transcription is delivered and the entry is updated in place.

#### FR-3: Automatic category tagging
The system assigns one or more category tags (e.g., "idea", "reflection", "task") to each Note upon creation. The system also detects the language of the Note content automatically and stores it as metadata. [ASSUMPTION A-2: The tagger is rule-based or embedding-based — no language model required.] *(Amended 2026-09-25 — for Dictations, typing is done by the AI sorting of FR-33; FR-3 tags remain for all Notes.)*

**Consequences (testable):**
- Every saved Note has at least one tag.
- Every saved Note has a detected content language stored (e.g., `fr`, `en`, `es`).
- Tags are visible on the entry and filterable in the Notes list.

#### FR-4: Mobile quick-capture widget
Mel can create a Note or Dream entry from a mobile home-screen widget without opening the app. *(Amended 2026-09-25 — the Android widget becomes one-press voice recording, see FR-32; iOS is not a target.)*

**Consequences (testable):**
- Widget available on Android.
- Entries created from the widget are saved in Offline Mode and flagged for Sync.

---

### 4.2 Dream Journal

**Description:** A dedicated space to record Dreams with structured fields, optimised for speed at wake-up. Realizes UJ-3.

**Functional Requirements:**

#### FR-5: Dream entry creation
Mel can create a Dream with: title, narrative (text or voice via FR-2 pipeline), emotions (multi-select from a preset list **plus custom emotions Mel can add himself**), symbols (free tags), and a clarity rating (1–5).

**Consequences (testable):**
- All fields except narrative are optional.
- Mel can create and save a new custom emotion at any time; it persists in his emotion list for future Dreams.
- A Dream created in Offline Mode is queued for Sync with all field data preserved.

#### FR-6: Dream search
Mel can search Dreams by keyword (title or narrative text), emotion tag, or symbol tag.

**Consequences (testable):**
- Search returns results within 1 second for a journal of up to 500 Dreams.

---

### 4.3 Habit Tracker

**Description:** Mel defines personal Habits and tracks them daily or weekly. Visualised with Streaks and a heatmap calendar. Realizes UJ-4.

**Functional Requirements:**

#### FR-7: Habit creation and management
Mel can create a Habit with: name, icon, colour, and frequency (daily or weekly). He can edit or archive Habits.

**Consequences (testable):**
- Archived Habits do not appear in the daily check-in list; their Habit Logs are preserved.

#### FR-8: Daily check-in
Mel can mark a Habit as completed or skipped for the current day from the Habits screen (and from the web Dashboard). *(Amended 2026-09-24 — not on the mobile Dashboard for now, DL-V2-6.)*

**Consequences (testable):**
- Completing a Habit updates the Streak counter immediately.
- A skipped day resets a daily Streak to 0.

#### FR-9: Streak counter and heatmap
Each Habit displays its current Streak and a heatmap calendar (last 90 days) showing completion density.

**Consequences (testable):**
- Heatmap renders for up to 90 days without perceptible lag.

---

### 4.4 Nutrition & Sport

**Description:** Meal and workout logging with an ingredient database. Minimises manual data entry via ingredient search and barcode scanning. Realizes UJ-2.

**Functional Requirements:**

#### FR-10: Ingredient search
Mel can search for a food item by name; the system queries the Ingredient API and returns a list of matches with calories and macros.

**Consequences (testable):**
- Results appear within 2 seconds on the local network.
- Each result displays: name, calories, protein, carbohydrates, fat (per 100g or per serving).

#### FR-11: Barcode scan
Mel can scan a product barcode with his phone camera to retrieve the matching Ingredient from the API. [ASSUMPTION A-6: Open Food Facts is the Ingredient API — free, open-source, supports text search and barcode lookup, strong coverage of French products.]

**Consequences (testable):**
- Barcode resolves to an Ingredient within 3 seconds on a local network connection.
- If the barcode is not found, the system shows a "not found" message and allows manual entry.

#### FR-12: Meal log
Mel can add one or more Meal Entries to a daily Meal Log, specifying meal type (breakfast, lunch, dinner, snack), quantity, and unit. The system calculates daily calorie and macro totals.

**Consequences (testable):**
- Daily totals update immediately after each Meal Entry is saved.
- Meal Entries can be edited or deleted after saving.

#### FR-13: Workout log (set-by-set)
Mel can create a Workout Log (name, date, optional note and perceived effort 1–10), add Exercises from his catalog (or create a new one inline), and record each Set individually according to the Exercise's tracking type: reps + weight (strength), reps with optional added load or assistance (calisthenics), duration (holds), or distance + duration + optional elevation (cardio). He can start a new session from scratch or by repeating a past session, which pre-fills its exercises and sets as not-yet-completed. *(Rewritten 2026-09-23 — see sprint-change-proposal-2026-09-23.md.)*

**Consequences (testable):**
- Each Set is stored individually; a session may mix strength, calisthenics and cardio.
- Cardio Sets display the computed pace (min/km) and, for cycling, speed (km/h).
- Repeating a session pre-fills the same exercises and set targets; only Sets Mel checks off count as performed.
- The catalog ships with common exercises in French; Mel can add, rename, and archive his own.
- A Workout Log with at least one completed Set appears in the Dashboard summary for its date.
- Creating and editing a Workout Log works fully in Offline Mode (FR-25).

#### FR-14: Daily nutrition targets
The Dashboard and Nutrition screen display daily calorie and macro totals vs. Mel's configured targets.

**Consequences (testable):**
- Targets (calories, protein, carbohydrates, fat) are configurable in user preferences.
- Summary shows progress indicators for each target.

#### FR-30: In-session logging aids (mobile)
While logging a session on mobile, Mel sees for each Set the performance from the last session containing that Exercise, can check a Set off in one tap, and has three timers: a rest timer that starts when a Set is checked off (duration configurable per Exercise), a session stopwatch from start to finish, and a stopwatch that fills in the duration of a hold Set.

**Consequences (testable):**
- Previous performance is available offline.
- The rest timer signals its end with a short sound that respects the phone's silent mode (no vibration), including when the app is in the background; the screen is kept awake during a session. *(Amended 2026-09-23, UX decision DL-UX-15.)*
- Timers survive the screen locking and the app being backgrounded.
- The session duration is stored on the Workout Log when Mel finishes the session.

#### FR-31: Exercise progression
Mel can open any Exercise and see its history and a progression chart over time: estimated one-rep max (weight + reps), best set in reps (bodyweight), longest hold (duration), or best pace (cardio).

**Consequences (testable):**
- Only completed Sets count toward progression.
- The chart renders on both web and mobile.

---

### 4.5 Calendar

**Description:** A personal standalone event calendar integrated into NEXUS. Visible as a Dashboard widget and as a full calendar view. Also accessible as a mobile home-screen widget. Realizes UJ-4.

**[NON-GOAL for MVP]:** No sync with Google Calendar, Apple Calendar, or any external calendar system.

**Functional Requirements:**

#### FR-15: Event creation and management
Mel can create an Event with: title, date, optional start/end time, and optional description. He can edit or delete Events.

**Consequences (testable):**
- All-day Events and timed Events are both supported.
- Past Events remain visible in the calendar history.

#### FR-16: Calendar views
The calendar screen offers a monthly view and a weekly view.

**Consequences (testable):**
- Tapping a day in the monthly view shows Events for that day in a detail panel.

#### FR-17: Dashboard calendar widget
The Dashboard displays today's Events and upcoming Events for the next 7 days.

**Consequences (testable):**
- Widget updates without a page refresh.

#### FR-18: Mobile calendar widget
Mel can view today's Events and create a new Event from a mobile home-screen widget.

**Consequences (testable):**
- Widget available for iOS and Android.
- Events created from the widget are saved in Offline Mode and synced.

---

### 4.6 Idea Graph

**Description:** A visual, interactive map of how Notes, Dreams, and other Entries connect. Edges are detected automatically via embedding similarity in a background process. Realizes UJ-5.

**[NON-GOAL for MVP]:** The Idea Graph is not available in Offline Mode — it requires a live connection to the PC backend.

**Functional Requirements:**

#### FR-19: Automatic edge detection
The system analyses Entries and creates Edges between semantically similar Nodes using an embedding model. [ASSUMPTION A-3: The embedding model (Gemini `gemini-embedding-2`, 768 dimensions) is called by a background job on the PC; the same embeddings serve the chat's retrieval (FR-41).] *(Amended 2026-09-24 — Gemini replaces Ollama, sprint-change-proposal-2026-09-24-gemini.md.)*

**Consequences (testable):**
- Edges are computed asynchronously; the graph updates without blocking the UI.
- Only Edges above a configurable similarity threshold are shown; the default threshold yields ≤ 20 Edges per Node.

#### FR-20: Interactive graph navigation
Mel can pan, zoom, click a Node to open its Entry, and filter the graph by Entry type.

**Consequences (testable):**
- Graph renders up to 500 Nodes without perceptible lag on the host PC.
- Clicking a Node opens the full Entry view.

---

### 4.7 Dashboard

**Description:** The home screen aggregating today's information. The first screen opened on both web and mobile. Realizes UJ-4.

**Functional Requirements:**

#### FR-21: Dashboard widgets
The Dashboard displays: today's Events + next 7 days, daily nutrition totals vs. targets (calories remaining + macros), the weight trend (estimated weight), workout progress per routine, and the watch's daily activity (steps, sleep, active kcal). *(Amended 2026-09-24 — pending Habits, active Streaks and latest Notes leave the mobile Dashboard for now, DL-V2-6 / DL-V2-20; the web Dashboard keeps its current widgets until the web redesign.)*

**Consequences (testable):**
- Dashboard loads within 2 seconds on the host PC.
- Each widget is independently accurate — stale data from one widget does not block others.

#### FR-22: Quick-capture access
Quick Capture is reachable in one step: on mobile from the Android home-screen widget (FR-4) and the Esprit space's compose field; on web from the Dashboard's Quick Capture button. *(Amended 2026-09-24 — no permanent capture button in the mobile shell, DL-V2-13 / DL-V2-14. Amended 2026-09-25 — voice capture also from the Quick Settings tile and app shortcut, FR-32; Accueil gains the "à revoir" tile, FR-39.)*

**Consequences (testable):**
- From the phone's home screen, a Note can be saved without opening the app.
- In the app, Esprit → Notes opens with the compose field visible without scrolling.

---

### 4.8 Authentication

**Description:** Secure single-user authentication with optional 2FA. [ASSUMPTION A-4: V1 is single-user; the account is created once at setup. No self-registration flow is needed.]

**Functional Requirements:**

#### FR-23: Login with JWT
Mel authenticates with email + password. The system issues a short-lived access token (15 min) and a rotating refresh token (7 days).

**Consequences (testable):**
- Expired access token triggers a silent refresh without interrupting the session.
- Expired refresh token redirects to the login screen.

#### FR-24: 2FA (TOTP)
Mel can enable TOTP-based 2FA compatible with standard authenticator apps.

**Consequences (testable):**
- 2FA can be enabled and disabled from account settings.
- Login with 2FA enabled requires the TOTP code after password validation.

---

### 4.9 Mobile Offline Sync

**Description:** The mobile app operates in Offline Mode when the PC backend is unreachable. Entries are queued locally and synced automatically when both devices join the same local network. Realizes UJ-2, UJ-3.

**Functional Requirements:**

#### FR-25: Offline data creation
All create operations (Notes, Dreams, Meal Entries, Habit check-ins, Events, Workout Logs and their Sets) are available in Offline Mode.

**Consequences (testable):**
- Offline Entries are stored in local mobile storage with a `pending_sync` flag.
- No data is lost if the app is force-closed before Sync.

#### FR-26: Automatic sync on reconnection
When the mobile app detects the PC backend is reachable on the local network, it automatically syncs all pending Entries.

**Consequences (testable):**
- Sync completes within 10 seconds for a backlog of up to 50 Entries.
- Sync conflicts (same Entry modified on both sides) are resolved by last-write-wins; conflicts are logged. [ASSUMPTION A-5: Conflict frequency is negligible for a single-user system.]

#### FR-27: Sync status indicator
The mobile app displays a visible indicator when in Offline Mode, when Sync is in progress, and when Sync completes.

**Consequences (testable):**
- Indicator is visible without navigating away from the current screen.

---

### 4.10 Personnes & Relations

**Description:** A directory of people in Mel's life, kept intentionally minimal, with manual linking from Notes, Dreams, and Events via `@mention`. Answers a core personal need identified in product research: staying present and attentive in relationships without relying on memory alone.

**Functional Requirements:**

#### FR-28: Person creation and management
Mel can create a Person with: name (required), photo (optional), a free-form list of useful links (phone, email, GitHub, LinkedIn, website — each optional), a relation type (free text), and a free note. Mel can edit or delete a Person at any time (with consent from the person obtained out-of-band, before creation).

**Consequences (testable):**
- Only `name` is required; all other fields may be left empty.
- Deleting a Person removes the profile but does not delete the Notes/Dreams/Events that mentioned them — the Mention link is simply removed.
- Person list is searchable by name.

#### FR-29: Manual @mention tagging
Mel can tag one or more Persons via `@mention` while creating or editing a Note, Dream, or Event. Each Person's profile displays all Entries that mention them.

**Consequences (testable):**
- Typing `@` in a Note/Dream/Event text field opens a picker filtered by existing Person names.
- A tagged Entry appears on the mentioned Person's profile within 1 second of saving.
- Removing a mention from an Entry removes it from the Person's profile view immediately.

**[NON-GOAL for V1]:** ~~No automatic entity extraction or AI-driven profile enrichment from note content~~ *(reversed 2026-09-25 — the AI attaches Person Facts and creates Persons from Dictations, FR-35; manual `@mention` stays)*. Birthday reminders are in scope (FR-35, FR-40); "haven't spoken in a while" nudges stay deferred to V1.5.

---

### 4.11 Note-Centred Second Brain *(Added 2026-09-25)*

**Description:** The note becomes the entry point of NEXUS. Mel dictates in one gesture; the AI (Gemini) sorts each Dictation into typed Items, rewrites them short, links them, and brings them back at the right moment — through notifications, on cards and on Accueil. Mel can question and be coached through a chat over his notes, meals and workouts. The AI acts alone on additive changes and asks before destructive ones. Mobile (Android) only. Realizes UJ-6, UJ-7.

**Functional Requirements:**

#### FR-32: One-gesture voice capture
Mel can start a voice Dictation in one gesture from outside the app: a Quick Settings tile, a one-press home-screen widget (FR-4), and an app shortcut ("Dicter une note", long-press on the icon). Recording starts immediately; stopping saves it. [ASSUMPTION A-9: Voice launch through "Ok Google" opening the app shortcut, and a HyperOS gesture, are verified on Mel's phone (the target phone) and adopted only if they work — no custom always-listening wake word.]

**Consequences (testable):**
- From the locked or home screen, recording starts within one gesture plus at most one unlock.
- A Dictation saved offline keeps its audio and is transcribed (FR-2) then sorted (FR-33) once the PC is reachable; audio is never lost.
- The Dictation's transcript is stored verbatim and cannot be modified by the AI.

#### FR-33: AI sorting into typed Items
After transcription, the AI reads each Dictation (and each Note written in the app) and creates zero or more Items of the types defined in FR-34 to FR-38, each with a short rewritten text and a link to its source. What does not fit a type stays a plain Note with its FR-3 tags.

**Consequences (testable):**
- One Dictation can yield several Items of different types.
- Every Item opens its source Dictation or Note in one tap.
- Items appear within 1 minute of transcription when the AI quota allows; when the quota is reached, sorting is queued and retried, never dropped.

#### FR-34: Tasks and reminders
The AI creates a Task when Mel says something to do, with a due date and time when one is said ("jeudi", "avant vendredi", "demain 18h"). Mel can see open Tasks, check them off, edit or delete them.

**Consequences (testable):**
- Relative dates are resolved against the Dictation's date ("avant vendredi" → due Thursday).
- A dated Task triggers a local notification at its due time (FR-40).
- Checked-off Tasks leave the open list and remain searchable.

#### FR-35: Person Facts and Places
When a Dictation mentions a Person, the AI attaches the fact to that Person's card, creating the Person if new. Places work the same way, as their own card type. A birthday becomes a yearly reminder.

**Consequences (testable):**
- A Person's card lists its facts newest first, each linked to its source.
- A Person or Place created by the AI is marked as such in the AI Activity Log and can be undone (FR-42).
- Two Persons are never merged without Mel's confirmation.

#### FR-36: Knowledge Cards and Coding Stumbles
The AI turns something learned into a short Knowledge Card, and a coding problem into a Coding Stumble (problem, fix, project, school or work context). Mel can browse, search and edit cards; the original Dictation stays attached.

**Consequences (testable):**
- Each card is at most a few sentences; the full original is one tap away.
- Coding Stumbles can be filtered by project and by context (school / work).

#### FR-37: Job applications
The AI records job applications and their updates from Dictations: company, role, date, status (applied, interview, offer, rejected), interviews, and the notions Mel stumbled on during interviews.

**Consequences (testable):**
- A later Dictation about the same company updates the existing application instead of creating a duplicate.
- Notions stumbled on during an interview become Knowledge Cards linked to the application.

#### FR-38: Recipes from dictation
When Mel describes a recipe, the AI proposes a Recipe draft (ingredients and quantities matched to the ingredient database); Mel reviews it and saves it as a regular NEXUS recipe, loggable to a meal in one tap.

**Consequences (testable):**
- The draft is never logged to a meal automatically.
- Unmatched ingredients are shown as such for Mel to resolve.

#### FR-39: Resurfacing
NEXUS brings Items back when they are useful: before a calendar Event of a known kind (job interview, code correction), the relevant Knowledge Cards, Coding Stumbles and application notes; on a Person's or Place's card, everything noted about them; when adding a meal, matching saved recipes; on Accueil, an "à revoir" tile with due Tasks and a card to revisit. [ASSUMPTION A-10: The Event's kind is inferred by rules from its title and description ("entretien", "correction", "soutenance"…); Mel can correct it from the revision screen.]

**Consequences (testable):**
- For an interview or correction Event, a revision list is ready by 18:00 the evening before (or at creation if the Event is sooner).
- The "à revoir" tile shows at most 3 entries and hides when there is nothing to revisit.

#### FR-40: Local notifications
The phone shows local notifications for dated Tasks, birthdays and pre-Event revision lists (FR-39). Notifications are scheduled on the phone, so they fire without the PC being reachable once scheduled.

**Consequences (testable):**
- A notification opens the Task or revision list it refers to.
- Mel can turn each notification kind off in Réglages.
- Notifications respect the phone's Do Not Disturb setting.

#### FR-41: Chat over notes, meals and workouts
In Esprit → Chat, Mel asks questions in plain French — what he noted about something, why his weight is stalling, ideas from this month's notes — and gets an answer grounded in his Notes, Dreams, Items, meals, weigh-ins and workouts, with the sources listed. Answers may include advice and encouragement based on his real progress. *(Mel, 2026-09-25: Dreams are left out of the chat for now — Notes, Items and health data only.)*

**Consequences (testable):**
- Each answer lists its sources; tapping one opens it.
- Asking about something noted weeks earlier returns it on the first try in most cases.
- Offline or over quota, the chat shows a clear French message ("hors ligne", "limite atteinte, réessaie dans un moment") instead of failing silently.

#### FR-42: Graded autonomy and AI Activity Log
The AI acts alone on additive, reversible changes (classify, rewrite a copy, link, create a Task, Person, Place or card, attach a fact, propose a recipe draft). It asks Mel first before anything destructive or overwriting (delete anything; modify meals, workouts, weigh-ins or Events; merge Persons; overwrite a field Mel wrote). Every AI action is listed in "Ce que l'IA a fait" with one-tap undo.

**Consequences (testable):**
- Undo restores the exact prior state, including links.
- No AI action modifies a Dictation transcript or a field Mel wrote without his explicit confirmation.
- A confirmation request can be accepted or refused from the log.

#### FR-43: Dev Digest on Accueil *(next release)*
Accueil shows the day's five Dev Digest articles (title, source, link). Dictating or tapping "à garder" on one turns it into a Knowledge Card. *(Source, 2026-09-25: Mel's mailbox — the task runs in the cloud and e-mails the digest; see OQ-4.)*

**Consequences (testable):**
- The tile shows only today's digest and hides when none arrived.
- Opening an article uses the phone's browser.

### 4.12 Coach *(Added 2026-09-25 — Mel: bilan, alertes, liens notes ↔ santé; tone "coach sportif motivant")*

**Description:** Beyond the chat, NEXUS coaches Mel from his own data: a weekly review, alerts when a trend drifts, and links between what he notes and how he trains and eats. Energetic and motivating, always backed by his numbers.

#### FR-44: Weekly review
Every Sunday evening, NEXUS writes a short review of the week — 2–3 wins with numbers, one thing to improve, one concrete tip for next week, a motivating line — from meals vs targets, weigh-ins, workouts, sleep and steps, notes and tasks done. A notification says it's ready; the review opens from Accueil.

**Consequences (testable):**
- Generated Sunday 19:00 (Paris); a template review is produced when the AI is unavailable.
- Only the last 7 days count; every figure comes from Mel's data.

#### FR-45: Trend alerts
NEXUS detects drifting trends (low protein, calories above target, no workout for 6+ days, weight flat for 3 weeks, short sleep) and raises an alert with one concrete tip.

**Consequences (testable):**
- Detection by rules (no AI quota); the same kind is not raised again within 7 days.
- At most one alert notification a day; alerts can be dismissed; the notification can be switched off.

#### FR-46: Notes ↔ health links
When a note mentions pain, fatigue, hunger or sleep, NEXUS relates it to recent workouts and meals and surfaces the link as an insight (e.g. a knee noted sore twice after leg days).

**Consequences (testable):**
- Only notes matching the body/health keywords are sent for this analysis.
- No link is shown when the AI finds none.

---

### 4.13 La Voie — Terre *(Added 2026-09-26 — Mel: Musashi's five rings, the Earth ring first)*

The Earth scroll of *Gorin no sho* is the foundation: daily practice. NEXUS makes it a small daily loop on Accueil. The other four rings (Water, Fire, Wind, Void) are later.

#### FR-47: Daily socles
Mel's foundation habits ("socles"): Marcher 10 000 pas, Études ou travail, Sport, Apprendre des notions d'échecs, Faire du crochet. They are daily habits flagged `socle`. Two check themselves: steps ≥ the daily step goal (adjustable, default 10 000) and a workout with at least one completed set. They are also re-checked at 23:50 Paris. The others are checked by hand (offline-capable). Each socle shows its own streak, and the card shows the streak of complete days (every socle done).

#### FR-48: Principle of the day
One of the nine principles of the Earth scroll per day (rotating), each with a question to carry through the day.

#### FR-49: Evening examen
From 18:00, the card offers the examen: a dictation showing three questions ("Ai-je pratiqué ? Qu'ai-je vu de vrai ? Qu'ai-je fait d'inutile ?"). The note is kept like any other and the day is marked examined. A local notification comes at 21:30 unless the examen is already done (switch in Réglages → Rappels). The Sunday review counts complete days and examens.

### 4.14 La Voie — Eau *(Added 2026-09-26 — Mel: "Lance l'Eau")*

The Water scroll is form and adaptability: the practice bends so it doesn't break.

#### FR-50: Learnings per socle
A learning dictated from a socle (chess, crochet…) becomes notions filed under that socle. The notions come from the AI sort; if the sort draws none, the note itself becomes one. Any dictation's notion is also filed under a socle when the sort recognises it. Each socle shows its count and a list of its notions.

#### FR-51: Minimal version
Each socle has a minimal version (e.g. "1 problème d'échecs"). After two missed days in a row, the card offers it instead of letting the streak drop.

#### FR-52: Sunday adjustment
The weekly review proposes a new step goal when the week's average (at least 4 days of data) is well above it (+15 %) or far below it (−30 %). The proposal is rounded to 500 and applied in one tap.

### 4.15 La Voie — Feu *(Added 2026-09-26 — Mel: "Lance le Feu : finir le portfolio d'ici fin octobre")*

The Fire scroll is the fight itself: take the initiative and keep it until the deadline.

#### FR-53: One battle at a time
A battle is an objective with a deadline. Its steps are ordinary tasks, so they keep their reminders. Steps are added by hand or dictated: the AI sort links a task that serves the battle under way. Mel ends a battle as won or abandoned, or pushes its deadline back.

#### FR-54: Pace
Accueil shows the days left, the steps done against the time gone, and the next step. The pace is "en avance", "dans les temps" or "en retard", with a ±15 % margin.

#### FR-55: The coach presses on
The coach speaks at J-14, J-7, J-3 and J-1. When the battle falls behind, it speaks at most once every 5 days, and once when the deadline has passed. These are coach alerts, notified like the others. The Sunday review mentions the battle.

### 4.16 La Voie — Vent *(Added 2026-09-26 — Mel: "Lance le Vent")*

The Wind scroll is knowing the other schools: what books, videos, articles and other people teach.

#### FR-56: The school of a notion
A notion may carry its source ("appris de"), which the AI sort picks up from the dictation. When the source is someone Mel knows, the notion is linked to that person and listed on their page. A kept digest article takes its site as source. Editing a notion keeps its source unless it is changed.

#### FR-57: The Vent
Accueil and a Vent screen show this week's lessons from other schools, the schools themselves (by number of notions) and the latest lessons. A button dictates the next one.

#### FR-58: The Sunday question
On Sunday at 18:30, a local notification asks "Qu'as-tu appris d'une autre école cette semaine ?" and opens a dictation that shows the question (switch "Question du Vent"). The Sunday review counts the week's lessons and names their schools.

### 4.17 La Voie — Vide *(Added 2026-09-26 — Mel: "Lance le vide")*

The Void scroll is what lies beyond form: the four rings linked, intuition, letting go.

#### FR-59: The monthly retreat
On the 1st of each month at 09:00 (Paris), the retreat looks back on the previous month, ring by ring, from real figures:

- Earth: socles done / days, full days, evening reviews, workouts.
- Water: notions learnt for the socles.
- Fire: battles and their steps.
- Wind: lessons from other schools.

It ends with what links them (the Void), one thing to let go, and an intention. If Gemini is unavailable, a template is used. A local notification comes at 09:05 (switch "Retraite du mois").

#### FR-60: Letting go
NEXUS suggests what no longer serves:

- a socle done on fewer than 6 of the last 30 days (with its minimal version as the alternative);
- an open task that has had no date for over 30 days;
- a task overdue by more than 14 days.

Steps of the battle under way are never suggested. Mel decides for each: archive (socle), done or delete (task), or keep, which hides it for 60 days. Nothing goes on its own.

#### FR-61: The day of the Void
A switch silences every NEXUS notification until midnight on the phone. It covers reminders and coach alerts.

## 5. Non-Goals (Explicit)

What NEXUS V1 is explicitly **not**:

- **Not an unsupervised AI agent** *(amended 2026-09-25; was "Not an AI assistant")*: the AI sorts, links, resurfaces, answers and coaches (§4.11), but never deletes or overwrites Mel's data without confirmation (FR-42) and never touches the original Dictation.
- **Not a cloud service**: Data is stored on local hardware. No remote server, no public URL, no internet-facing endpoint. The only outbound calls are the Ingredient API and the Gemini API (Cross-Cutting NFRs → Privacy). *(Amended 2026-09-25.)*
- **Not a multi-user platform**: Single user only. No accounts, invitations, roles, or isolated spaces.
- **Not connected to external calendars**: The calendar is standalone — no Google Calendar, Apple Calendar, or CalDAV sync.
- **Not a nagging app** *(amended 2026-09-25; was "Not a notification system")*: local notifications exist only for dated Tasks, birthdays and pre-Event revision (FR-40), timers Mel starts himself (FR-30), and — Mel's decision, Epic 20 — the coach's weekly review and at most one trend alert a day (FR-44, FR-45), each switchable. No remote push, no engagement nudges, no "you haven't opened NEXUS" reminders.
- **Not always listening**: no custom wake word or background microphone; capture starts from a gesture (FR-32).
- **Not web-first**: new capabilities ship on mobile (Android) only; the web app keeps running but is not extended until Mel asks. *(Added 2026-09-25.)*
- **Not a data interchange hub**: No import from Notion, no CSV/PDF export in V1.

Feature scope that is deferred (not absent by principle): configurable Dashboard widget layout, offline Idea Graph, Japanese learning module, life timeline — all V2 or later. (Dark mode ships in V1 on mobile since 2026-09-24.)

---

## 6. MVP Scope

### 6.1 In Scope

- Quick Capture (text + voice via local Whisper, with offline audio queuing)
- Dream Journal (structured, searchable, custom emotions)
- Habit Tracker with Streaks and heatmap
- Nutrition logging (ingredient search + barcode scan via Open Food Facts)
- Sport / workout logging — set-by-set, strength + calisthenics + cardio, mobile in-session logging with timers, exercise progression
- Standalone personal Calendar (monthly/weekly views, Dashboard widget, mobile widget)
- Idea Graph (auto-edges via embeddings, interactive D3.js visualisation)
- Global Dashboard with fixed widgets
- Authentication (JWT + TOTP 2FA, single user)
- Mobile app (iOS + Android via React Native / Expo) with Offline Mode + automatic local Sync
- Web app (Vue.js 3) for PC
- Content language auto-detection (French, English, Spanish) for tagging/search (FR-3) — UI stays French-only in V1
- Personnes directory (profile with photo, name, useful links) with manual @mention tagging in Notes, Dreams, and Events
- Mobile visual identity v2: dark by default (plus light and follow-phone), single orange accent, navigation Accueil · Santé · Sport · Esprit · Menu
- **Next release — the habit loop (2026-09-25):** Gemini as the AI engine (embeddings + chat, replaces Ollama); one-gesture voice capture (FR-32); AI sorting into Tasks, Person Facts, Places, Recipe drafts, Knowledge Cards, Coding Stumbles and Job Applications (FR-33–FR-38); resurfacing and local notifications (FR-39, FR-40); Esprit → Chat over notes, meals and workouts (FR-41); graded autonomy with the AI Activity Log (FR-42)

### 6.2 Deferred to Future Versions

| Feature | Target |
|---|---|
| Multilingual UI (French, English, Spanish interface switching) | V1.5 |
| Dev Digest on Accueil (FR-43) | Release after the habit loop |
| Coaching and motivation beyond the chat (proactive encouragement) | Release after the habit loop |
| Note-to-note links and idea generation from Notes | Release after the habit loop |
| Journal, free ideas | Later |
| "Haven't spoken in a while" relationship nudges | V1.5 |
| Cloud / VPS hosting | V2 |
| External calendar sync (Google, Apple, CalDAV) | V2 |
| Configurable Dashboard widget layout | V2 |
| Remote push notifications | V2 |
| Offline Idea Graph | V2 |
| Data export / import | V2 |
| Multi-user support | V2+ |
| Japanese learning module | V2+ |
| Life timeline view | V2+ |
| Theme customisation beyond dark / light / follow-phone | V2 |
| Web redesign to the v2 identity and navigation (parity: weight, profile, watch pages) | Only if Mel starts using the web |

*(§6.2 amended 2026-09-25: chat, AI extraction into cards and birthday reminders moved into the habit-loop release, §6.1.)*

---

## 7. Success Metrics

*Personal project — lean measurement.*

**Primary:** Mel uses NEXUS daily for at least 3 months without reverting to a separate app for notes, habits, nutrition, calendar, or dreams.

**Counter-metric:** NEXUS must not add friction — if capturing a thought takes longer than opening a standard notes app, the Quick Capture feature has failed its core job.

**Habit loop (added 2026-09-25):**
- **Habit:** Mel dictates on at least 5 days a week, 4 weeks after release.
- **Payback:** in the first two weeks, at least one reminder, one Person Fact and one pre-Event revision actually served him (he says so).
- **Retrieval:** asking the chat about something noted weeks earlier returns it, with its source, on the first try in most cases.
- **Trust:** Mel undoes fewer than 1 AI action in 10 after the first month; no silent data loss.

**Counter-metrics:** the health half keeps working exactly as today (meals, workouts, weight); notifications stay rare enough that Mel never turns them all off.

---

## 8. Open Questions

1. **Ingredient API coverage**: Open Food Facts assumed (A-6). Barcode coverage for French products should be validated with a small spot-check before committing to this API.
2. ~~**Embedding model performance**~~ — resolved 2026-09-24: embeddings move to the Gemini API (FR-19).
3. **Mobile backend discovery**: How does the mobile app locate the PC backend on the local network — fixed local IP, mDNS/Bonjour, or manual configuration? [ASSUMPTION A-7: Manual local IP configuration for V1 — simple but requires one-time setup.]
*(Former OQ-4 and OQ-5 resolved — see FR-2 and FR-5.)*
4. ~~**Where does the Dev Digest task run?**~~ — resolved 2026-09-25 (Mel): in the cloud, delivered by e-mail. NEXUS can't be reached from it, so FR-43 reads the digest from Mel's mailbox (read-only, filtered on the sender).
5. **"Ok Google" and HyperOS voice launch** (A-9): to verify on the target phone. Owner: Mel, during FR-32 testing. Non-blocking — tile, widget and shortcut suffice.
6. **Gemini free-tier quotas**: are the per-minute and per-day limits enough for sorting every Dictation plus the chat? Checked in AI Studio after the Gemini switch. Mitigation already required: queue and retry (FR-33, FR-41).

---

## 9. Assumptions Index

- **A-1** (FR-2): Transcription by the Gemini API (Whisper on the PC as fallback, since 2026-09-25). In Offline Mode, mobile queues audio locally; transcription is delivered after Sync. Raw audio is never lost.
- **A-2** (FR-3): Category tagger is rule-based or embedding-based — no language model required.
- **A-3** (FR-19, FR-41): Embeddings come from the Gemini API (`gemini-embedding-2`, 768 dims), called by a background job on the PC; they serve both the Idea Graph and the chat's retrieval.
- **A-4** (FR-23): V1 is single-user. Account created once at setup; no self-registration flow.
- **A-5** (FR-26): Sync conflicts are rare for a single user; last-write-wins is acceptable.
- **A-6** (FR-11, OQ-1): Open Food Facts is the Ingredient API — free, open-source, supports text search and barcode lookup, strong French product coverage.
- **A-7** (OQ-3): PC backend is located by the mobile app via a manually configured local IP address in V1.
- **A-8** (Cross-Cutting NFRs): The local network (home WiFi) is a trusted environment; HTTPS is not required in V1.
- **A-9** (FR-32): "Ok Google" / HyperOS gesture launch is adopted only if it works on Mel's phone; no custom wake word.
- **A-10** (FR-39): The kind of an Event (interview, correction) is inferred **by rules** from its title and description (no AI quota spent; "entretien voiture" excluded — Epic 18) and correctable by Mel.
- **A-11** (FR-43, OQ-4): ~~push to an endpoint~~ — resolved: the digest is read from Mel's mailbox (read-only, filtered on the sender).

---

## Cross-Cutting NFRs

- **Privacy**: All data is stored on local hardware. No telemetry, no analytics. External calls: the Ingredient API (product lookups, no PII) and, since 2026-09-24, the **Gemini API** for embeddings, sorting and chat — Note, Dream and Dictation content, dictation audio (since 2026-09-25), chat questions and the health data a question needs are sent to Google, under the Gemini API Paid-Services data terms that apply to the free tier in the EEA (not used to improve Google products). The API key lives only in the server's `.env`. *(Decided by Mel — sprint-change-proposal-2026-09-24-gemini.md, brief D-10.)*
- **AI resilience**: an AI outage or quota limit never loses data — Dictations are stored before any AI processing, AI work is queued and retried, and the rest of the app works without the AI.
- **Performance**: Specific targets are defined per FR in §4. General principle: all screens respond without perceptible lag on the host PC under single-user load.
- **Security**: HTTPS not required on local network in V1 [A-8]. JWT + optional TOTP 2FA protect the app from unauthorised local access. Data at rest is encrypted at the OS / filesystem level on the host PC (PostgreSQL and Docker volumes).
- **Multilingual**: UI is French-only in V1 (interface language switching deferred to V1.5, see §6.2). Entry content language is detected automatically and stored as metadata (FR-3); search and tagging are language-agnostic.
- **Offline durability**: No data is lost on mobile if the app is force-closed while in Offline Mode.
