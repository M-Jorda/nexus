import { readdir, readFile } from 'node:fs/promises'
import path from 'node:path'

// Mel, 2026-10-10 — « que les ressources de Savoir soient en adéquation avec
// l'app en temps réel, pas avec des informations des apps passées »: what
// NEXUS is today, read from the repository at the moment a lesson or an
// answer is written, with the rule that the code wins over the June plans
// (some lessons described a Vue web app that never was, and a web login).

// What the files can't tell, kept by hand — date each change.
const FACTS = [
  'NEXUS is phone-only: the web app was removed on 2026-09-26; there is no browser client.',
  "The server runs on the student's own PC with Docker (no cloud hosting); the phone reaches it over the home Wi-Fi or Tailscale.",
  'The phone app is local-first: it keeps its data in WatermelonDB and syncs with the PC when it can reach it.',
  "Claude, on the PC, writes the lessons and answers; Gemini (the student's own key) stands in when the PC is away.",
  'Since 2026-10-10 the app has two worlds: Corps (Santé, Sport — orange) and Esprit (Notes, Savoir — lavender), with Regard and Cap common.',
]

async function json(file: string): Promise<Record<string, Record<string, string>> | null> {
  try {
    return JSON.parse(await readFile(file, 'utf-8')) as Record<string, Record<string, string>>
  } catch {
    return null
  }
}

function versions(pkg: Record<string, Record<string, string>> | null, names: string[]): string {
  const deps = { ...pkg?.dependencies, ...pkg?.devDependencies }
  return names
    .filter((name) => deps[name])
    .map((name) => `${name} ${deps[name]}`)
    .join(', ')
}

// The top-level services of a compose file (two-space keys under `services:`).
export function composeServices(yaml: string): string[] {
  const out: string[] = []
  let inServices = false
  for (const line of yaml.split('\n')) {
    if (/^services:\s*$/.test(line)) {
      inServices = true
      continue
    }
    if (inServices && /^\S/.test(line)) break
    const match = inServices ? /^ {2}([A-Za-z0-9_-]+):\s*$/.exec(line) : null
    if (match) out.push(match[1]!)
  }
  return out
}

export async function nexusToday(root: string): Promise<string> {
  const [apps, mobile, api, compose] = await Promise.all([
    readdir(path.join(root, 'apps'), { withFileTypes: true })
      .then((entries) => entries.filter((entry) => entry.isDirectory()).map((entry) => entry.name))
      .catch(() => [] as string[]),
    json(path.join(root, 'apps/mobile/package.json')),
    json(path.join(root, 'apps/api/package.json')),
    readFile(path.join(root, 'infrastructure/docker-compose.yml'), 'utf-8').catch(() => ''),
  ])
  const lines = [
    apps.length ? `Apps in the repository: ${apps.map((app) => `apps/${app}`).join(', ')} (nothing else).` : '',
    mobile ? `Phone app: ${versions(mobile, ['expo', 'react-native', 'expo-router', '@nozbe/watermelondb'])}.` : '',
    api ? `API: ${versions(api, ['fastify', '@prisma/client', 'bullmq', 'neo4j-driver'])}.` : '',
    compose ? `Docker services: ${composeServices(compose).join(', ')}.` : '',
    ...FACTS,
  ].filter(Boolean)
  return `NEXUS TODAY (read from the repository just now — this is the truth):
${lines.map((line) => `- ${line}`).join('\n')}
Rule: the current code and this list win. Planning documents (under _bmad-output/) record what was planned months ago: when they differ from the code, say what was planned as history ("the June plan considered…") and teach what NEXUS does now. Never describe a part NEXUS no longer has as if it existed.`
}
