# Story 22.2: Mobile — learn dictation, socle notions, minimal, apply

Status: review

## Done
- TerreTile: mic per manual socle → `/dictate?mode=learn&habitId&name`; "N notions apprises" → `app/socle/[id].tsx`; minimal version in accent when struggling.
- dictate: `mode=learn` title "Qu'as-tu appris ?" + socle name, POST /practice/learning right after upload (the sort files it).
- coach screen: adjustment block + "Appliquer" (useUpdatePersonalInfo, then practice refetch).
- tsc clean, Android bundle builds. JS only (Metro reload).

## To test (Mel)
Tap the mic on "Apprendre des notions d'échecs", dictate a notion → the card shows "1 notion apprise", tap it → the list.
