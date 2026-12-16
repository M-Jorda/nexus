import { listApplications } from '../offline/voies-repo';
import type { AssistantProvider } from '../assistant/kit';

// Mel, 2026-11-04 — Cap for the assistant: the applications, to answer about
// them (read only).
export const capAssistant: AssistantProvider = {
  feature: 'cap',
  read: async () => {
    const applications = await listApplications().catch(() => []);
    if (applications.length === 0) return { lines: [] };
    return {
      lines: [
        '\nCandidatures (lecture seule) :',
        applications
          .slice(0, 20)
          .map(
            (application) =>
              `- ${application.company}${application.role ? ` — ${application.role}` : ''} : ${application.status}`,
          )
          .join('\n'),
      ],
    };
  },
};
