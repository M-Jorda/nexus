import axios from 'axios';
import type { ApiResponse, IngredientResult, IngredientSearchResponse } from '@nexus/types';
import { apiClient, unwrap } from './client';

// Thrown by getBarcode so callers can tell "no ingredient at this barcode"
// (a 404 with error.code === BARCODE_NOT_FOUND — Story 6.7 AC4's inline
// "Introuvable" banner) apart from a genuine network/API failure (AC5's
// offline manual-entry fallback). Axios rejects both as thrown errors
// otherwise, with no easy way to tell them apart at the call site.
export class BarcodeNotFoundError extends Error {
  constructor() {
    super('Barcode not found');
    this.name = 'BarcodeNotFoundError';
  }
}

export async function searchIngredients(query: string): Promise<IngredientResult[]> {
  const res = await apiClient.get<ApiResponse<IngredientSearchResponse>>('/nutrition/search', {
    params: { q: query },
  });
  return unwrap(res.data).results;
}

export async function getBarcode(code: string): Promise<IngredientResult> {
  try {
    const res = await apiClient.get<ApiResponse<IngredientResult>>(`/nutrition/barcode/${code}`);
    return unwrap(res.data);
  } catch (err) {
    if (axios.isAxiosError(err) && err.response?.status === 404) {
      throw new BarcodeNotFoundError();
    }
    throw err;
  }
}
