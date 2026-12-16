# Epic 24: La Voie — Vent

Added 2026-09-26. PRD §4.16, FR-56 … FR-58. Same day, before it: the weight chart shows weekly averages over 4 weeks, 3/6 months, 1 year or all (Mel).

## Story 24.1: API — sources, people, the Vent
Card.source + Card.personId (migration 20260926180000_vent). The sort prompt asks for `source`; a source matching a known person links the notion to them. A kept digest article takes its site as source. saveCardSchema `source`: absent leaves it unchanged. GET /cards?personId=, GET /practice/vent (weekCount, schools, recent), ventLine in the Sunday review.

## Story 24.2: Mobile — Vent card, screen, Sunday question
Accueil "La Voie · Vent" below Feu; Vent screen (schools as chips → person, latest lessons → card); dictate mode=vent; Sunday 18:30 reminder + switch; person page "Appris auprès de …"; card detail "Appris de : …" (→ person); card edit field. JS only.
