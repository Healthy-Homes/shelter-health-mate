import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import lookUp from '../../netlify/functions/local-hazards.mts';
import { findRadonZone, parseAir, parseFlood, parseRadonZones } from '../../netlify/lib/hazardSources';
import { LANGUAGES, LanguageCode } from '../i18n';
import { describeHazards } from '../utils/hazardText';
import { LocalHazards } from '../types/localHazards';

// Rows copied from EPA's file, where Virginia's cities have their own layout.
const radon = { data: [
  { 'County,State': 'OREGON', 'COUNTY LABEL': 'no data', STATE: 'no data', Region: '.', Zone: '.' },
  { 'County,State': 'Multnomah, OR', 'COUNTY LABEL': 'Multnomah County', STATE: 'Oregon', Region: '10', Zone: '2' },
  { 'County,State': 'Dona Ana, NM', 'COUNTY LABEL': 'Dona Ana County', STATE: 'New Mexico', Region: '6', Zone: '2' },
  { 'County,State': 'Shannon, SD', 'COUNTY LABEL': 'Shannon County', STATE: 'South Dakota', Region: '8', Zone: '2' },
  { 'County,State': 'Franklin, VA', 'COUNTY LABEL': 'Franklin County', STATE: 'Virginia', Region: '3', Zone: '1' },
  { 'County,State': 'Franklin, VA', 'COUNTY LABEL': 'Franklin, VA', STATE: 'VA-CITY', Region: '3', Zone: '3' },
] };
const flood = (FLD_ZONE: string, ZONE_SUBTY: string | null, SFHA_TF = 'F') => ({ attributes: { FLD_ZONE, ZONE_SUBTY, SFHA_TF } });
const airRows = [
  { dateObserved: '2026-09-09', hourObserved: '17:00', localTimeZone: 'PDT', parameterName: 'PM2.5', nowcastAQI: 11 },
  { dateObserved: '2026-09-09', hourObserved: '17:00', localTimeZone: 'PDT', parameterName: 'OZONE', nowcastAQI: 34 },
];

describe('hazard sources', () => {
  it('matches radon zones by county, including renamed counties and Virginia cities', () => {
    const zones = parseRadonZones(radon);
    const zone = (name: string, state: string) => findRadonZone(zones, { name, state });
    expect(zone('Multnomah County', 'Oregon')).toBe(2);
    expect(zone('Doña Ana County', 'New Mexico')).toBe(2);
    expect(zone('Oglala Lakota County', 'South Dakota')).toBe(2);
    expect(zone('Franklin County', 'Virginia')).toBe(1);
    expect(zone('Franklin city', 'Virginia')).toBe(3);
    expect(zone('Autauga County', 'Alabama')).toBeNull();
  });

  it('reads FEMA zones and keeps the highest risk', () => {
    const read = (...features: object[]) => parseFlood({ features });
    expect(read(flood('AE', 'FLOODWAY', 'T'))).toBe('high');
    expect(read(flood('X', 'AREA OF MINIMAL FLOOD HAZARD'), flood('AE', null, 'T'))).toBe('high');
    expect(read(flood('X', '0.2 PCT ANNUAL CHANCE FLOOD HAZARD'))).toBe('moderate');
    expect(read(flood('X', 'AREA WITH REDUCED FLOOD RISK DUE TO LEVEE'))).toBe('levee');
    expect(read(flood('X', 'AREA OF MINIMAL FLOOD HAZARD'))).toBe('minimal');
    expect(read(flood('D', null))).toBe('undetermined');
    expect(read()).toBe('unmapped');
    expect(parseFlood({})).toBeNull();
  });

  it('uses the highest AirNow reading and accepts an empty answer', () => {
    expect(parseAir(airRows)).toEqual({ aqi: 34, pollutant: 'OZONE', observed: '2026-09-09 17:00 PDT' });
    expect(parseAir({ WebServiceError: [{ Message: 'There are no observations' }] })).toBeNull();
    expect(parseAir([{ parameterName: 'OZONE', nowcastAQI: -999 }])).toBeNull();
  });
});

describe('local hazards lookup', () => {
  const calls: string[] = [];
  let failing = '';
  let dropped = 0;
  const services: [string, unknown][] = [
    ['geocoder/locations', { result: { addressMatches: [{ coordinates: { x: -122.6354635, y: 45.5817919 } }] } }],
    ['PUMA_TAD_TAZ_UGA_ZCTA', { features: [{ attributes: { INTPTLAT: '+45.5856268', INTPTLON: '-122.6372585' } }] }],
    ['tigerWMS_Census2020', { features: [{ attributes: { NAME: 'Multnomah County', STATE: '41' } }] }],
    ['hazards.fema.gov', { features: [flood('X', '0.2 PCT ANNUAL CHANCE FLOOD HAZARD')] }],
    ['epa.gov', radon],
    ['airnowapi.org', airRows],
  ];
  const ask = (body: unknown) => lookUp(new Request('https://x.test/api/local-hazards', { method: 'POST', body: JSON.stringify(body) }));

  beforeEach(() => {
    calls.length = 0;
    failing = '';
    dropped = 0;
    vi.stubEnv('AIRNOW_API_KEY', 'secret-key');
    vi.stubGlobal('fetch', async (url: string) => {
      calls.push(url);
      const [name, body] = services.find(([part]) => url.includes(part))!;
      if (name === 'hazards.fema.gov' && dropped-- > 0) throw new TypeError('fetch failed');
      if (name === failing) return new Response('down', { status: 503 });
      // EPA's file starts with a byte order mark
      return new Response(`${name === 'epa.gov' ? '\uFEFF' : ''}${JSON.stringify(body)}`);
    });
  });
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.unstubAllEnvs();
    vi.restoreAllMocks();
  });

  it('looks up a ZIP code without claiming a flood zone', async () => {
    const result = await (await ask({ zip: '97211' })).json();
    expect(result).toMatchObject({ method: 'zip', county: 'Multnomah County', state: 'Oregon', radonZone: 2, flood: 'not_checked', air: { aqi: 34 } });
    expect(calls.some(url => url.includes('fema'))).toBe(false);
  });

  it('looks up an address without returning it', async () => {
    const response = await ask({ address: '4600 NE 31st Ave, Portland, OR' });
    const text = await response.text();
    expect(JSON.parse(text)).toMatchObject({ method: 'address', flood: 'moderate', radonZone: 2 });
    expect(text).not.toMatch(/31st|-122|45\.58/);
  });

  it('keeps the other results when one source is down or has no key, and logs nothing private', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    failing = 'hazards.fema.gov';
    expect(await (await ask({ address: '4600 NE 31st Ave, Portland, OR' })).json()).toMatchObject({ flood: null, radonZone: 2, air: { aqi: 34 } });
    failing = 'airnowapi.org';
    expect(await (await ask({ zip: '97211' })).json()).toMatchObject({ air: null, radonZone: 2 });
    failing = 'geocoder/locations';
    expect((await ask({ address: '4600 NE 31st Ave, Portland, OR' })).status).toBe(502);
    expect(warn).toHaveBeenCalledTimes(3);
    expect(JSON.stringify(warn.mock.calls)).not.toMatch(/secret-key|31st|-122/);
    vi.stubEnv('AIRNOW_API_KEY', '');
    failing = '';
    expect(await (await ask({ zip: '97211' })).json()).toMatchObject({ air: null, county: 'Multnomah County' });
  });

  it('tries again when a connection is dropped', async () => {
    dropped = 2;
    expect(await (await ask({ address: '4600 NE 31st Ave, Portland, OR' })).json()).toMatchObject({ flood: 'moderate' });
  });

  it('rejects anything that is not a ZIP code or address', async () => {
    for (const body of [{}, { zip: "1' OR 1=1" }, { zip: '9721' }, { address: 'x' }, { address: 'x'.repeat(201) }, null]) {
      expect((await ask(body)).status).toBe(400);
    }
    expect(calls).toEqual([]);
  });
});

describe('local hazards wording', () => {
  it('has text for every result in every language', () => {
    const base: LocalHazards = { lookedUpAt: '2026-12-31T12:00:00Z', method: 'zip', county: 'X', state: 'Y', radonZone: null, flood: null, air: null };
    const cases: LocalHazards[] = [
      ...([null, 1, 2, 3] as const).map(radonZone => ({ ...base, radonZone })),
      ...(['high', 'moderate', 'minimal', 'levee', 'undetermined', 'unmapped', 'not_checked', null] as const).map(value => ({ ...base, flood: value })),
      ...[20, 80, 120, 180, 250, 400].map(aqi => ({ ...base, air: { aqi, pollutant: 'OZONE', observed: 'now' } })),
    ];
    (Object.keys(LANGUAGES) as LanguageCode[]).forEach(language => cases.forEach(item =>
      expect(JSON.stringify(describeHazards(item, language)), language).not.toContain('hazards.')));
  });
});
