# Addendum — Product Brief NEXUS (note-centred pivot)

Detail behind `brief.md` that belongs in the PRD / architecture rather than the brief.

## A. Capture access — options considered (D-13)

| Option | Verdict | Why |
|---|---|---|
| Custom always-listening wake word ("Ok NEXUS") | **Rejected** | Continuous microphone service: battery drain all day; Android background-microphone restrictions (microphone foreground-service type, permanent notification and mic indicator); unreliable outdoors while walking; heavy to build — Google's own hotword runs on a dedicated low-power chip. |
| Quick Settings tile "Note NEXUS" | **Retained** | One tap from anywhere; cheap, reliable. |
| Home-screen widget, one-press record | **Retained** | Replace today's text-field widget with press-to-record. |
| App shortcut "Dicter une note" (long-press icon) | **Retained** | Also the target for voice launch. |
| "Ok Google" launching the app shortcut | **To verify on device** | Android lets the assistant open app shortcuts by voice; exact French phrasing on the target phone and the Assistant→Gemini transition are unverified. |
| HyperOS gesture / button shortcut | **To verify on device** | the phone’s launcher offers shortcut gestures that can launch an app or shortcut. |
| Watch dictation (Xiaomi / Amazfit) | **Later exploration** | Closed platforms for third-party apps. |

Offline: audio is kept and transcribed by Whisper on the PC when back on the home network (existing FR-2 pipeline); AI processing follows the transcription.

## B. Gemini — data terms (verified 2026-09-24)

From ai.google.dev/gemini-api/terms:

> "If you're in the European Economic Area, Switzerland, or the United Kingdom, the terms under "How Google uses Your Data" in "Paid Services" apply to all Services, including Google AI Studio and unpaid quota in the Gemini API, even though they are offered free of charge."

- **Outside the EEA**, the free tier is used to improve Google products and may be human-reviewed.
- **Privacy:** content still leaves the home network (PRD privacy exception, decided by Mel — D-10).
- **Models:** embeddings `gemini-embedding-2` (768 dims); chat model configurable (Flash-Lite family by default; free-tier availability to check in AI Studio).
- **Quotas:** free-tier limits are per minute and per day, visible only in AI Studio, so processing must queue and retry.

## C. Graded autonomy — agreed rules (D-6, confirmed D-15)

- **Autonomous (additive, reversible):** classify, summarise/rewrite (copy), link, create task / person / place / knowledge card, attach a fact, propose a recipe draft.
- **Ask first (destructive or overwriting):** delete anything; modify existing meals, workouts, weigh-ins, events; merge people; overwrite a card's field Mel wrote.
- **Always:** original dictation immutable; every AI action logged ("Ce que l'IA a fait") with one-tap undo; autonomy can be widened later per action type once trusted.

## D. Daily dev digest — source options (D-9, D-16)

The daily e-mail (5 articles) is produced by **Mel's own scheduled Claude task** (cron). The source is to be decided in the PRD.

**Preferred — (0) the task also pushes the 5 articles to NEXUS** through an authenticated endpoint (e.g. `POST /api/v1/digest` with a dedicated token). No mailbox access at all.

- **Constraint:** if the task runs **locally** on the PC, it reaches NEXUS directly. If it runs **in the cloud**, it can reach NEXUS only if the API is exposed on the internet (a domain appears as an example in Réglages; the hosting/Oracle documents discuss it); otherwise, fall back to the mail.
- **Open point:** where the task runs is still to be confirmed.

**Fallbacks:**

1. Read Mel's mailbox server-side (IMAP or Gmail API with read-only scope, filtered on the sender). Needs credentials/consent and stores mail access on the PC.
2. A forwarding rule from the mailbox to a NEXUS-owned address/endpoint.
3. The digest's web/RSS equivalent, if the service offers one.

## E. PRD amendments implied

- **Privacy NFR:** Gemini.
- **Non-goal "not an AI assistant":** chat + coaching are now in scope.
- **Non-goal "not a notification system":** local notifications for reminders and pre-event revision.
- **FR-4:** the widget becomes one-press record.
- **New FRs:** typed items (tasks, places, knowledge cards, coding stumbles, job applications), resurfacing, AI activity log/undo, dev digest.
