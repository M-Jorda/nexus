---
title: Sprint Change Proposal — the habit loop, part 2 (Epic 18) + dev digest (Epic 19)
date: 2026-09-25
status: approved
approved: 2026-09-25 (Mel — "passer à l'epic 18")
source: PRD §4.11 (FR-37, FR-38, FR-39, FR-43), Epic 17 retro-in-flight
mode: batch
---

# Sprint Change Proposal: Epic 18 — things come back; Epic 19 — dev digest

## 1. Summary
Epic 17 files what Mel dictates. Epic 18 makes it **come back when useful** (FR-39) and adds the two remaining types (FR-37 job applications, FR-38 recipes from dictation). Epic 19 brings the daily dev digest (FR-43); OQ-4 was answered today: the digest task runs in the cloud and arrives by e-mail, so NEXUS reads it from Mel's mailbox — the access method is Mel's call and is asked when Epic 19 starts.

## 2. Decisions (defaults, no question needed)
- **Event kind** (interview | correction | none) is inferred **by rules** from the Event title/description ("entretien", "interview", "correction", "soutenance", "évaluation", "peer", …) — no Gemini quota spent — and stored **server-side** (no offline schema change on the phone); Mel can correct it from the revision screen. [A-10 amended: rules instead of AI]
- **Revision list**: interview → the matching application's notions (company named in the Event) then other interview notions; correction → school stumbles then school notions; newest first, 8 max.
- **À revoir** (Accueil tile): due/overdue open tasks (≤ 2) + one card to revisit (least recently reviewed; "revue" marks it).
- **Recipe drafts** match ingredients against CIQUAL only (local, generic foods); unmatched ingredients are flagged for Mel; a draft is never logged to a meal automatically (FR-38).
- **Job applications**: status applied | interview | offer | rejected; a later dictation about the same company updates the existing application (company matched like persons).
- Notifications: interview/correction revision at 18:00 the day before (FR-39), same local mechanism as Epic 17 (exact alarms).

## 3. Stories
- **18.1 API — job applications and recipe drafts from dictation** (models, sort extension, CRUD, undo).
- **18.2 API — resurfacing**: event kind, revision lists, à-revoir, card review.
- **18.3 Mobile — Candidatures and recipe drafts** (Mémoire → Candidatures; Mes recettes → drafts to validate).
- **18.4 Mobile — revision before events and the à-revoir tile** (notification 18:00 the day before, revision screen, Accueil tile).
- **Epic 19 — Dev digest from the mailbox** (planned when started; one question to Mel: mailbox access).

## 4. Handoff
API stories first (deploy after 18.2), then mobile (JS + at most one native change). **No install on Mel's phone without his permission** (Mel, 2026-09-25) — local builds only, then ask.
