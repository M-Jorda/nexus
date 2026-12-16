import { useMemo } from 'react';
import {
  addSection,
  isBuiltInSection,
  renameSection,
  sectionList,
  withSavedBlock,
  type SavedBlock,
  type SessionSection,
} from '@nexus/types';
import { useMe, useUpdatePersonalInfo } from './useUser';
import { newId } from '../offline/id';
import { L } from '../i18n';

// A section's name in the app's language, unless Mel renamed it.
export function sectionName(sections: readonly SessionSection[], id: string): string {
  const own = sections.find((section) => section.id === id)?.name;
  if (own) return own;
  return isBuiltInSection(id) ? L().sport.sections.names[id] : L().sport.sections.other;
}

// Story 30.2 — the sessions' parts and the blocks saved per part live in the
// profile (personalInfo), as the saved supersets do: kept on the phone at once,
// sent to the PC when it answers.
export function useSessionSections() {
  const { data: me } = useMe();
  const update = useUpdatePersonalInfo();
  const stored = me?.personalInfo?.sessionSections;
  const sections = useMemo(() => sectionList(stored), [stored]);
  const blocks = me?.personalInfo?.savedBlocks ?? [];
  return {
    sections,
    nameOf: (id: string) => sectionName(sections, id),
    rename: (id: string, name: string) => update.mutate({ sessionSections: renameSection(stored, id, name) }),
    add: (name: string) => update.mutate({ sessionSections: addSection(stored, newId(), name) }),
    blocks,
    saveBlock: (block: SavedBlock) => update.mutate({ savedBlocks: withSavedBlock(blocks, block) }),
    removeBlock: (id: string) => update.mutate({ savedBlocks: blocks.filter((block) => block.id !== id) }),
  };
}
