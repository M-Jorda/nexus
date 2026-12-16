import {
  CHAPTER_SCHEMA,
  chapterPrompt,
  parseChapterAnswer,
  type ChapterAttempt,
  type ChapterCheck,
  type ChapterFacts,
} from '@nexus/types';
import { geminiJson } from './gemini-direct';
import { hasGeminiKey } from './ai-route';
import { isDeviceOnline } from '../offline/network-monitor';

// Story 31.5 — the week's chapter, asked of Gemini from the phone, the way the
// coach's weekly review is (ai/coach-here.ts): Mel's own key, a direct call, no PC.
// Gemini gets ONLY the week's facts (@nexus/types xp-adventure.ts) and a strict
// instruction not to invent: no name, no e-mail, nothing about the person.
// The chapter is always written in French, whatever the app's language: the checks (number
// words, forbidden words) are French. The screen around it stays in the app's language.
// The answer is then checked by validateChapter (numbers, length, health).

export interface ChapterAsk {
  attempt: ChapterAttempt;
  // The validated answer when there is one.
  check: ChapterCheck | null;
}

export async function askChapter(facts: ChapterFacts): Promise<ChapterAsk> {
  if (!isDeviceOnline() || !(await hasGeminiKey())) return { attempt: 'unavailable', check: null };
  const { system, prompt } = chapterPrompt(facts);
  try {
    const value = await geminiJson(prompt, system, CHAPTER_SCHEMA, {
      temperature: 0.6,
    });
    const check = parseChapterAnswer(value, facts);
    return { attempt: check.ok ? 'answered' : 'invalid', check };
  } catch (err) {
    // A refused key, the day's quota, an unreadable answer: the same try would fail the same way
    // — but the grace period decides how long the template waits (chapterDecision).
    console.warn('Chapter: Gemini did not answer', err instanceof Error ? err.message : err);
    return { attempt: 'unavailable', check: null };
  }
}
