// Shared by the lookup function (netlify/) and the app. Holds results only, never the address.

export interface LocalHazards {
  lookedUpAt: string;
  method: 'zip' | 'address';
  county: string;
  state: string;
  /** EPA zone: 1 is the highest radon potential. null when EPA's list has no match. */
  radonZone: 1 | 2 | 3 | null;
  /** null when the maps could not be reached. 'not_checked' for a ZIP code, which is too large an area. */
  flood: 'high' | 'moderate' | 'minimal' | 'levee' | 'undetermined' | 'unmapped' | 'not_checked' | null;
  /** null when there is no reading, or the AirNow key is not set up. */
  air: { aqi: number; pollutant: string; observed: string } | null;
}

export type LocalHazardsError = 'invalid' | 'not_found' | 'unavailable';
