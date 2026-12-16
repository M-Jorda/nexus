---
title: Sprint Change Proposal — Personnes & Relations
date: 2026-07-21
status: approved
source: brainstorming-session-2026-07-21-22-17-19.md
---

# Sprint Change Proposal: Add "Personnes & Relations" Epic

## 1. Issue Summary

**Problem statement:** NEXUS V1 has no way to track the people in Mel's life or link them to
existing Entries (Notes, Dreams, Events). This gap was surfaced during a structured
brainstorming session (2026-07-21), not by a defect in an existing story — it is a new
requirement emerging directly from the product owner's own daily-use reflection.

**Context of discovery:** The idea originated as a specific feature proposal ("a People tab")
and was evaluated with Six Thinking Hats, then generalized via Analogical Thinking and
grounded via Values Archaeology. The session concluded that this feature responds to a real,
previously-unaddressed personal need: staying present and attentive in relationships without
relying on unaided memory. This was rated the strongest emotional driver surfaced across the
entire session — stronger than any of the five other feature ideas generated (weight/photo
tracking, cross-module energy balance, daily activity digest, voice-first chatbot).

**Evidence:** Full session transcript and rationale in
`_bmad-output/brainstorming/brainstorming-session-2026-07-21-22-17-19.md`.

## 2. Impact Analysis

### Epic Impact
- **Epic 10 (Mobile Offline Mode & Auto-Sync):** Not affected. Remains in-progress
  (10.7 in review, 10.8 in backlog) and proceeds independently.
- **New Epic 11 (Personnes & Relations):** Added, covering FR-28 and FR-29. Purely additive —
  no existing epic is modified, resequenced, or invalidated.
- **No future epics existed beyond Epic 10** at the time of this change, so there is no
  epic-ordering conflict to resolve.

### Artifact Conflicts
- **PRD:** No conflict with vision, non-goals, or existing FRs. Requires additions only:
  - §3 Glossary — new terms `Person`, `Mention`.
  - New §4.10 Feature section — FR-28 (Person creation/management), FR-29 (manual @mention
    tagging), with an explicit V1 non-goal excluding AI auto-extraction and proactive reminders.
  - §6.1 MVP In Scope — Personnes directory + manual tagging added to V1 scope.
  - §6.2 Deferred to Future Versions — AI-driven auto-extraction/profile enrichment and
    proactive relationship reminders added at V1.5, alongside the already-deferred AI chatbot.
  - No change needed to §5 Non-Goals — the existing "not a notification system" constraint
    already covers the no-forced-engagement principle validated in the brainstorming session.
- **Architecture:** Additive only, following existing patterns exactly:
  - New `Person` and `Mention` Prisma models (Mention is a generic join table keyed by
    `entryType` + `entryId`, avoiding per-Entry-type foreign keys).
  - New API routes (`/api/v1/people`, `/api/v1/mentions`), new `person-service.ts` /
    `mention-service.ts`, new Zod schema file — same thin-route/service-layer pattern as every
    other domain.
  - New WatermelonDB models (`PersonModel`, `MentionModel`) for mobile offline support, same
    pattern as Epic 10's other five entity types.
  - New web views/components (`PeopleView.vue`, `PersonDetailView.vue`, `MentionPicker.vue`)
    and mobile screens (`people/index.tsx`, `people/[id].tsx`), with `MentionPicker` designed
    as a shared component injected into the existing Note/Dream/Event forms rather than
    requiring those forms to be rewritten.
- **UX:** New screens and a new interaction pattern (`@mention` picker) are introduced.
  Detailed component specs (states, spacing, accessibility) are not authored in this proposal —
  flagged as a follow-up action for a dedicated `bmad-ux` pass before Story 11.3/11.5
  implementation.
- **Other artifacts:** `sprint-status.yaml` updated with the new epic (see §5 below). No CI/CD,
  deployment, or infrastructure impact — Epic 11 reuses the existing Docker Compose /
  monorepo structure with no new services.

## 3. Recommended Approach

**Selected approach: Option 1 — Direct Adjustment (new standalone epic), combined with an MVP
scope expansion (variant of Option 3).**

- **Sequencing:** Epic 11 starts immediately, in parallel with the remaining Epic 10 work
  (10.7 review, 10.8 backlog), per Mel's explicit choice.
- **MVP classification:** Personnes V1 is folded into the PRD's V1 MVP scope (§6.1) rather than
  deferred to a separate V1.1 tier, per Mel's explicit choice — NEXUS's V1 is not considered
  complete until Epic 11 also ships.
- **Rollback (Option 2):** Not viable / not applicable — nothing needs to be reverted; this is
  a purely additive change.

**Rationale:**
- Effort: Medium — the CRUD + offline-sync pattern is already proven across five prior
  domains (Notes, Dreams, Habits, Events, Nutrition); no new architectural primitive is needed.
- Risk: Low — no new technology, no new external dependency, no schema conflict with existing
  models. The only genuinely new pattern is the generic `Mention` join table, which is a small,
  well-understood addition.
- Coordination note: running Epic 11 in parallel with Epic 10's tail end means Mel will have
  two epics open simultaneously for a short period. This is a manageable trade-off, not a
  blocker, given Epic 10's remaining scope is small (one story in review, one in backlog).

## 4. Detailed Change Proposals

### 4.1 PRD — `prds/prd-NEXUS-2026-06-18/prd.md`

**§3 Glossary — addition:**
```
- **Person** — A directory entry representing someone in Mel's real life: name, optional
  photo, optional useful links (phone, email, GitHub, LinkedIn, website), relation type,
  free note.
- **Mention** — A manual link created via `@mention` between an Entry (Note, Dream, or
  Event) and a Person, allowing Mel to reopen a Person's profile and see everything that
  references them.
```

**New §4.10 Feature section — addition (after §4.9 Mobile Offline Sync):**
```
### 4.10 Personnes & Relations

**Description:** A directory of people in Mel's life, kept intentionally minimal, with
manual linking from Notes, Dreams, and Events via `@mention`. Answers a core personal
need identified in product research: staying present and attentive in relationships
without relying on memory alone.

**Functional Requirements:**

#### FR-28: Person creation and management
Mel can create a Person with: name (required), photo (optional), a free-form list of
useful links (phone, email, GitHub, LinkedIn, website — each optional), a relation type
(free text), and a free note. Mel can edit or delete a Person at any time (with consent
from the person obtained out-of-band, before creation).

**Consequences (testable):**
- Only `name` is required; all other fields may be left empty.
- Deleting a Person removes the profile but does not delete the Notes/Dreams/Events that
  mentioned them — the Mention link is simply removed.
- Person list is searchable by name.

#### FR-29: Manual @mention tagging
Mel can tag one or more Persons via `@mention` while creating or editing a Note, Dream,
or Event. Each Person's profile displays all Entries that mention them.

**Consequences (testable):**
- Typing `@` in a Note/Dream/Event text field opens a picker filtered by existing Person names.
- A tagged Entry appears on the mentioned Person's profile within 1 second of saving.
- Removing a mention from an Entry removes it from the Person's profile view immediately.

**[NON-GOAL for V1]:** No automatic entity extraction or AI-driven profile enrichment from
note content — tagging is manual only. No proactive reminders (birthdays, "haven't spoken
in a while") — deferred to V1.5, consistent with the existing no-notification constraint (§5).
```

**§6.1 In Scope — addition:**
```
- Personnes directory (profile with photo, name, useful links) with manual @mention
  tagging in Notes, Dreams, and Events
```

**§6.2 Deferred to Future Versions — table additions:**
```
| AI-driven auto-extraction & profile enrichment from notes (Personnes V2) | V1.5 |
| Proactive relationship reminders (birthdays, "haven't spoken in a while") | V1.5 |
```

### 4.2 Architecture — `architecture.md` / `addendum.md`

**Data Model addition:**
```
Person
├── id, userId, name, photoUrl (nullable)
├── relationType (nullable), note (nullable)
├── links Json (nullable)   // { phone?, email?, github?, linkedin?, website? }
└── createdAt, updatedAt

Mention
├── id, personId, entryType ('note' | 'dream' | 'event'), entryId
└── createdAt
// Generic join table — many-to-many between Person and any Entry type
```

**API Surface addition:**
```
GET    /api/v1/people
POST   /api/v1/people
GET    /api/v1/people/:id
PUT    /api/v1/people/:id
DELETE /api/v1/people/:id
GET    /api/v1/people/:id/mentions
POST   /api/v1/mentions
DELETE /api/v1/mentions/:id
```

**Project Structure addition:**
```
apps/api/src/routes/people/         (index, list, create, get, update, delete)
apps/api/src/routes/mentions/       (create, delete)
apps/api/src/services/person-service.ts
apps/api/src/services/mention-service.ts
apps/api/src/schemas/person-schema.ts
apps/web/src/views/PeopleView.vue, PersonDetailView.vue
apps/web/src/components/people/PersonRow.vue, PersonForm.vue, MentionPicker.vue
apps/web/src/composables/usePeople.ts
apps/mobile/app/people/index.tsx, [id].tsx
apps/mobile/src/hooks/usePeople.ts
apps/mobile/src/offline/models/PersonModel.ts, MentionModel.ts
```

**Requirements-to-Structure Mapping addition:**
```
| Personnes (FR-28–29) | CRUD /people, /mentions | person-service, mention-service | — |
PeopleView, PersonDetailView, MentionPicker | people/index, people/[id] |
```

### 4.3 Epics — `epics.md`

**FR Coverage Map addition:**
```
FR-28: Epic 11 — Person API + Prisma model, web PersonForm, mobile person entry screen
FR-29: Epic 11 — Mention API, MentionPicker component (web + mobile), profile mention list
```

**Epic List addition:**
```
### Epic 11: Personnes & Relations
Mel can create profiles for people in his life and link them to Notes, Dreams, and Events
via manual @mention tagging.
**FRs covered:** FR-28, FR-29
```

**New Epic section addition:**
```
## Epic 11: Personnes & Relations

### Story 11.1: Person & Mention API, Prisma models
As Mel, I want full CRUD for Person profiles and the ability to link them to any Entry,
So that I can build a lightweight directory of people in my life without over-engineering it.

### Story 11.2: Web — People list and profile detail view
As Mel, I want to browse my People directory and open a profile to see everything linked to them,
So that I can quickly refresh my memory before seeing someone.

### Story 11.3: Web — Person form + MentionPicker integrated into Note/Dream/Event forms
As Mel, I want to create/edit a Person and tag people via @mention while writing any entry,
So that linking is a natural part of capturing, not a separate chore.

### Story 11.4: Mobile — People list and profile detail screen
As Mel, I want the same People directory on mobile,
So that I can look someone up before or during a conversation, on the go.

### Story 11.5: Mobile — Person form + MentionPicker integrated into mobile capture forms
As Mel, I want to create Person profiles and tag @mentions from my phone,
So that capture stays fast even for relationship context.
```

Full Given/When/Then acceptance criteria for each story are intentionally left for
`bmad-create-story` to produce at the time each story is started — not fixed prematurely here.

## 5. Implementation Handoff

**Scope classification: Moderate.** This is a net-new, additive epic with no conflicting
in-flight work, but it requires backlog reorganization (`sprint-status.yaml`) and touches
three planning artifacts (PRD, architecture, epics) before implementation stories can begin.

**Handoff:**
1. **This proposal (PRD/architecture/epics edits above)** → apply directly to
   `prds/prd-NEXUS-2026-06-18/prd.md`, `architecture.md`, and `epics.md`.
2. **`sprint-status.yaml`** → add `epic-11` with status `backlog` and its 5 stories at
   `backlog`, alongside the existing `epic-10` (`in-progress`).
3. **Follow-up (before Story 11.3/11.5):** run a `bmad-ux` pass to produce detailed component
   specs for `PersonRow`, `PersonForm`, and `MentionPicker` (states, spacing, accessibility) —
   not authored in this proposal.
4. **Next development step:** `bmad-create-story` for Story 11.1, whenever Mel is ready to
   start (in parallel with Epic 10's remaining stories, per the approved sequencing).

**Success criteria:** Epic 11 ships all 5 stories with the same quality bar as prior epics
(dev-story → code-review cycle per story); PRD/architecture/epics stay internally consistent
with `sprint-status.yaml` at all times.
