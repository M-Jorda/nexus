---
title: "Product Brief: NEXUS — the note-centred second brain"
status: final
created: 2026-09-25
updated: 2026-09-25
inputs:
  - planning-artifacts/prds/prd-NEXUS-2026-06-18/prd.md
  - planning-artifacts/sprint-change-proposal-2026-09-24-gemini.md
  - planning-artifacts/ux-designs/ux-NEXUS-2026-09-24/
---

# Product Brief: NEXUS — the note-centred second brain

## Executive Summary

NEXUS was meant to be Mel's second brain. After fifteen epics it has become an excellent health and training tracker — meals, weight, workouts, watch data — while the part that makes a second brain, the notes, sits unused. Mel's own verdict: "an app to organise my weight loss — which is already very good", but not what he set out to build (D-1).

This brief turns the note into the **entry point of the whole app**. Mel speaks — almost always while walking — and NEXUS does the librarian's work: it understands what was said, files it as the right kind of thing (a reminder, a fact about a person, a recipe, something learned, a coding stumble, a job application), links it to what it relates to, and **brings it back at the moment it is useful** — the evening before an interview, on a person's card, on Accueil. An AI (Gemini, already approved to replace Ollama) does the sorting, rewriting and linking; Mel never files anything by hand.

Why now: the health half is done and tested, the AI backend switch is approved, and the reason notes fail today is known and fixable — nothing comes back out, so no habit forms (D-12).

## The Problem

- **Nothing comes back out.** A note written today disappears into a list; nothing resurfaces it, links it, or acts on it. Writing never pays off, so Mel stopped writing (D-12).
- **Capture is too far away.** Dictating means opening the app and going to Esprit; the home-screen widget opens a text field. Mel's thoughts come while walking (D-13) — any friction and the thought is gone.
- **The rest of the app cannot use what Mel knows.** Meals, workouts and weight are rich data, but nothing connects them to what Mel notes ("knee sore after squats", "loved this recipe"), and nothing turns them into advice or encouragement.
- **Specific knowledge gets lost at the worst time:** the notion he stumbled on in the last interview, the bug he fought before a code correction, what a friend told him last month.

## The Solution

**1. Capture in one gesture, from anywhere (D-13).** A Quick Settings tile, a one-press home-screen widget, an app shortcut, and — to verify on Mel's phone — "Ok Google" opening that shortcut. Speak, release, done. Offline dictations wait and are processed back home (transcription runs on the PC).

**2. The AI sorts every dictation into typed items (D-4, D-5).** One dictation can yield several items. First types:

- **Reminder / task** — with a date when one is said ("jeudi", "avant vendredi").
- **Person fact** — attached to the person's card (created if new); birthdays become reminders.
- **Place** — a new card type like people.
- **Recipe** — structured (ingredients, quantities) and proposed as a NEXUS recipe with CIQUAL values, loggable to a meal in one tap.
- **Learned notion** — a short, rewritten knowledge card.
- **Coding stumble** — problem, fix, project; tagged for school or work corrections.
- **Job application** — company, role, date, status, interviews, notions stumbled on.

The original dictation is always kept verbatim; the AI works on a rewritten, shorter copy.

**3. It comes back when useful — this is the core (D-8, D-12).**

- **Before an event:** the evening before a job interview or a code correction in the calendar, a notification with the notions to revise (past stumbles, by interview type).
- **Dated reminders** as local notifications (D-7).
- **In context:** a person's card shows everything noted about them; a recipe is offered when adding a meal.
- **On Accueil:** a small "à revoir" tile (a due task, a notion to revisit) and, in the next release, the **daily dev digest**: the 5 articles Mel's morning scheduled task already selects (D-9, D-16). Dictating "à garder" on one turns it into a knowledge card.

**4. Ask and be coached (D-5).** In Esprit → Chat, Mel asks in plain French: "what did I note about project X?", "why is my weight stalling?" (crossing notes, meals, workouts), "give me ideas from this month's notes". He also gets encouragement grounded in real progress.

**5. Autonomy with a safety net (D-6).** Mel asked for "full powers"; the agreed version grants them within limits: the AI acts alone on everything additive (filing, summarising, linking, creating a task or a person, proposing a recipe); it asks before anything destructive or that overwrites existing data (meals, workouts, weight); every action is listed in "Ce que l'IA a fait" with undo.

## Who This Serves

One person: Mel — a developer-in-training (school corrections) who also works, is job-hunting, loses weight and trains, and thinks best while walking. Success for him: **he dictates without thinking about it, and NEXUS hands things back before he needs to look for them.**

## Success Criteria

- **Habit:** Mel dictates on at least 5 days a week, 4 weeks after release.
- **Payback:** in the first two weeks, at least one reminder, one person fact and one pre-event revision actually served him (he says so).
- **Retrieval:** asking the chat about something noted weeks earlier returns it, with the source, on the first try in most cases.
- **Trust:** Mel undoes fewer than 1 AI action in 10 after the first month; no silent data loss.
- **Health half unharmed:** meals, workouts, weight keep working exactly as today.

## Scope

**First release — the habit loop:**
- One-gesture capture (tile, widget, shortcut; "Ok Google" if it works on the phone).
- Gemini as the AI engine (approved proposal: embeddings + chat, replaces Ollama).
- AI sorting into: reminders/tasks, person facts, places, recipes, learned notions, coding stumbles, job applications.
- Resurfacing: pre-event revision, dated reminders (local notifications), person cards, "à revoir" tile.
- Esprit → Chat over notes, meals and workouts.
- Graded autonomy with activity log and undo.

**Next:** daily dev digest on Accueil (Mel's own scheduled Claude task can push the 5 articles to NEXUS directly — see addendum D), coaching and motivation beyond the chat, note-to-note links and idea generation (valuable once there is volume).

**Later:** journal, free ideas.

**Out:** web app (D-2); a custom always-listening wake word (D-13); anything multi-user.

## Vision

In a year, NEXUS is the place Mel talks to while walking and the one that remembers for him: it prepares him for interviews and corrections, keeps track of the people and places that matter, turns what he learns into something he can revise, and connects his training and eating to what he actually lives — a second brain in the literal sense, with the health tracker he already loves as one of its senses.
