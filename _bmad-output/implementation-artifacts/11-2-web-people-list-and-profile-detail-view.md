---
baseline_commit: 1fdaaa3
---

# Story 11.2: Web — People list and profile detail view

Status: done

## Story

As Mel,
I want to browse my People directory and open a profile to see everything linked to them,
So that I can quickly refresh my memory before seeing someone.

## Acceptance Criteria

1. **Given** the People sidebar link is clicked, **when** the People view loads, **then** each Person is displayed as a PersonRow with photo (or placeholder), name, and relation type.
2. **Given** no People exist, **when** the view loads, **then** an empty state is shown: illustration + "No people yet. Add your first person." + CTA.
3. **Given** a PersonRow is clicked, **when** the Person Detail view opens, **then** name, photo, relation type, links (as clickable items), free note, and all mentioning Entries (Notes/Dreams/Events) are displayed.
4. **Given** a search input in the People view, **when** a keyword is typed, **then** the list filters in real-time to matching Person names.

## Tasks / Subtasks

- [x] Task 1 — API client + composables (AC: 1-4)
  - [x] Create `apps/web/src/api/people.api.ts` mirroring `dreams.api.ts` (`list`, `get`, `create`, `update`, `remove`) plus `getMentions(personId)` → `GET /people/:id/mentions`, `createMention`/`deleteMention` → `POST /mentions` / `DELETE /mentions/:id`
  - [x] Create `apps/web/src/composables/usePeople.ts` mirroring `useDreams.ts`: `usePeopleList(query?)`, `usePerson(id)`, `usePersonMentions(id)`, `useCreatePerson`, `useUpdatePerson`, `useDeletePerson`, `useCreateMention`, `useDeleteMention` (invalidate `['people', 'detail', id]` and `['people', 'mentions', id]` on mention mutations)
- [x] Task 2 — `PersonRow.vue` (AC: 1)
  - [x] Create `apps/web/src/components/people/PersonRow.vue` mirroring `DreamRow.vue`'s `EntryRow` composition — photo (`<img>` if `photoUrl`, else an initials/placeholder circle), name, relation type as a `CategoryChip`
- [x] Task 3 — `PeopleView.vue` (AC: 1, 2, 4)
  - [x] Create `apps/web/src/views/PeopleView.vue` mirroring `DreamsView.vue` structure: loading/error/empty states, client-side real-time search filter over the cached list (same rationale as `DreamsView.vue`'s Dev Notes: no network round-trip needed for "real-time")
- [x] Task 4 — `PersonDetailView.vue` (AC: 3)
  - [x] Create `apps/web/src/views/PersonDetailView.vue` mirroring `DreamDetailView.vue`: name, photo, relation type, `links` rendered as clickable items (tel:/mailto:/https:// per `PersonLinkType`), free `note`, and the list of mentioning Entries from `usePersonMentions` (each rendered as a clickable row navigating to `/notes/:id`, `/dreams/:id`, or `/calendar` per `entryType` — Events have no dedicated detail route, same as `CalendarView.vue`'s existing pattern)
- [x] Task 5 — Routing + navigation (AC: 1)
  - [x] **UPDATE** `apps/web/src/router/index.ts` — add `/people` → `PeopleView`, `/people/:id` → `PersonDetailView`
  - [x] **UPDATE** `apps/web/src/components/layout/AppSidebar.vue` — add a "Personnes" nav item (👤, `/people`) to the existing group structure
- [x] Task 6 — Verify (AC: 1-4)
  - [x] `pnpm --filter @nexus/web typecheck`, `pnpm --filter @nexus/web build`

## Dev Notes

### Structural clone of Story 4.2 (Dream list/detail)

Same skeleton/empty/error states, same client-side search-filter pattern (not the API's `?q=`), same Modal-based edit/delete flow deferred to Story 11.3's `PersonForm`. `PersonDetailView` additionally renders the mentions list, which has no Story 4.2 equivalent — closest existing precedent is `GraphView`'s node-detail panel pattern for "render a heterogeneous list of Note/Dream/Event summaries."

### Photo field is a URL, not a file upload

`Person.photoUrl` is a plain string (validated in `person-schema.ts`). This story renders it as an `<img>`; Story 11.3's `PersonForm` accepts it as a pasted URL with a live preview — there is no image upload/storage service anywhere in this codebase (only audio upload for voice notes, via a dedicated `UPLOADS_DIR` + multipart route), and building one is out of scope for "a lightweight People directory... without over-engineering it" (epic's own framing). Documented here as a deliberate scope decision, not a silent gap.

### Mentioning-entry links have no single detail route

Notes/Dreams have `/notes/:id` / `/dreams/:id`; Events do not have a dedicated detail route in this app (`CalendarView.vue` handles events inline via `EventDetail.vue`, no `/events/:id` route exists in `router/index.ts`). `PersonDetailView`'s mention row for `entryType: 'event'` links to `/calendar` (best available destination), not a nonexistent per-event URL.

### Project Structure Notes

New: `apps/web/src/api/people.api.ts`, `apps/web/src/composables/usePeople.ts`, `apps/web/src/components/people/PersonRow.vue`, `apps/web/src/views/{PeopleView,PersonDetailView}.vue`.
Modified: `router/index.ts`, `components/layout/AppSidebar.vue`.

### References

- [Source: epics.md#Story 11.2] — verbatim ACs
- [Source: apps/web/src/views/DreamsView.vue, DreamDetailView.vue] — list/detail pattern this story clones
- [Source: apps/web/src/composables/useDreams.ts] — TanStack Query composable pattern
- [Source: apps/api/src/routes/people/*, apps/api/src/services/mention-service.ts] — Story 11.1's API surface this story consumes
