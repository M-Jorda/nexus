# Story 29.1: Réglages → Sauvegarde

Status: done

Epic 29 (local-first — backup view, barcode without the PC).

## Acceptance criteria
1. The sync records its last run that reached the PC with nothing refused (the backup's time).
2. Réglages → Sauvegarde: the last backup ("il y a …" / "jamais"), what waits to be sent, "Sauvegarder
   maintenant".
3. OQ-2: no backup for 7 days → a notification a day ("Sauvegarde en retard"), from the background task,
   whatever the coach's settings; it opens the settings.

## Done
- `sync-executor.ts::lastBackupAt`, `components/settings/BackupSection.tsx`, `coach-background.ts::
  checkBackupAge`. tsc + local Android bundle OK. (The first-login restore is Story 26.5's forced pull.)
