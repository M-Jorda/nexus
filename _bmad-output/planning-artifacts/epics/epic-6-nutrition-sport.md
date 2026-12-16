# Epic 6: Nutrition & Sport

Mel can log meals using ingredient search or barcode scan, log workouts, and track daily macros against his configured targets.

## Story 6.1: Nutrition API, Open Food Facts proxy, and Prisma models

As Mel,
I want to search ingredients by name and barcode through a backend proxy, log meals, and get daily totals,
So that my nutritional data is accurate and my API keys (if any) stay server-side.

**Acceptance Criteria:**

**Given** `GET /api/v1/nutrition/search?q=chicken breast`, when the Open Food Facts API responds,
**Then** a list of matching ingredients with `{ name, calories, protein, carbs, fat }` per 100g is returned within 2 seconds.

**Given** `GET /api/v1/nutrition/barcode/3017620425035`, when the barcode is found in Open Food Facts,
**Then** ingredient details are returned within 3 seconds; when not found, `{ data: null, error: { code: 'BARCODE_NOT_FOUND' } }` is returned.

**Given** `POST /api/v1/nutrition/entries` with `{ date, mealType, food, calories, protein, carbs, fat, quantity, unit }`,
**When** created,
**Then** `{ data: MealEntry, error: null }` is returned and the daily NutritionLog is updated.

**Given** `GET /api/v1/nutrition/logs?date=2026-06-18`, when called,
**Then** all MealEntries for that date grouped by meal type plus computed daily totals (calories, protein, carbs, fat) are returned.

**Given** `DELETE /api/v1/nutrition/entries/:id`, when called,
**Then** the entry is removed and daily totals recompute correctly.

---

## Story 6.2: Workout API and Prisma models

As Mel,
I want to create workout sessions and add exercise sets to them,
So that I maintain a complete training history.

**Acceptance Criteria:**

**Given** `POST /api/v1/workouts` with `{ date, name }`, when created,
**Then** `{ data: { id, date, name, exerciseSets: [] }, error: null }` is returned.

**Given** `PUT /api/v1/workouts/:id` with `{ exerciseSets: [{ exercise, sets, reps, weight, duration, notes }] }`,
**When** updated,
**Then** all exercise sets are stored and returned on subsequent fetches.

**Given** `GET /api/v1/workouts`, when called,
**Then** all WorkoutLogs for the user are returned sorted by date descending.

**Given** a WorkoutLog exists for a given date, when `GET /api/v1/dashboard/summary` is called,
**Then** the workout appears in the dashboard data (handled in Epic 8).

---

## Story 6.3: Web — Nutrition diary with macro rings and targets

As Mel,
I want to see my daily nutrition diary with calorie and macro progress vs. my targets,
So that I know where I stand nutritionally at any point during the day.

**Acceptance Criteria:**

**Given** the Nutrition sidebar link is clicked, when the Nutrition view loads for today,
**Then** MealEntries are grouped by meal type sections (Breakfast, Lunch, Dinner, Snack).

**Given** daily totals are computed, when the nutrition summary renders,
**Then** three ProgressRing components (protein, carbs, fat) are shown in a cluster, each filled proportionally to the daily target.

**Given** the user has configured targets (`calories: 2000, protein: 150g, carbs: 200g, fat: 65g`) in Settings,
**When** the summary renders,
**Then** "1200 / 2000 kcal" (example) is displayed with a linear progress bar alongside the macro rings.

**Given** a MealEntry delete button is clicked and confirmed, when deleted,
**Then** daily totals update immediately without page reload.

---

## Story 6.4: Web — Ingredient search and add meal entry flow

As Mel,
I want to search for ingredients by name and add them to my diary with a specified quantity,
So that logging a meal is fast and nutritionally accurate.

**Acceptance Criteria:**

**Given** "Add meal" is clicked in the Nutrition diary, when the Ingredient Search view opens,
**Then** a search input auto-focuses.

**Given** a search term is typed, when results load from the API proxy,
**Then** IngredientRow items appear within 2 seconds, each showing name, calories, and macros per 100g.

**Given** an IngredientRow is clicked, when a Quantity Sheet opens (modal or side panel),
**Then** Mel can enter quantity (number), unit (g / ml / serving), and meal type (dropdown).

**Given** the Quantity Sheet is confirmed, when `POST /api/v1/nutrition/entries` succeeds,
**Then** the entry appears in the diary and daily totals update immediately.

---

## Story 6.5: Web — Workout log list and session form

As Mel,
I want to create and view workout sessions with exercise details on the web,
So that I maintain a record of my training history.

**Acceptance Criteria:**

**Given** the Workouts sidebar link is clicked, when the Workouts view loads,
**Then** all WorkoutLogs are listed by date with session name.

**Given** "New workout" is clicked, when the session form opens,
**Then** Mel can enter a session name and date.

**Given** a session is created, when exercise sets are added via a form (exercise name, sets, reps, weight, duration, notes),
**Then** `PUT /api/v1/workouts/:id` is called and the sets are saved.

**Given** a WorkoutLog row is clicked, when the detail view opens,
**Then** all exercise sets are listed with their recorded values.

---

## Story 6.6: Mobile — Santé Hub nutrition diary tab

As Mel,
I want to log meals from my phone while out,
So that I can track nutrition even without my PC.

**Acceptance Criteria:**

**Given** the Santé Hub tab is open on the "Nutrition" segment, when the diary loads,
**Then** today's MealEntries are displayed grouped by meal type, with calorie totals per meal.

**Given** "Add meal" is tapped, when the Ingredient Search screen opens,
**Then** a search input auto-focuses.

**Given** an ingredient is found and "Add to [mealType]" is confirmed, when the entry is saved while connected,
**Then** `POST /api/v1/nutrition/entries` is called and the diary updates.

**Given** the phone is offline, when a meal entry is manually added (ingredient database unavailable),
**Then** the entry is stored in WatermelonDB `MealEntryModel` and a banner shows "Ingredient database unavailable offline. You can enter nutrition manually."

---

## Story 6.7: Mobile — Ingredient search screen and barcode scanner

As Mel,
I want to search ingredients by name or scan a barcode on my phone,
So that logging a meal is fast even on the go.

**Acceptance Criteria:**

**Given** the Ingredient Search screen is open and the device is connected, when a search term is typed,
**Then** results from the PC API proxy appear within 2 seconds.

**Given** the barcode icon is tapped, when the camera overlay opens,
**Then** a full-screen camera view is displayed with a "Scan" button in the toolbar.

**Given** a barcode is scanned and found, when the result loads within 3 seconds,
**Then** ingredient details are shown with an "Add" action.

**Given** a barcode is scanned but not found, when the response is received,
**Then** an inline banner (not a blocking modal) shows "Not found. Enter manually?" with a "Search instead" link to text search.

**Given** the phone is offline, when the Ingredient Search screen is opened,
**Then** a banner shows "Ingredient database unavailable offline. You can enter nutrition manually." and a manual-entry form is available.

---
