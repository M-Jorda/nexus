---
baseline_commit: 1fdaaa3bdf5810ce68b51013bc4ba6a280d5e79f
---

# Story 10.7: Mobile home-screen capture widget

Status: done

## Story

As Mel,
I want a home-screen widget that lets me create a Note without opening the app,
So that capture takes under 5 seconds even from my phone's home screen.

## Acceptance Criteria

1. **Given** the capture widget is installed on the Android home screen (via `react-native-android-widget`), **when** "Nouvelle note" is tapped on the widget, **then** a lightweight capture screen opens as a floating modal card (Expo Router `transparentModal` presentation — dimmed transparent background, no tab bar, no app chrome) with a single text field and a save button. **Revised from the original wording** — see Dev Notes "AC1 correction: Android widgets cannot host a text input" for why "no app launch at all" was never achievable.
2. **Given** text is entered and the save action is confirmed, **then** a `NoteModel` row is written via the existing `useCreateNote()` hook to the same WatermelonDB SQLite file the main app uses (same `pendingSync`/idempotency-key behavior it already has for every other entry point).
3. **Given** the full NEXUS app is opened (or simply left) after widget capture, **when** the Capture Hub's Notes list loads, **then** the widget-created note is visible — trivially true since AC2 writes through the app's own normal hook/table, not a separate mechanism.
4. **Given** the phone is offline when the capture screen is used, **when** the entry is saved, **then** `useCreateNote()`'s existing offline fallback stores it locally with `pending_sync: true` and it syncs automatically the next time the existing sync executor runs (same behavior as every other offline-capable entry point — nothing new to build here).

## Tasks / Subtasks

- [x] Task 1 — Add the widget library and Android config plugin (AC: 1, 2)
  - [x] `pnpm --filter @nexus/mobile add react-native-android-widget` — resolved `^0.21.0`
  - [x] Registered its Expo config plugin in `apps/mobile/app.json`'s `plugins` array (after `expo-build-properties`)
  - [x] iOS not attempted — see Dev Notes "iOS is explicitly out of scope"
- [x] Task 2 — Widget JSX (static button) + minimal task handler (AC: 1)
  - [x] Created `apps/mobile/src/widgets/capture-widget/CaptureWidget.tsx` — single tappable `FlexWidget`/`TextWidget` with `clickAction="OPEN_URI"` → `nexus://widget-capture`
  - [x] Created `apps/mobile/src/widgets/capture-widget/widget-task-handler.tsx` (`.tsx`, not `.ts` — the file needs JSX for `<CaptureWidget />`) — static render on `WIDGET_ADDED`/`WIDGET_UPDATE`/`WIDGET_RESIZED`, no-op on `WIDGET_DELETED`, no database access
  - [x] Registered via `registerWidgetTaskHandler(widgetTaskHandler)` at module scope in `apps/mobile/app/_layout.tsx` (this project's entry is `expo-router/entry`, not a custom `index.js` — module scope of the root layout is the equivalent one-time-setup location, same pattern already used there for `SplashScreen.preventAutoHideAsync()`)
- [x] Task 2b — Deep-linked capture screen (AC: 1, 2, 4)
  - [x] Created `apps/mobile/app/widget-capture.tsx` — multiline `TextInput` + save `Pressable` in a centered card over a `Pressable` dimmed backdrop (tap outside closes, same convention as `NoteEditModal.tsx`), reached as a real route (not a `<Modal>`) so it's addressable by deep link on its own
  - [x] Presentation set via `<Stack.Screen name="widget-capture" options={{ presentation: 'transparentModal', headerShown: false, animation: 'fade' }} />` in `app/_layout.tsx`'s protected stack — confirmed `'transparentModal'` is a valid literal for the installed `react-native-screens@4.25.2` (`StackPresentationTypes` in its type defs), which `expo-router@56.2.15` sits on top of
  - [x] Save calls `useCreateNote().mutateAsync(trimmed)` then closes via `router.canGoBack() ? router.back() : router.replace('/(tabs)')` (handles the cold-start-via-deep-link case where there's no prior screen to go back to)
  - [x] No changes to `apps/mobile/src/offline/*` or `useNotes.ts` — confirmed, none needed
  - [x] `"scheme": "nexus"` already in `app.json`; no extra linking config added or needed
- [x] Task 3 — Register the widget provider (AC: 1)
  - [x] Widget metadata configured directly in the `app.json` plugin entry: `name: "CaptureWidget"`, `label: "Nouvelle note"`, `description`, `minWidth: "180dp"`, `minHeight: "110dp"`, `resizeMode: "horizontal|vertical"` — no `updatePeriodMillis` set (defaults to 0/no periodic refresh, correct for a static button widget)
- [x] Task 4 — Build and verify on the paired physical Android device (AC: 1–4)
  - [x] `tsc --noEmit` clean, `eslint` clean on all new/modified files, local `expo export:embed --platform android --dev false` bundled successfully (1922 modules) before spending an EAS build cycle
  - [x] `npx eas-cli build --profile preview --platform android` — build `ee1b6cea-5ff5-4fba-b28c-a600c16730eb` succeeded
  - [x] Installed on the paired physical device; widget added via long-press-on-home-screen → Widgets → NEXUS; renders correctly
  - [x] Tapped the widget, typed text, saved — Mel confirmed: "j'ai pu ajouter une nouvelle note depuis le widget", no crash. `adb logcat "*:E" ReactNativeJS:V AndroidRuntime:E` captured during the test showed zero output (no errors/exceptions).
  - [x] AC3 confirmed by Mel directly: note visible in the Capture Hub Notes list, editable/deletable via the existing NoteEditModal (Story 10-notes-editing work from earlier this session)
  - [x] AC4 explicitly tested: Mel turned off WiFi, created a note via the widget — confirmed working (stored offline via `useCreateNote()`'s existing fallback, same as every other entry point).

## Dev Notes

### AC1 correction: Android widgets cannot host a text input — discovered during implementation, not anticipated at story-creation time

The original AC1 wording ("a minimal text entry UI opens directly in the widget's own surface, no app launch") assumed Android `RemoteViews` widgets can render an interactive text field in place. They cannot — this is an Android OS platform limitation (confirmed by reading `react-native-android-widget@0.21.0`'s actual exported widget primitives: `FlexWidget`, `TextWidget`, `IconWidget`, `ImageWidget`, `ListWidget`, `OverlapWidget`, `SvgWidget` — no text-input component exists in the library because the underlying Android `RemoteViews` API has none). Corrected design (confirmed with Mel before implementing): the widget shows a single tappable "Nouvelle note" button using the library's special-cased `clickAction: 'OPEN_URI'` (deep link, handled natively before any JS task runs) pointing at `nexus://widget-capture`, a new Expo Router screen presented as a `transparentModal` — a small floating card over a dimmed background, no tab bar, no full app navigation visible. This is the same UX pattern real-world equivalents (Google Keep's, Google Tasks' widgets) use; it is technically an app-process resume/launch, but visually and functionally satisfies the "fast capture without wading through the full app" intent behind the original AC.

This correction also **simplifies** the implementation considerably versus the original plan: the capture screen at `nexus://widget-capture` runs in the app's normal JS process/React tree (not a separate `HeadlessJsTaskService` context), so it can call the existing `useCreateNote()` hook directly — no need to import `database`/`NoteModel`/`newId` into a headless context, no need to re-derive `createNoteOffline`'s field-by-field write, no cross-process `refreshPendingCount` question. The `widget-task-handler.ts` headless handler that IS still required by the library only needs to statically render the widget's appearance (`WIDGET_ADDED`/`WIDGET_UPDATE`) — it never touches the database.

### Scope decision: Android only in this story — iOS is a disclosed gap, not an oversight

The epics.md AC text says "iOS or Android home screen (via Expo WidgetKit / Glance)" and PRD FR-4 says "Widget available for iOS and Android," so the full feature is genuinely cross-platform per the requirements. But this story implements **Android only**, for a concrete, environment-driven reason (matching this project's established disclosure pattern — see `4-5-...md`'s AC4 precedent): iOS WidgetKit widgets run in a completely separate process with **no JS runtime at all** — there is no way to write React/JS code that runs inside a WidgetKit extension. The only viable path (`@bacons/apple-targets` + hand-written Swift App Intents against an App-Group-shared container) requires Xcode and a Mac to build and sign, which — per `deferred-work.md`'s existing note on this exact story ("nécessitent Xcode/Android Studio... indisponibles dans cet environnement sandboxé Linux") — are unavailable here. Android, by contrast, is achievable because `react-native-android-widget`'s widget click action runs inside a `HeadlessJsTaskService` in the **same app process/package** as the main app (no App Group / cross-process IPC needed at all — same SQLite file, same JS bundle can be imported), and this project's EAS Build pipeline + a paired physical Android device were both proven working earlier this session (the babel-decorators fix build). Building and testing the Android half is realistic right now; the iOS half is not. Follow-up story needed once a Mac/Xcode environment is available.

### Scope decision: this story covers Notes only, not Dreams

The story's own title/user-story wording says "create a Note **or** Dream," but all 4 of the epics.md acceptance criteria only describe the Note/`NoteModel` path — none mention Dream or `DreamModel`. Building the Note path exactly as specified, and treating a Dream variant as an unstated extension rather than silently expanding scope, follows this project's "implement what the ACs actually test, flag the rest" convention. If Mel wants a Dream quick-capture widget too, that's additive follow-up work (the `DreamModel` write would need the same headless-task pattern, but a 5-field dream — title/narrative/emotions/symbols/clarity — doesn't fit a "minimal" widget UI as naturally as a single text field does; worth a product conversation, not an assumption).

### The other AC1-wording conflict, flagged for awareness (does not change the plan above)

`EXPERIENCE.md:200-209` (Flow 3, dream widget) describes tapping a widget as launching the **full in-app screen**, not an interactive OS-widget-context form — directly at odds with epics.md's AC1 ("a minimal text entry UI opens (OS widget context)"). Epics.md is this workflow's primary source for ACs (PRD/UX are documented fallbacks), so this story follows epics.md's more specific and more recent wording: a real in-widget text field + button, not a deep-link launcher. Noting the conflict here so the dev agent doesn't "fix" the story toward the simpler deep-link interpretation without knowing it was a deliberate call.

### Network behavior: unchanged from every other capture entry point (superseded by the AC1 correction above)

Because `app/widget-capture.tsx` runs in the normal app process and calls the existing `useCreateNote()` hook verbatim, it gets that hook's existing try-online-then-offline-fallback behavior (`shouldAttemptNetwork()`, `apps/mobile/src/hooks/useNotes.ts:116-138`) for free — same as `CaptureSheet.tsx`'s note path. There is no separate "widget always writes offline" behavior to build; this section originally assumed a headless-task write path that the AC1 correction above replaced.

### Known pre-existing gap this story does NOT need to fix: reconnect-only sync trigger

`apps/mobile/src/offline/network-monitor.ts`'s `onReconnect` only fires on a literal `false → true` `wasConnected` transition (confirmed in code: `wasConnected` starts `null`, so a cold app-start while already online never satisfies `wasConnected === false` and never fires a reconnect event). This means AC4's "syncs automatically when reconnected" already has a real, pre-existing limitation for *every* offline-created entity in this app (not something new this story introduces): if the phone never actually drops connectivity between the widget-write and the next app open, the widget-created note stays `pending_sync: true` until a genuine disconnect→reconnect cycle happens, or the user pulls-to-refresh a list that happens to trigger a sync elsewhere. Do not attempt to fix this as part of 10.7 — it's an epic-10-wide behavior, out of this story's scope, and changing it would affect every entity type, not just notes-from-widget. Flag it to Mel as a candidate for its own follow-up story if it turns out to matter in practice.

### No direct WatermelonDB access needed (superseded by the AC1 correction above)

The original plan required the widget to write `NoteModel` fields directly from a headless context. Since `widget-capture.tsx` now just calls `useCreateNote()` like any other screen, the schema/model details (`apps/mobile/src/offline/models/NoteModel.ts`, `schema.ts`, `id.ts`) are all handled internally by that already-existing, already-tested hook — nothing new to mirror by hand. (For background: `architecture.md:197`'s claim that `pending_sync` is "implicit in WatermelonDB's change-tracking" is inaccurate — it's a plain boolean column managed via the normal Model API per `schema.ts`'s own comment — but this no longer matters for this story's implementation since no code here touches that layer directly.)

### `expo-dev-client` is already installed — this project already crossed the "leave Expo Go" bridge

`apps/mobile/package.json` already lists `expo-dev-client` (`~56.0.23`) as both a dependency and an `app.json` plugin, and `eas.json`'s only build profile (`preview`) already produces an installable APK (proven working this session for the babel-config fix). Adding a second native Android component (the widget receiver/manifest entries) is incremental on top of infrastructure that already exists — no new "first native build ever" risk here, just a bigger native surface.

### No previous story file exists for 10.6 to mine for learnings

Stories for epics 5 through 10 were never given individual story files in `_bmad-output/implementation-artifacts/` (only epics 1-4 have them) — 10.1-10.6 were implemented and reviewed directly, with results summarized only in `sprint-status.yaml`'s narrative log rather than per-story dev-notes files. The relevant established patterns from that log and from reading the actual current code (not the log's prose) are captured directly in this story's Dev Notes above (idempotency-key reuse pattern, `pending_sync` column semantics, `newId()`/`expo-crypto` requirement, `shouldAttemptNetwork()` gating). Git log's 5 most recent commits (`1fdaaa3`, `17441dc`, `4596c45`, `8c9e755`, `6b80696`) are this session's mobile-editing-modals and API bugfix work — not directly relevant to widget scaffolding, no patterns to carry over from them specifically.

### Testing standards: none exist for mobile yet — be honest about verification method

`architecture.md:427-434` describes a co-located-unit-test convention and an `apps/mobile/tests/e2e/` folder, but **neither exists in the actual repo** — no Jest/Vitest config, no test script in `apps/mobile/package.json`, zero `*.test.*` files anywhere in `apps/mobile`. This story does not introduce a mobile test harness (out of scope for a single widget story) — verification is the manual on-device steps in Task 4, same standing limitation noted in every other mobile story this project (e.g., `4-5-...md`: "mobile itself not runtime-verified... no emulator/device in this session" — this story is actually in a *better* position than that precedent since a real paired device is available).

### Project Structure Notes

New files:
```
apps/mobile/src/widgets/capture-widget/CaptureWidget.tsx
apps/mobile/src/widgets/capture-widget/widget-task-handler.ts
apps/mobile/app/widget-capture.tsx
```
The `src/widgets/capture-widget/` location matches architecture.md's intended tree (`architecture.md:878-880`), which did not exist before this story (confirmed zero widget-related files anywhere in `apps/mobile` prior to this work). `app/widget-capture.tsx` is a new top-level route (sibling to `app/_layout.tsx`, `app/(tabs)/`, `app/(auth)/`), not nested under any existing group — it must be reachable by deep link independent of auth/tab state.

Modified:
```
apps/mobile/app.json       — new plugin entry + widget provider config
apps/mobile/package.json   — new dependency: react-native-android-widget
pnpm-lock.yaml
```
No changes needed to `apps/mobile/src/offline/database.ts`, `schema.ts`, or `NoteModel.ts` — the widget reuses the existing schema/model as-is (same table, same columns, no migration).

### References

- [Source: _bmad-output/planning-artifacts/epics.md#Story 10.7] — user story statement and all 4 acceptance criteria (verbatim, lines 1452-1473)
- [Source: _bmad-output/planning-artifacts/epics.md#Epic 10] — epic goal and full context of stories 10.1-10.6 already built (lines 1301-1450)
- [Source: _bmad-output/planning-artifacts/epics.md#UX-DR18] — iOS vs Android platform-delta note explicitly listing "widgets (WidgetKit vs Glance)" as an expected per-platform divergence (line 94)
- [Source: _bmad-output/planning-artifacts/prds/prd-NEXUS-2026-06-18/prd.md#FR-4] — "Mobile quick-capture widget," both-platforms requirement (lines 109-114)
- [Source: _bmad-output/planning-artifacts/prds/prd-NEXUS-2026-06-18/addendum.md] — mobile stack list says "Widgets: Expo Widgets (iOS)" only, narrower than FR-4/epics — noted as a stale/inconsistent doc, not followed literally (lines 36-41)
- [Source: _bmad-output/planning-artifacts/ux-designs/ux-NEXUS-2026-06-18/EXPERIENCE.md] — Flow 3 (dream widget → full-screen launch) conflicts with epics.md's AC1 wording; epics.md followed per this workflow's source precedence (lines 44, 200-209); no widget-specific mockup exists in `mockups/`
- [Source: _bmad-output/planning-artifacts/architecture.md] — mobile stack (lines 112-117), WatermelonDB decision + sync model (lines 193-201, 242-265), the only widget architecture text in the whole doc (lines 313-327), intended folder structure (lines 789-883), mobile testing standards (lines 427-434) — several claims here (implicit `pending_sync`, `sync-queue.ts` filename, existing `tests/` folders) contradicted by actual code, code trusted over doc per each Dev Notes callout above
- [Source: _bmad-output/implementation-artifacts/deferred-work.md] — explicit prior note that 10.7/10.8 are unstarted and env-blocked on native toolchains (line 60)
- [Source: _bmad-output/implementation-artifacts/sprint-status.yaml] — Epic 10 narrative log confirming 10.1-10.6 done, 10.7/10.8 backlog, and "confirmed MVP-required per FR-4/FR-18" (not deferrable)
- [Source: apps/mobile/src/offline/database.ts, schema.ts, models/NoteModel.ts, offline/id.ts] — exact current schema/model/id-generation code the widget must match
- [Source: apps/mobile/src/hooks/useNotes.ts#createNoteOffline] — the exact field-by-field write pattern to mirror (lines 72-86)
- [Source: apps/mobile/src/store/sync.store.ts] — `refreshPendingCount` mechanism and why it still works correctly when re-queried after a widget-only session
- [Source: apps/mobile/app.json, package.json, eas.json] — confirmed zero widget-related plugins/dependencies exist yet; `expo-dev-client` already present; single `preview` Android APK build profile already proven working this session

## Dev Agent Record

### Agent Model Used

Claude Sonnet 5

### Debug Log References

- `pnpm --filter @nexus/mobile exec tsc --noEmit` — clean
- `npx eslint` on all new/modified files — clean
- `npx expo export:embed --platform android --dev false` (local bundle check before spending an EAS build cycle) — 1922 modules, no errors
- EAS build `ee1b6cea-5ff5-4fba-b28c-a600c16730eb` (profile `preview`, Android) — succeeded: https://expo.dev/accounts/jorda-m/projects/mobile/builds/ee1b6cea-5ff5-4fba-b28c-a600c16730eb
- `adb logcat "*:E" ReactNativeJS:V AndroidRuntime:E` captured live during Mel's on-device test (widget add → tap → save) — zero output, no crashes/exceptions

### Completion Notes List

- Implemented Android-only, Notes-only, per the two scope decisions confirmed with Mel before implementation began (see Dev Notes).
- **Mid-implementation correction**: discovered while inspecting `react-native-android-widget`'s actual exported components that Android `RemoteViews` widgets cannot host a text input at all (an OS platform limitation, not a library gap). Confirmed the corrected design with Mel before proceeding: the widget is a single tappable button using the library's `clickAction: 'OPEN_URI'` to deep-link into a new `transparentModal`-presented Expo Router screen (`app/widget-capture.tsx`) that does the actual text entry in the normal app JS process. This ended up simpler than the original plan (no `HeadlessJsTaskService` database access needed — the capture screen reuses `useCreateNote()` verbatim, online/offline fallback included for free). AC1's wording was updated in this file to match.
- All 4 ACs verified end-to-end on the paired physical Android device by Mel: widget renders, tap opens the floating capture card (not the full app), note saves and appears in the Capture Hub Notes list (AC3), and it works identically with WiFi off (AC4, explicitly tested).
- **Found during verification, confirmed out of scope, NOT fixed in this story**: opening a widget-created (offline, not-yet-synced) note's detail screen shows "Note introuvable." Root cause: `useNote(id)` (`apps/mobile/src/hooks/useNotes.ts:56-63`) does a network-only `GET /notes/:id` with no WatermelonDB fallback, unlike `useNotesList()` which merges pending+remote. This affects **any** offline-created note regardless of entry point (CaptureSheet, voice capture, or this widget) — it predates and is unrelated to this story's code, so it's not in this story's File List. Mel asked for it to be fixed as a separate, immediate follow-up (not folded into 10.7's scope) — tracked and actioned right after this story's review.

### Code Review (2026-07-22)

3-layer adversarial review (Blind Hunter, Edge Case Hunter, Acceptance Auditor). One real AC1 violation found and fixed: `widget-capture`'s `Stack.Screen` was nested inside `<Stack.Protected guard={isAuthenticated}>` in `app/_layout.tsx`, contradicting this very story's own Dev Notes ("must be reachable by deep link independent of auth/tab state") — a logged-out tap on the widget silently landed on the login screen instead of the intended floating card. Moved the screen registration outside both `Stack.Protected` groups (alongside `settings/index`, which already worked this way). Three smaller robustness fixes applied to `app/widget-capture.tsx`: (1) `close()`'s cold-start fallback now does `router.replace('/')` instead of a hardcoded `'/(tabs)'`, which isn't a valid destination when logged out — letting `Stack.Protected` resolve to whichever group actually applies; (2) a `useRef`-based guard closes the window where a fast double-tap on Save could fire two `mutateAsync` calls before `createNote.isPending` re-renders true, creating two notes from one save; (3) tapping the backdrop while a save is in flight no longer unmounts the screen out from under the in-flight mutation. Blind Hunter's other findings (widget task handler "never registered", missing deep-link scheme) were false positives from having zero project context — both were verified already correct by the Acceptance Auditor reading the actual `_layout.tsx`/`app.json`. Lower-priority findings (custom-scheme deep-link spoofing by another app, no `console.error` before the save-failure `Alert`, no widget-render exception guard in the headless task handler, repeated-tap duplicate modal instances on the nav stack) deferred to `deferred-work.md` — none are new gaps specific to this story; they're either consistent with this app's existing patterns/threat model or low-probability polish. `tsc --noEmit` and `eslint` clean after fixes.

### File List

- `apps/mobile/package.json` — added `react-native-android-widget` dependency
- `pnpm-lock.yaml` — lockfile update for the above
- `apps/mobile/app.json` — registered `react-native-android-widget`'s config plugin with the `CaptureWidget` provider metadata
- `apps/mobile/src/widgets/capture-widget/CaptureWidget.tsx` — new: static widget JSX (tappable button, `OPEN_URI` deep link)
- `apps/mobile/src/widgets/capture-widget/widget-task-handler.tsx` — new: headless task handler (static render only, no DB access)
- `apps/mobile/app/widget-capture.tsx` — new: deep-linked capture screen (`transparentModal`), reuses `useCreateNote()`
- `apps/mobile/app/_layout.tsx` — registered the widget task handler at module scope; added the `widget-capture` route to the protected `Stack` with `transparentModal` presentation
