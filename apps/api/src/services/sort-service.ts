import type { Prisma, PrismaClient } from '@prisma/client'
import { generateJson } from './ai/llm-chat-service.js'
import * as aiActions from './ai-action-service.js'
import { searchCiqualFoods } from './nutrition-service.js'
import { linkLearning } from './learning-service.js'
import { planFromExamen } from '../lib/examen-plan.js'
import {
  APPLICATION_STATUS_LABEL,
  SORT_MIN_CONTENT_LENGTH,
  SORT_RESPONSE_SCHEMA,
  birthdayLabel,
  buildSortPrompt,
  hasControlChars,
  matchByName,
  normalizeName,
  parseSortResult,
  projectIdOf,
  shortDueLabel,
  sortInstruction,
  parseSortIds,
  type SortIds,
  type SortResult,
} from '@nexus/types'
import { userFirstName } from '../lib/user-name.js'

// Story 17.2 (FR-33 → FR-36): the AI reads one note — typed or dictated —
// and files what it contains as Mémoire Items. Additive only (FR-42): it
// creates tasks, calendar events (Mel, 2026-10-06), facts, persons, places
// and cards, may set a birthday, and
// never edits or deletes anything, the note included. Every write is logged
// in AiAction within the same transaction.

// Mel, 2026-10-12 — the sort's instructions, answer shape, checks, dates
// and names live in @nexus/types (note-sort.ts), shared with the phone's
// own sort (Gemini when the PC is away): both file a note the same way.
export { buildSortPrompt, hasControlChars, matchByName, normalizeName, parseSortResult }

// Mel, 2026-10-12 — « connecté au serveur, prends directement Claude »:
// Sonnet sorts, Gemini whenever Claude can't (llm-chat-service.ts).
const SORT_ROUTE = { claude: 'sonnet' as const }

// ── The sort ──

type SortOutcome = 'sorted' | 'already_sorted' | 'skipped'

export async function sortNote(prisma: PrismaClient, noteId: string): Promise<SortOutcome> {
  const note = await prisma.note.findUnique({
    where: { id: noteId },
    select: {
      id: true,
      userId: true,
      content: true,
      createdAt: true,
      pendingTranscription: true,
      sortedAt: true,
    },
  })
  if (!note || note.sortedAt || note.pendingTranscription) {
    return note?.sortedAt ? 'already_sorted' : 'skipped'
  }
  if (note.content.trim().length < SORT_MIN_CONTENT_LENGTH) {
    await prisma.note.updateMany({
      where: { id: note.id, sortedAt: null },
      data: { sortedAt: new Date() },
    })
    return 'skipped'
  }

  // The model call happens outside the transaction (it can take seconds);
  // quota/5xx errors propagate so the worker retries.
  const socles = await prisma.habit.findMany({
    where: { userId: note.userId, socle: true, archived: false },
    select: { name: true },
  })
  const projects = await prisma.battle.findMany({
    where: { userId: note.userId, status: 'active' },
    select: { title: true },
    orderBy: { deadline: 'asc' },
  })
  const name = await userFirstName(prisma, note.userId)
  const prompt = buildSortPrompt(
    note.content,
    note.createdAt,
    socles.map((habit) => habit.name),
    projects.map((project) => project.title),
    name,
  )
  // Mel, 2026-10-12: Claude sorts when the PC has it (Gemini otherwise).
  let raw = await generateJson(prompt, sortInstruction(name), SORT_RESPONSE_SCHEMA, SORT_ROUTE)
  // A corrupted character is a sampling glitch: ask once more before
  // falling back to stripping it (parseSortResult).
  if (hasControlChars(raw)) {
    console.warn(`sort: control characters in the answer for note ${note.id} — asking again`)
    const retry = await generateJson(prompt, sortInstruction(name), SORT_RESPONSE_SCHEMA, SORT_ROUTE)
    if (!hasControlChars(retry)) {
      raw = retry
    }
  }
  const result = parseSortResult(raw, note.createdAt)

  return prisma.$transaction((tx) => fileSorted(tx, note.userId, note.id, result))
}

// Files a sorted note in one transaction: claims it (two concurrent jobs
// for the same note — a retry racing a duplicate enqueue, or the phone's
// sort arriving meanwhile — can't both write Items), then its Items, the
// examen's plan and the Eau's notions.
async function fileSorted(
  tx: Prisma.TransactionClient,
  userId: string,
  noteId: string,
  result: SortResult,
  ids: SortIds = {},
): Promise<SortOutcome> {
  const claimed = await tx.note.updateMany({
    where: { id: noteId, sortedAt: null },
    data: { sortedAt: new Date() },
  })
  if (claimed.count === 0) {
    return 'already_sorted'
  }
  await applySortResult(tx, userId, noteId, result, ids)
  // The evening examen's note: tomorrow's tasks are its plan.
  await planFromExamen(tx, userId, noteId)
  // Epic 22: dictated from a socle → its notions go under it.
  const pending = await tx.pendingLearning.findUnique({ where: { noteId } })
  if (pending) {
    await linkLearning(tx, userId, noteId, pending.habitId)
    await tx.pendingLearning.delete({ where: { noteId } })
  }
  return 'sorted'
}

// Mel, 2026-10-12 — « hors-ligne du serveur, Gemini peut tout faire »: a
// note the phone sorted itself (Gemini, the PC away) arrives with its
// result and the ids of what it created. Checked again here (never trusted
// as sent), then filed by this very code with those ids — no model call.
export async function applyPhoneSort(
  tx: Prisma.TransactionClient,
  userId: string,
  noteId: string,
  createdAt: Date,
  sent: { result: unknown; ids: unknown },
): Promise<SortOutcome> {
  return fileSorted(tx, userId, noteId, parseSortResult(sent.result, createdAt), parseSortIds(sent.ids))
}

async function applySortResult(
  tx: Prisma.TransactionClient,
  userId: string,
  noteId: string,
  result: SortResult,
  ids: SortIds = {},
): Promise<void> {
  const origin = 'ai'
  const log = (input: Omit<aiActions.RecordAiActionInput, 'userId' | 'sourceNoteId'>) =>
    aiActions.record(tx, { userId, sourceNoteId: noteId, ...input })
  // Mel, 2026-10-12 — the id the phone gave a row (its sort, the PC away):
  // free → this row takes it; already this user's (the phone sent its copy
  // first) → adopted, not created twice; anyone else's → a fresh id.
  async function claim(
    id: string | undefined,
    owner: (id: string) => Promise<string | null | undefined>,
  ): Promise<{ data: { id?: string }; adopted: string | null }> {
    if (!id) return { data: {}, adopted: null }
    const found = await owner(id)
    if (found === undefined) return { data: { id }, adopted: null }
    return found === userId ? { data: {}, adopted: id } : { data: {}, adopted: null }
  }

  const projects = result.tasks.some((task) => task.battle)
    ? await tx.battle.findMany({ where: { userId, status: 'active' }, select: { id: true, title: true } })
    : []
  const projectOf = (named: true | string | null) => projectIdOf(projects, named)
  for (const [index, task] of result.tasks.entries()) {
    const battleId = projectOf(task.battle)
    const { data, adopted } = await claim(ids.tasks?.[index], async (id) =>
      (await tx.task.findUnique({ where: { id }, select: { userId: true } }))?.userId,
    )
    const created = adopted
      ? await tx.task.update({
          where: { id: adopted },
          data: { origin, sourceNoteId: noteId, ...(battleId && { battleId }) },
        })
      : await tx.task.create({
          data: {
            ...data,
            ...(battleId && { battleId }),
            userId,
            title: task.title,
            dueDate: task.dueDate ? new Date(`${task.dueDate}T00:00:00Z`) : null,
            dueTime: task.dueTime,
            origin,
            sourceNoteId: noteId,
          },
        })
    const due = task.dueDate ? ` (${shortDueLabel(task.dueDate, task.dueTime)})` : ''
    await log({
      action: 'create',
      entityType: 'task',
      entityId: created.id,
      summary: `Tâche : ${task.title}${due}`,
    })
  }

  // Mel, 2026-10-06 — the calendar: no time said → the whole day (as the
  // calendar's own form does).
  for (const [index, event] of result.events.entries()) {
    const { data, adopted } = await claim(ids.events?.[index], async (id) =>
      (await tx.event.findUnique({ where: { id }, select: { userId: true } }))?.userId,
    )
    const createdId =
      adopted ??
      (
        await tx.event.create({
          data: {
            ...data,
            userId,
            title: event.title,
            date: new Date(`${event.date}T00:00:00Z`),
            startTime: event.startTime,
            endTime: event.endTime,
            endDate: event.endDate ? new Date(`${event.endDate}T00:00:00Z`) : null,
            description: event.place,
            allDay: !event.startTime,
            kind: 'event',
          },
        })
      ).id
    await log({
      action: 'create',
      entityType: 'event',
      entityId: createdId,
      summary: `Événement : ${event.title} (${shortDueLabel(event.date, event.startTime)})`,
    })
  }

  const people = await tx.person.findMany({
    where: { userId },
    select: { id: true, name: true, birthday: true },
  })
  async function personFor(name: string) {
    const found = matchByName(people, name)
    if (found) {
      return found
    }
    const displayName = name.replace(/^@+/, '').trim()
    const { data, adopted } = await claim(ids.people?.[name], async (id) =>
      (await tx.person.findUnique({ where: { id }, select: { userId: true } }))?.userId,
    )
    const created = adopted
      ? await tx.person.findUniqueOrThrow({ where: { id: adopted }, select: { id: true, name: true, birthday: true } })
      : await tx.person.create({
          data: { ...data, userId, name: displayName },
          select: { id: true, name: true, birthday: true },
        })
    people.push(created)
    await log({
      action: 'create',
      entityType: 'person',
      entityId: created.id,
      summary: `Nouvelle personne : ${displayName}`,
    })
    return created
  }

  const factOwner = async (id: string) =>
    (await tx.fact.findUnique({ where: { id }, select: { userId: true } }))?.userId
  for (const [index, item] of result.personFacts.entries()) {
    const person = await personFor(item.person)
    const { data, adopted } = await claim(ids.facts?.[index], factOwner)
    const factId = adopted
      ? (await tx.fact.update({ where: { id: adopted }, data: { personId: person.id, origin, sourceNoteId: noteId } }))
          .id
      : (
          await tx.fact.create({
            data: { ...data, userId, personId: person.id, text: item.fact, origin, sourceNoteId: noteId },
          })
        ).id
    await log({
      action: 'create',
      entityType: 'fact',
      entityId: factId,
      summary: `${person.name} : ${item.fact}`,
    })
  }

  for (const item of result.birthdays) {
    const person = await personFor(item.person)
    if (person.birthday === item.birthday) {
      continue
    }
    await tx.person.update({ where: { id: person.id }, data: { birthday: item.birthday } })
    await log({
      action: 'set_birthday',
      entityType: 'person',
      entityId: person.id,
      summary: `Anniversaire de ${person.name} : ${birthdayLabel(item.birthday)}`,
      snapshot: { birthday: person.birthday },
    })
    person.birthday = item.birthday
  }

  const places = await tx.place.findMany({ where: { userId }, select: { id: true, name: true } })
  for (const [index, item] of result.places.entries()) {
    let place = matchByName(places, item.name)
    if (!place) {
      const { data, adopted } = await claim(ids.places?.[item.name], async (id) =>
        (await tx.place.findUnique({ where: { id }, select: { userId: true } }))?.userId,
      )
      place = adopted
        ? await tx.place.update({
            where: { id: adopted },
            data: { origin, sourceNoteId: noteId },
            select: { id: true, name: true },
          })
        : await tx.place.create({
            data: { ...data, userId, name: item.name, address: item.address, origin, sourceNoteId: noteId },
            select: { id: true, name: true },
          })
      places.push(place)
      await log({
        action: 'create',
        entityType: 'place',
        entityId: place.id,
        summary: `Nouveau lieu : ${item.name}`,
      })
    }
    for (const [factIndex, text] of item.facts.entries()) {
      const { data, adopted } = await claim(ids.placeFacts?.[index]?.[factIndex], factOwner)
      const factId = adopted
        ? (await tx.fact.update({ where: { id: adopted }, data: { placeId: place.id, origin, sourceNoteId: noteId } }))
            .id
        : (await tx.fact.create({ data: { ...data, userId, placeId: place.id, text, origin, sourceNoteId: noteId } }))
            .id
      await log({
        action: 'create',
        entityType: 'fact',
        entityId: factId,
        summary: `${place.name} : ${text}`,
      })
    }
  }

  const cardOwner = async (id: string) =>
    (await tx.card.findUnique({ where: { id }, select: { userId: true } }))?.userId
  const socles = result.cards.some((card) => card.socle)
    ? await tx.habit.findMany({
        where: { userId, socle: true, archived: false },
        select: { id: true, name: true },
      })
    : []
  for (const [index, { socle, source, ...card }] of result.cards.entries()) {
    const habit = socle ? matchByName(socles, socle) : null
    // Vent: a person Mel knows as the source → the notion joins their page.
    const teacher = source ? matchByName(people, source) : null
    const links = {
      origin,
      sourceNoteId: noteId,
      ...(habit && { habitId: habit.id }),
      ...(teacher && { personId: teacher.id }),
    }
    const { data, adopted } = await claim(ids.cards?.[index], cardOwner)
    const cardId = adopted
      ? (await tx.card.update({ where: { id: adopted }, data: links })).id
      : (await tx.card.create({ data: { ...data, userId, ...card, source, ...links } })).id
    await log({
      action: 'create',
      entityType: 'card',
      entityId: cardId,
      summary: `${card.kind === 'stumble' ? 'Blocage de code' : 'Fiche'} : ${card.title}`,
    })
  }

  // Story 18.1 (FR-37): a later dictation about the same company updates the
  // existing application instead of creating a duplicate.
  const applications = await tx.jobApplication.findMany({
    where: { userId },
    select: { id: true, company: true, status: true },
  })
  for (const [index, item] of result.applications.entries()) {
    const found = matchByName(
      applications.map((a) => ({ ...a, name: a.company })),
      item.company,
    )
    let applicationId: string
    let company: string
    if (!found) {
      const { data, adopted } = await claim(ids.applications?.[index], async (id) =>
        (await tx.jobApplication.findUnique({ where: { id }, select: { userId: true } }))?.userId,
      )
      const created = adopted
        ? await tx.jobApplication.update({ where: { id: adopted }, data: { origin, sourceNoteId: noteId } })
        : await tx.jobApplication.create({
            data: {
              ...data,
              userId,
              company: item.company,
              role: item.role,
              status: item.status ?? 'applied',
              notes: item.notes,
              origin,
              sourceNoteId: noteId,
            },
          })
      applications.push({ id: created.id, company: created.company, status: created.status })
      applicationId = created.id
      company = created.company
      await log({
        action: 'create',
        entityType: 'application',
        entityId: created.id,
        summary: `Candidature : ${item.company}${item.role ? ` — ${item.role}` : ''}`,
      })
    } else {
      applicationId = found.id
      company = found.company
      if (item.status && item.status !== found.status) {
        await tx.jobApplication.update({ where: { id: found.id }, data: { status: item.status } })
        await log({
          action: 'update_application',
          entityType: 'application',
          entityId: found.id,
          summary: `${found.company} : ${APPLICATION_STATUS_LABEL[item.status]}`,
          snapshot: { status: found.status },
        })
        found.status = item.status
      }
    }
    if (item.interviewDate) {
      const date = new Date(`${item.interviewDate}T00:00:00Z`)
      const existing = await tx.jobInterview.findFirst({ where: { applicationId, date } })
      if (!existing) {
        const { data, adopted } = await claim(ids.interviews?.[index], async (id) => {
          const interview = await tx.jobInterview.findUnique({
            where: { id },
            select: { application: { select: { userId: true } } },
          })
          return interview ? interview.application.userId : undefined
        })
        const interviewId = adopted
          ? (await tx.jobInterview.update({ where: { id: adopted }, data: { sourceNoteId: noteId } })).id
          : (await tx.jobInterview.create({ data: { ...data, applicationId, date, sourceNoteId: noteId } })).id
        await log({
          action: 'create',
          entityType: 'interview',
          entityId: interviewId,
          summary: `Entretien ${company} : ${shortDueLabel(item.interviewDate, null)}`,
        })
      }
    }
    for (const [notionIndex, notion] of item.stumbledNotions.entries()) {
      const { data, adopted } = await claim(ids.notions?.[index]?.[notionIndex], cardOwner)
      const cardId = adopted
        ? (await tx.card.update({ where: { id: adopted }, data: { applicationId, origin, sourceNoteId: noteId } })).id
        : (
            await tx.card.create({
              data: {
                ...data,
                userId,
                kind: 'notion',
                title: notion.title,
                body: notion.body,
                context: 'work',
                applicationId,
                origin,
                sourceNoteId: noteId,
              },
            })
          ).id
      await log({
        action: 'create',
        entityType: 'card',
        entityId: cardId,
        summary: `Notion à revoir (${company}) : ${notion.title}`,
      })
    }
  }

  // Story 18.1 (FR-38): a draft, never logged to a meal — Mel reviews it.
  for (const [index, recipe] of result.recipes.entries()) {
    const ingredients = []
    for (const ingredient of recipe.ingredients) {
      const [best] = await searchCiqualFoods(tx, ingredient.name)
      ingredients.push({
        name: ingredient.name,
        grams: Math.round(ingredient.grams),
        match: best
          ? {
              name: best.name,
              calories: best.calories,
              protein: best.protein,
              carbs: best.carbs,
              fat: best.fat,
            }
          : null,
      })
    }
    const { data, adopted } = await claim(ids.recipes?.[index], async (id) =>
      (await tx.recipeDraft.findUnique({ where: { id }, select: { userId: true } }))?.userId,
    )
    const draftId = adopted
      ? (await tx.recipeDraft.update({ where: { id: adopted }, data: { origin, sourceNoteId: noteId } })).id
      : (
          await tx.recipeDraft.create({
            data: {
              ...data,
              userId,
              name: recipe.name,
              portions: recipe.portions,
              ingredients,
              origin,
              sourceNoteId: noteId,
            },
          })
        ).id
    await log({
      action: 'create',
      entityType: 'recipe_draft',
      entityId: draftId,
      summary: `Recette à valider : ${recipe.name}`,
    })
  }
}
