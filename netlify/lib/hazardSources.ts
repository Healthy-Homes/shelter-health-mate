// Reads the public data services behind the local hazards lookup. Pure parsing, so it can be tested offline.
/* eslint-disable @typescript-eslint/no-explicit-any -- outside data, checked field by field */

import type { LocalHazards } from '../../src/types/localHazards';

const STATES: Record<string, string> = {
  '01': 'Alabama', '02': 'Alaska', '04': 'Arizona', '05': 'Arkansas', '06': 'California', '08': 'Colorado',
  '09': 'Connecticut', '10': 'Delaware', '11': 'District of Columbia', '12': 'Florida', '13': 'Georgia', '15': 'Hawaii',
  '16': 'Idaho', '17': 'Illinois', '18': 'Indiana', '19': 'Iowa', '20': 'Kansas', '21': 'Kentucky', '22': 'Louisiana',
  '23': 'Maine', '24': 'Maryland', '25': 'Massachusetts', '26': 'Michigan', '27': 'Minnesota', '28': 'Mississippi',
  '29': 'Missouri', '30': 'Montana', '31': 'Nebraska', '32': 'Nevada', '33': 'New Hampshire', '34': 'New Jersey',
  '35': 'New Mexico', '36': 'New York', '37': 'North Carolina', '38': 'North Dakota', '39': 'Ohio', '40': 'Oklahoma',
  '41': 'Oregon', '42': 'Pennsylvania', '44': 'Rhode Island', '45': 'South Carolina', '46': 'South Dakota',
  '47': 'Tennessee', '48': 'Texas', '49': 'Utah', '50': 'Vermont', '51': 'Virginia', '53': 'Washington',
  '54': 'West Virginia', '55': 'Wisconsin', '56': 'Wyoming', '72': 'Puerto Rico',
};

/** Counties renamed since EPA drew its map. */
const EPA_NAMES: Record<string, string> = {
  'Oglala Lakota County': 'Shannon County',
  'Kusilvak Census Area': 'Wade Hampton Census Area',
};

export interface Point { lat: number; lon: number }
export interface County { name: string; state: string }

const toPoint = (lat: unknown, lon: unknown): Point | null => {
  const point = { lat: Number(lat), lon: Number(lon) };
  return lat != null && lon != null && Number.isFinite(point.lat) && Number.isFinite(point.lon) ? point : null;
};

/** Census geocoder, or null when the address was not matched. */
export const parseAddress = (body: any): Point | null => {
  const match = body?.result?.addressMatches?.[0]?.coordinates;
  return toPoint(match?.y, match?.x);
};

/** Center of a ZIP code area. PO box ZIP codes have no area. */
export const parseZip = (body: any): Point | null => {
  const area = body?.features?.[0]?.attributes;
  return toPoint(area?.INTPTLAT, area?.INTPTLON);
};

export const parseCounty = (body: any): County | null => {
  const county = body?.features?.[0]?.attributes;
  const state = STATES[county?.STATE];
  return county?.NAME && state ? { name: county.NAME, state } : null;
};

const simplify = (text: string) => text.normalize('NFD').replace(/[^a-z0-9]/gi, '').toLowerCase();

/** EPA lists Virginia's cities apart from its counties, as state "VA-CITY" and label "Fairfax, VA". */
export const parseRadonZones = (body: any): Map<string, 1 | 2 | 3> => {
  const zones = new Map<string, 1 | 2 | 3>();
  (body?.data ?? []).forEach((row: Record<string, string>) => {
    const zone = Number(row.Zone);
    if (zone !== 1 && zone !== 2 && zone !== 3) return; // state heading
    const label = row['COUNTY LABEL'];
    const isVirginiaCity = row.STATE === 'VA-CITY';
    zones.set(
      `${simplify(isVirginiaCity ? 'Virginia' : row.STATE)}|${simplify(isVirginiaCity ? label.replace(/, VA$/, ' city') : label)}`,
      zone
    );
  });
  return zones;
};

export const findRadonZone = (zones: Map<string, 1 | 2 | 3>, { name, state }: County): 1 | 2 | 3 | null =>
  zones.get(`${simplify(state)}|${simplify(EPA_NAMES[name] ?? name)}`) ?? null;

/** FEMA National Flood Hazard Layer. Where areas overlap, the highest risk counts. */
export const parseFlood = (body: any): LocalHazards['flood'] => {
  if (!Array.isArray(body?.features)) return null;
  const found = body.features.map(({ attributes }: any) => {
    const zone = attributes?.FLD_ZONE ?? '';
    const subtype = attributes?.ZONE_SUBTY ?? '';
    if (attributes?.SFHA_TF === 'T') return 'high';
    if (/LEVEE/i.test(subtype)) return 'levee';
    if (/0\.2 PCT|1 PCT/i.test(subtype)) return 'moderate';
    if (zone === 'D') return 'undetermined';
    if (zone === 'X') return 'minimal';
    return 'unmapped';
  });
  return (['high', 'levee', 'moderate', 'undetermined', 'minimal'] as const).find(level => found.includes(level)) ?? 'unmapped';
};

/** AirNow reports one nearby reading per pollutant. The highest one is the overall index. */
export const parseAir = (body: any): LocalHazards['air'] => {
  if (!Array.isArray(body)) return null; // "no observations" comes back as an object
  const readings = body
    .map(row => ({
      aqi: Number(row.nowcastAQI ?? -1),
      pollutant: String(row.parameterName ?? ''),
      observed: [row.dateObserved, row.hourObserved, row.localTimeZone].filter(value => value != null).join(' ').trim(),
    }))
    .filter(reading => Number.isFinite(reading.aqi) && reading.aqi >= 0);
  return readings.sort((a, b) => b.aqi - a.aqi)[0] ?? null;
};
