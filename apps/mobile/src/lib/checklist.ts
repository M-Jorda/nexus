import { SHOPPING_TITLE } from '@nexus/types';
import { fold } from './search-words';

// Mel, 2026-10-21 — « cocher un article au magasin, vider les achetés »: a
// note's lines "- [ ] item" / "- [x] item" are boxes to tick. Pure: the
// note screen and the « Liste de courses » dictation read and write the
// note's text with these.

const BOX = /^(\s*)- \[( |x|X)\] (.*)$/;
const BULLET = /^(\s*)- (?!\[[ xX]\] )(.+)$/;

export type ChecklistLine =
  | { kind: 'box'; index: number; checked: boolean; text: string }
  | { kind: 'text'; index: number; text: string };

export function checklistLines(content: string): ChecklistLine[] {
  return content.split('\n').map((line, index) => {
    const box = BOX.exec(line);
    return box ? { kind: 'box', index, checked: box[2] !== ' ', text: box[3]! } : { kind: 'text', index, text: line };
  });
}

export function hasBoxes(content: string): boolean {
  return content.split('\n').some((line) => BOX.test(line));
}

// A list written before (lines "- item"), offered as boxes.
export function looksLikeList(content: string): boolean {
  return !hasBoxes(content) && content.split('\n').filter((line) => BULLET.test(line)).length >= 2;
}

export function toBoxes(content: string): string {
  return content
    .split('\n')
    .map((line) => line.replace(BULLET, '$1- [ ] $2'))
    .join('\n');
}

export function toggleLine(content: string, index: number): string {
  return content
    .split('\n')
    .map((line, at) =>
      at === index
        ? line.replace(
            BOX,
            (_all, indent: string, mark: string, text: string) => `${indent}- [${mark === ' ' ? 'x' : ' '}] ${text}`,
          )
        : line,
    )
    .join('\n');
}

export function clearTicked(content: string): string {
  return content
    .split('\n')
    .filter((line) => {
      const box = BOX.exec(line);
      return !box || box[2] === ' ';
    })
    .join('\n');
}

// « Ajoute du lait, des œufs et du pain à ma liste » → Lait, Œufs, Pain.
const LEAD =
  /^(?:ajoute[rsz]?|rajoute[rsz]?|ach[eè]te[rsz]?|prendre|il (?:me |nous )?faut|penser? à|du|de la|de l'|des|un|une|le|la|les|l')\s+/i;
const TAIL = /\s*(?:à|a|dans|sur)\s+(?:la|ma)\s+liste(?:\s+de\s+courses?)?\s*$/i;

export function spokenItems(text: string): string[] {
  const items: string[] = [];
  for (const raw of text.split(/,|;|\n|\s+et\s+|\s+puis\s+|\s+aussi\s+/i)) {
    let item = raw
      .trim()
      .replace(/[.!?]+$/, '')
      .replace(TAIL, '')
      .trim();
    for (let before = ''; before !== item; ) {
      before = item;
      item = item.replace(LEAD, '').trim();
    }
    if (item) items.push(item.charAt(0).toLocaleUpperCase('fr') + item.slice(1));
  }
  return items;
}

// The list with these items added as boxes (none twice, ticked or not).
export function withItems(content: string, items: string[]): string {
  const have = new Set(
    checklistLines(content)
      .filter((line) => line.kind === 'box')
      .map((line) => fold(line.text).trim()),
  );
  const added = items.filter((item) => {
    const key = fold(item).trim();
    if (have.has(key)) return false;
    have.add(key);
    return true;
  });
  if (added.length === 0) return content;
  return [content.replace(/\s+$/, ''), ...added.map((item) => `- [ ] ${item}`)].join('\n');
}

export function newShoppingList(items: string[]): string {
  return withItems(SHOPPING_TITLE, items);
}

// The shopping list a dictation completes: its fiche first, else a note,
// never an archived one; the most recently changed.
export function isShoppingList(content: string): boolean {
  return fold(content).trimStart().startsWith(fold(SHOPPING_TITLE));
}
