---
title: Sprint Change Proposal — coaching beyond the chat (Epic 20)
date: 2026-09-25
status: approved
approved: 2026-09-25 (Mel — "Passe au coaching au-delà du chat" + 3 choices)
source: brief (Next: "coaching and motivation beyond the chat"), PRD §6.2
mode: batch
---

# Sprint Change Proposal: Epic 20 — the coach

## 1. Mel's decisions (2026-09-25)
- Forms: **weekly review** (Sunday evening), **trend alerts**, **notes ↔ health links**. No "word of the day".
- Notifications: the weekly review **and** trend alerts (alerts capped at one a day) — both switchable.
- Tone: **"coach sportif motivant"** — energetic, pushes to go further, still factual (numbers from Mel's own data).

## 2. PRD impact
- Non-goal "Not a nagging app" amended: coaching notifications allowed (weekly review; ≤ 1 trend alert a day), both switchable; still no engagement nudges ("tu n'as pas ouvert NEXUS").
- New FR-44 weekly review, FR-45 trend alerts, FR-46 notes ↔ health links.

## 3. Design (defaults)
- Trends are detected **by rules in code** (no quota): protein < 80 % of target over the last 4 logged days; calories > target + 10 % on 4 of the last 5 logged days; no completed workout for 6+ days (when there were workouts in the last 30); weight flat (> −0.2 kg) over 3 weeks with ≥ 3 weigh-ins; sleep < 6 h 30 on average over 5 nights. The same kind isn't raised again within 7 days. Gemini phrases the alert (title + one concrete tip) in the coach's tone; a template text is used when Gemini is unavailable — an alert is never lost.
- Notes ↔ health: after a note is sorted, a cheap keyword filter (douleur, mal, genou, dos, fatigue, crevé, faim, sommeil, blessure…) queues an AI link job: Gemini relates the note to the last 14 days of workouts and meals and returns an insight (or nothing). Stored as a coach alert of kind note_link.
- Weekly review: Sunday 19:00 Paris (BullMQ scheduler), Gemini JSON {title, wins[2–3], improve, tip, motivation} from the week's meals vs targets, weigh-ins, workouts (+ best sets), steps/sleep, notes and tasks done; template fallback.
- Phone: Accueil "Coach" card (latest review of the last 7 days + active alerts, dismissible), review screen; local notification Sunday 19:05 "Ton bilan de la semaine est prêt"; alerts are learnt on foreground and by a background check (expo-background-task, ~every 30 min when Android allows) which posts at most one alert notification a day. Réglages → Rappels: "Bilan de la semaine", "Alertes du coach".
- Native change (expo-background-task) → one APK rebuild; **install only with Mel's permission**.

## 4. Stories
20.1 API — trend alerts and notes ↔ health links · 20.2 API — weekly review + /coach · 20.3 Mobile — Coach card, review screen, notifications.
