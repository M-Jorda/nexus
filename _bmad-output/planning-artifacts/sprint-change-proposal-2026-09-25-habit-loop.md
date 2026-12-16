---
title: Sprint Change Proposal — the habit loop, part 1 (Epic 17)
date: 2026-09-25
status: approved
approved: 2026-09-25 (Mel — product questions answered in session; "Go, je veux être le moins dérangé possible")
source: PRD update 2026-09-25 (§4.11, FR-32–FR-42), brief-NEXUS-2026-09-25
mode: batch
---

# Sprint Change Proposal: Epic 17 — capture in one gesture, AI sorting, Mémoire

## 1. Issue Summary
The PRD now makes the note the entry point (§4.11). Epic 16 put Gemini in place; this epic delivers the first half of the habit loop: speak in one gesture, the AI files what was said, Mel finds it in a new **Mémoire** tab and is reminded at the right time. Resurfacing before events, the "à revoir" tile, job applications, recipes from dictation and the dev digest come in the next epic.

## 2. Mel's decisions (2026-09-25)
- Types sorted in this epic: **tasks/reminders**, **person facts + places**, **knowledge cards + coding stumbles**. Job applications and recipe drafts → next epic.
- Dictation stops **only on Stop** (no silence detection).
- Dated task without a time: **two notifications** — 18:00 the day before and 09:00 on the day.
- New **main tab "Mémoire"** (6 tabs: Accueil · Santé · Sport · Esprit · Mémoire · Menu).
- AI activity log ("Ce que l'IA a fait", with undo) **in Esprit**.

## 3. Impact
- **PRD:** none — FR-32–FR-36, FR-40, FR-42 already written; FR-37/38/39/43 stay for the next epic.
- **Architecture:** new Prisma models (Task, Place, Fact, Card, AiAction; Person.birthday; Note.sortedAt), a `sort-queue` BullMQ worker calling Gemini with a JSON response schema, REST routes; mobile `expo-notifications` and a local config plugin (Quick Settings tile + static app shortcut). The Mémoire data is **online-first** in this epic (React Query cache, like Graphe/Chat) — AI-created items are born on the PC anyway; offline sync of these types is deferred. [ASSUMPTION]
- **UX:** Esprit segments become Notes · Rêves · Graphe · Chat · Journal; Recherche stays reachable from the header's search icon (it already is). Mémoire uses the v2 components (SpaceHeader, SegmentedControl, EntryRow).
- **Native:** 17.5 and 17.6 add native code → one APK rebuild at the end of the epic, one device test for Mel.

## 4. Stories (epics.md → Epic 17)
17.1 API — Mémoire data model + AI activity log · 17.2 API — AI sorting worker · 17.3 Mobile — Mémoire tab · 17.4 Mobile — Esprit → Journal · 17.5 Mobile — local notifications · 17.6 Mobile — one-gesture dictation.

## 5. Handoff
Scope: Moderate. Dev in order 17.1 → 17.6; API rebuilt after 17.2; one local APK build after 17.6; Mel tests on device once (tile, widget, shortcut, "Ok Google" if it works, notifications, Mémoire, Journal, Chat from 16.2).
