import { parseServing, type IngredientResult } from '@nexus/types';
import { BarcodeNotFoundError } from '../api/nutrition.api';
import { locale } from '../i18n';

// Story 29.2: a barcode looked up by the phone itself on Open Food Facts
// (internet, not the PC) — the same call and mapping as the API's
// nutrition-service.ts::getBarcode.
const BASE_URL = 'https://world.openfoodfacts.org';
const TIMEOUT_MS = 8_000;
// Open Food Facts asks every API client to identify itself.
const HEADERS = { 'User-Agent': 'NEXUS/1.0 (personal self-hosted app)' };

interface OffProduct {
  code?: string;
  product_name?: string;
  // The product's name in each language, read when its main name is empty.
  product_name_fr?: string;
  product_name_es?: string;
  product_name_en?: string;
  // 1 unprocessed … 4 ultra-processed (the search lists raw products first).
  nova_group?: number;
  nutriments?: {
    'energy-kcal_100g'?: number;
    proteins_100g?: number;
    carbohydrates_100g?: number;
    fat_100g?: number;
  };
  // Mel, 2026-11-12: the product's own serving (« 2 barres (43 g) », 43).
  serving_size?: string;
  serving_quantity?: number | string;
}

function servingOf(product: OffProduct): Pick<IngredientResult, 'servingLabel' | 'servingGrams'> {
  const serving = parseServing(product.serving_size, product.serving_quantity);
  if (!serving) return {};
  return { servingGrams: serving.grams, ...(serving.label ? { servingLabel: serving.label } : {}) };
}

// Throws BarcodeNotFoundError for an unknown product (or one without a name),
// any other error when Open Food Facts can't be reached.
export async function lookupBarcodeOnline(code: string): Promise<IngredientResult> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);
  let body: { status?: number; product?: OffProduct };
  try {
    const res = await fetch(`${BASE_URL}/api/v0/product/${encodeURIComponent(code)}.json`, {
      headers: HEADERS,
      signal: controller.signal,
    });
    if (!res.ok) throw new Error(`Open Food Facts answered ${res.status}`);
    body = (await res.json()) as { status?: number; product?: OffProduct };
  } finally {
    clearTimeout(timer);
  }
  const product = body.status === 1 ? body.product : undefined;
  if (!product?.product_name) throw new BarcodeNotFoundError();
  const n = product.nutriments ?? {};
  return {
    name: product.product_name,
    calories: n['energy-kcal_100g'] ?? 0,
    protein: n.proteins_100g ?? 0,
    carbs: n.carbohydrates_100g ?? 0,
    fat: n.fat_100g ?? 0,
    ...servingOf(product),
  };
}

// Mel, 2026-10-02 ("not the same catalogue online and offline"): the text
// search the PC adds to CIQUAL (nutrition-service.ts::searchOpenFoodFacts),
// made by the phone itself when the PC doesn't answer — same address, same
// fields, only the products with an energy value. Throws when Open Food Facts
// can't be reached. Products named in the app's language (Mel, 2026-11-04).
const SEARCH_URL = 'https://search.openfoodfacts.org';

export async function searchOpenFoodFactsOnline(query: string): Promise<IngredientResult[]> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);
  let hits: OffProduct[];
  try {
    const res = await fetch(
      `${SEARCH_URL}/search?q=${encodeURIComponent(query)}&page_size=20&langs=${searchLangs()}&fields=code,product_name,nova_group,nutriments,serving_size,serving_quantity`,
      { headers: HEADERS, signal: controller.signal },
    );
    if (!res.ok) throw new Error(`Open Food Facts answered ${res.status}`);
    hits = ((await res.json()) as { hits?: OffProduct[] }).hits ?? [];
  } finally {
    clearTimeout(timer);
  }
  // Mel, 2026-11-25: a product without an energy value, even after its page is
  // read, isn't listed (the PC's rule, nutrition-service.ts::searchOpenFoodFacts).
  hits = await withNutriments(hits);
  return hits
    .filter(hasData)
    .filter((product): product is OffProduct & { product_name: string } => Boolean(product.product_name))
    .map((product) => {
      const n = product.nutriments ?? {};
      return {
        name: product.product_name,
        calories: n['energy-kcal_100g'] ?? 0,
        protein: n.proteins_100g ?? 0,
        carbs: n.carbohydrates_100g ?? 0,
        fat: n.fat_100g ?? 0,
        ...servingOf(product),
        ...(product.code ? { code: product.code } : {}),
        ...(product.nova_group ? { nova: product.nova_group } : {}),
        source: 'openfoodfacts' as const,
      };
    });
}

// Mel, 2026-11-25 (« soja texturizada media eco aldi »): searched in the
// app's language first, then the others — a product sold in Spain is named in
// Spanish only.
const LANGS = ['fr', 'es', 'en'] as const;
const searchLangs = () => [locale(), ...LANGS.filter((lang) => lang !== locale())].join(',');

// Mel, 2026-11-25 ("only their name, no protein, carbs, fat"): the search
// index lacks `nutriments` for many products, and some main names are empty —
// the same fill as the PC's (nutrition-service.ts::withNutriments), sparing
// Open Food Facts' rate limits: the products read once are kept; the others
// in one call by barcode; those that call didn't bring, on their own pages, a
// few at most. A hit as it was when none answers.
const PAGE_FIELDS = ['code', 'nutriments', 'nova_group', 'product_name', ...LANGS.map((lang) => `product_name_${lang}`)].join(',');
const MAX_PAGES = 8;
const MAX_KEPT = 500;
const kept = new Map<string, OffProduct>();

function keep(product: OffProduct): void {
  if (!product.code) return;
  if (kept.size >= MAX_KEPT) kept.delete(kept.keys().next().value as string);
  kept.set(product.code, product);
}

function lacksData(product: OffProduct): boolean {
  return product.nutriments?.['energy-kcal_100g'] === undefined || !product.product_name;
}

// Mel, 2026-11-25 (« toutes les entrées vides ne servent à rien »): a product
// with no energy value, or all its values at 0, isn't listed.
function hasData(product: OffProduct): boolean {
  const n = product.nutriments;
  return n?.['energy-kcal_100g'] !== undefined && [n['energy-kcal_100g'], n.proteins_100g, n.carbohydrates_100g, n.fat_100g].some(Boolean);
}

function filled(hit: OffProduct, page: OffProduct | undefined): OffProduct {
  if (!page) return hit;
  const langs = searchLangs().split(',') as Array<(typeof LANGS)[number]>;
  const name = hit.product_name || page.product_name || langs.map((lang) => page[`product_name_${lang}`]).find(Boolean);
  const nutriments =
    hit.nutriments?.['energy-kcal_100g'] === undefined && page.nutriments?.['energy-kcal_100g'] !== undefined
      ? page.nutriments
      : hit.nutriments;
  const nova = hit.nova_group ?? page.nova_group;
  return {
    ...hit,
    ...(name ? { product_name: name } : {}),
    ...(nutriments ? { nutriments } : {}),
    ...(nova ? { nova_group: nova } : {}),
  };
}

async function readOff<T>(url: string): Promise<T | null> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);
  try {
    const res = await fetch(url, { headers: HEADERS, signal: controller.signal });
    return res.ok ? ((await res.json()) as T) : null;
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

async function withNutriments(hits: OffProduct[]): Promise<OffProduct[]> {
  const missing = [
    ...new Set(hits.filter((hit) => hit.code && lacksData(hit) && !kept.has(hit.code)).map((hit) => hit.code as string)),
  ];
  if (missing.length > 0) {
    const batch = await readOff<{ products?: OffProduct[] }>(
      `${BASE_URL}/api/v2/search?code=${missing.map(encodeURIComponent).join(',')}&page_size=${missing.length}&fields=${PAGE_FIELDS}`,
    );
    batch?.products?.forEach(keep);
    const unread = missing.filter((code) => !kept.has(code)).slice(0, MAX_PAGES);
    const pages = await Promise.all(
      unread.map((code) =>
        readOff<{ product?: OffProduct }>(`${BASE_URL}/api/v2/product/${encodeURIComponent(code)}.json?fields=${PAGE_FIELDS}`),
      ),
    );
    unread.forEach((code, index) => {
      const product = pages[index]?.product;
      if (product) keep({ ...product, code });
    });
  }
  return hits.map((hit) => (hit.code && lacksData(hit) ? filled(hit, kept.get(hit.code)) : hit));
}

// Mel, 2026-11-12: a searched product's own serving (« 21.5 g (Portion) »),
// read from its page when it's picked — the search doesn't index it. The food
// unchanged when it has one already, or the page can't be read.
// Mel, 2026-11-25: the same page fills its nutrients when the search left them
// all at 0 (the product database didn't answer during the search).
export async function withServing(food: IngredientResult): Promise<IngredientResult> {
  if (!food.code || food.source !== 'openfoodfacts') return food;
  const needsServing = !food.servingGrams;
  const needsNutrients = !food.calories && !food.protein && !food.carbs && !food.fat;
  if (!needsServing && !needsNutrients) return food;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);
  try {
    const res = await fetch(
      `${BASE_URL}/api/v2/product/${encodeURIComponent(food.code)}.json?fields=serving_size,serving_quantity,nutriments`,
      { headers: HEADERS, signal: controller.signal },
    );
    if (!res.ok) return food;
    const product = ((await res.json()) as { product?: OffProduct }).product;
    if (!product) return food;
    const n = product.nutriments;
    const nutrients =
      needsNutrients && n?.['energy-kcal_100g'] !== undefined
        ? {
            calories: n['energy-kcal_100g'],
            protein: n.proteins_100g ?? 0,
            carbs: n.carbohydrates_100g ?? 0,
            fat: n.fat_100g ?? 0,
          }
        : {};
    const serving = needsServing ? servingOf(product) : {};
    return Object.keys(nutrients).length + Object.keys(serving).length > 0
      ? { ...food, ...serving, ...nutrients }
      : food;
  } catch {
    return food;
  } finally {
    clearTimeout(timer);
  }
}
