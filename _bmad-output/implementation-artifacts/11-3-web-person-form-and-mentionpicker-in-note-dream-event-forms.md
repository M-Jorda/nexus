---
baseline_commit: 1fdaaa3
---

# Story 11.3: Web — Person form + MentionPicker integrated into Note/Dream/Event forms

Status: done

## Story

As Mel,
I want to create/edit a Person and tag people via `@mention` while writing any entry,
So that linking is a natural part of capturing, not a separate chore.

## Acceptance Criteria

1. **Given** "New Person" is clicked, **when** the Person form opens, **then** fields for name (required), photo upload, links (phone/email/GitHub/LinkedIn/website), relation type, and free note are shown.
2. **Given** an existing Person is edited, **when** the form opens, **then** all fields are pre-filled and saving calls `PUT /api/v1/people/:id`.
3. **Given** the Note, Dream, or Event form, **when** `@` is typed in a text field, **then** the MentionPicker opens, filtered by existing Person names as Mel types.
4. **Given** a Person is selected from the MentionPicker, **when** the entry is saved, **then** a Mention is created linking the Person to that Entry, and it appears on the Person's profile within 1 second.

## Tasks / Subtasks

- [x] Task 1 — `PersonForm.vue` (AC: 1, 2)
  - [x] Create `apps/web/src/components/people/PersonForm.vue` mirroring `DreamForm.vue`'s Modal-based create/edit shape: `name` (required), `photoUrl` (URL input + live `<img>` preview, see Story 11.2 Dev Notes on scope), `relationType`, `note`, and a repeatable `links` editor (type select + value input, add/remove rows, max 10 per `person-schema.ts`)
- [x] Task 2 — `MentionPicker.vue` (AC: 3, 4)
  - [x] Create `apps/web/src/components/people/MentionPicker.vue` — a `<textarea>` wrapper (drop-in replacement for a plain `v-model` textarea) that detects an `@word` at the caret (scan backward from caret to the nearest whitespace/string-start; if that token starts with `@`, treat the remainder as the filter query), shows a positioned dropdown of `usePeopleList()` names matching the query (case-insensitive `includes`), and on selection replaces the `@query` token with `@Name ` in the text and emits `mention` with the full `Person`. Emits `update:modelValue` for the text itself (two-way bound) so it's a transparent swap for the existing `<textarea v-model="...">` in each form
  - [x] Consumers accumulate emitted `Person`s into a local `mentionedPeople` ref (`Map<personId, Person>`, cleared/reseeded on the same `open`/entity-id `watch` each form already has) — deduping repeat mentions of the same person within one edit session before they ever reach the API
- [x] Task 3 — Integrate into `NoteForm.vue`, `DreamForm.vue`, `EventForm.vue` (AC: 3, 4)
  - [x] **UPDATE** `NoteForm.vue` — swap the content `<textarea>` for `<MentionPicker v-model="content" @mention="onMention" />`
  - [x] **UPDATE** `DreamForm.vue` — same swap on the `narrative` textarea
  - [x] **UPDATE** `EventForm.vue` — same swap on the `description` textarea
  - [x] In each form's `onSubmit`, after the entry is created/updated (its `id` is now known), fire `useCreateMention` once per accumulated person (`Promise.all`, entryType `'note'`/`'dream'`/`'event'` respectively) — fire-and-forget relative to the modal closing (same non-blocking-of-UX treatment as `enqueueOrLog` on the API side: a mention-creation failure must not make the entry save itself look failed, since the entry did save)
- [x] Task 4 — Verify (AC: 1-4)
  - [x] `pnpm --filter @nexus/web typecheck`, `pnpm --filter @nexus/web build`

## Dev Notes

### Why `MentionPicker` is a textarea wrapper, not a separate popup triggered externally

architecture.md describes it as "Shared @mention input, used in Note/Dream/Event forms" (singular component, not input + separate picker). Implementing caret-position detection requires owning the `<textarea>` itself (its `selectionStart`, its `input` event) — a wrapper that renders the textarea internally and forwards `v-model` is the only way to keep each consuming form's diff to a one-line swap instead of duplicating caret-tracking logic three times.

### Mention creation happens after the entry save resolves, using the real entryId

A `Mention` needs a real, persisted `entryId` (`mention-service.ts`'s `assertEntryOwned` looks the row up by id) — it cannot be created before `createNote`/`createDream`/`createEvent`'s mutation resolves. This is why Task 3 fires `useCreateMention` inside `onSubmit`, after `emit('saved', entry)`'s data is available, not during typing.

### Person creation from inside a capture form is out of scope here

AC1/AC2 only requires "New Person" (presumably from `PeopleView`) to open `PersonForm` — there is no AC requiring an inline "create a new Person from the MentionPicker dropdown" shortcut. `MentionPicker` only ever selects from Mel's existing People list; a person who doesn't exist yet must be created via `PeopleView` first, then mentioned. Noted so this isn't mistakenly built as extra unrequested scope.

### Project Structure Notes

New: `apps/web/src/components/people/{PersonForm,MentionPicker}.vue`.
Modified: `apps/web/src/components/notes/NoteForm.vue`, `apps/web/src/components/dreams/DreamForm.vue`, `apps/web/src/components/calendar/EventForm.vue`, `apps/web/src/views/PeopleView.vue` (wires `PersonForm` the same way `DreamsView.vue` wires `DreamForm`).

### References

- [Source: epics.md#Story 11.3] — verbatim ACs
- [Source: apps/web/src/components/dreams/DreamForm.vue] — Modal-based form pattern
- [Source: apps/web/src/composables/usePeople.ts] (Story 11.2) — `usePeopleList`, `useCreateMention`
