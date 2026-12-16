# Epic 11: Personnes & Relations

Mel can create profiles for people in his life and link them to Notes, Dreams, and Events via manual `@mention` tagging, so he can stay present and attentive in his relationships without relying on unaided memory.

## Story 11.1: Person & Mention API, Prisma models

As Mel,
I want full CRUD for Person profiles and the ability to link them to any Entry,
So that I can build a lightweight directory of people in my life without over-engineering it.

**Acceptance Criteria:**

**Given** `POST /api/v1/people` with `{ name, photoUrl, relationType, note, links }`,
**When** created,
**Then** `{ data: Person, error: null }` is returned with `name` required and all other fields nullable.

**Given** `GET /api/v1/people`, when called,
**Then** all Persons for the authenticated user are returned, searchable by `name` via a `?q=` query param.

**Given** `PUT /api/v1/people/:id` and `DELETE /api/v1/people/:id`, when called,
**Then** the Person is updated or removed; deleting a Person removes their profile but leaves the Entries that mentioned them unaffected.

**Given** `POST /api/v1/mentions` with `{ personId, entryType, entryId }`,
**When** created,
**Then** a `Mention` record links the Person to the Entry, and `GET /api/v1/people/:id/mentions` returns it.

**Given** `DELETE /api/v1/mentions/:id`,
**When** called,
**Then** the Mention link is removed without affecting the underlying Entry or Person.

---

## Story 11.2: Web — People list and profile detail view

As Mel,
I want to browse my People directory and open a profile to see everything linked to them,
So that I can quickly refresh my memory before seeing someone.

**Acceptance Criteria:**

**Given** the People sidebar link is clicked, when the People view loads,
**Then** each Person is displayed as a PersonRow with photo (or placeholder), name, and relation type.

**Given** no People exist, when the view loads,
**Then** an empty state is shown: illustration + "No people yet. Add your first person." + CTA.

**Given** a PersonRow is clicked, when the Person Detail view opens,
**Then** name, photo, relation type, links (as clickable items), free note, and all mentioning Entries (Notes/Dreams/Events) are displayed.

**Given** a search input in the People view, when a keyword is typed,
**Then** the list filters in real-time to matching Person names.

---

## Story 11.3: Web — Person form + MentionPicker integrated into Note/Dream/Event forms

As Mel,
I want to create/edit a Person and tag people via `@mention` while writing any entry,
So that linking is a natural part of capturing, not a separate chore.

**Acceptance Criteria:**

**Given** "New Person" is clicked, when the Person form opens,
**Then** fields for name (required), photo upload, links (phone/email/GitHub/LinkedIn/website), relation type, and free note are shown.

**Given** an existing Person is edited, when the form opens,
**Then** all fields are pre-filled and saving calls `PUT /api/v1/people/:id`.

**Given** the Note, Dream, or Event form, when `@` is typed in a text field,
**Then** the MentionPicker opens, filtered by existing Person names as Mel types.

**Given** a Person is selected from the MentionPicker, when the entry is saved,
**Then** a Mention is created linking the Person to that Entry, and it appears on the Person's profile within 1 second.

---

## Story 11.4: Mobile — People list and profile detail screen

As Mel,
I want the same People directory on mobile,
So that I can look someone up before or during a conversation, on the go.

**Acceptance Criteria:**

**Given** the People tab/screen is open, when data loads,
**Then** Persons are displayed as PersonRow items with photo, name, and relation type.

**Given** a PersonRow is tapped, when the Person Detail screen opens,
**Then** the same fields and mentioning Entries as the web detail view are shown.

**Given** the phone is offline, when the People screen is opened,
**Then** Persons and their Mentions are read from the local WatermelonDB store.

---

## Story 11.5: Mobile — Person form + MentionPicker integrated into mobile capture forms

As Mel,
I want to create Person profiles and tag `@mention`s from my phone,
So that capture stays fast even for relationship context.

**Acceptance Criteria:**

**Given** "New Person" is tapped on mobile, when the form opens,
**Then** the same fields as the web Person form are available, optimised for a full-screen mobile layout.

**Given** the CaptureSheet (Note or Dream mode) or the Event form, when `@` is typed,
**Then** the MentionPicker opens as a bottom sheet filtered by Person name.

**Given** the phone is offline, when a Person is created or a Mention is added,
**Then** it is stored in WatermelonDB (`PersonModel` / `MentionModel`) with `pending_sync: true` and synced automatically on reconnect.

---
