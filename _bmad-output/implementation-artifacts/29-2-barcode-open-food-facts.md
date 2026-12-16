# Story 29.2: Barcodes through Open Food Facts

Status: done

Epic 29 (local-first — backup view, barcode without the PC).

## Acceptance criteria
1. A barcode is looked up by the phone on Open Food Facts (internet, not the PC) with the API's call and mapping
   (`/api/v0/product/{code}.json`, identified by its User-Agent, 8 s at most, a product without a name is
   unknown, values per 100 g, 0 when absent); the PC's lookup only when that call can't be made.
2. The scan screen and the recipe's ingredient scan no longer require the PC.

## Done
- `lib/open-food-facts.ts`, `useBarcodeLookup`, barcode-scan.tsx's PC gate removed, the picker's message.
  Checked against the live API (a real code: name, kcal and protein read). tsc + local Android bundle OK.
