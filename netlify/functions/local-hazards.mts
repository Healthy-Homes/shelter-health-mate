// Looks up radon, flood and air quality information for a US ZIP code or address.
//
// The address arrives in the request body, so it is not written to request logs, and it is never
// stored or logged here. Each source can fail without losing the others.
// AirNow needs a free key in the Netlify environment variable AIRNOW_API_KEY.

import type { LocalHazards, LocalHazardsError } from '../../src/types/localHazards';
import {
  Point, findRadonZone, parseAddress, parseAir, parseCounty, parseFlood, parseRadonZones, parseZip,
} from '../lib/hazardSources';

const GEOCODER = 'https://geocoding.geo.census.gov/geocoder/locations/onelineaddress';
const TIGER = 'https://tigerweb.geo.census.gov/arcgis/rest/services/TIGERweb';
const FEMA = 'https://hazards.fema.gov/arcgis/rest/services/public/NFHL/MapServer/28/query';
const RADON = 'https://www.epa.gov/system/files/other-files/2024-06/radon-zones-202406.json';
const AIRNOW = 'https://www.airnowapi.org/aq/observation/current/ziplatLong';

// FEMA's server often drops a new connection, then accepts the next one.
const fetchWithRetry = async (url: string, signal: AbortSignal, retries = 3): Promise<Response> => {
  try {
    return await fetch(url, { signal });
  } catch (error) {
    if (signal.aborted || retries === 0) throw error;
    await new Promise(resolve => setTimeout(resolve, 200));
    return fetchWithRetry(url, signal, retries - 1);
  }
};

// Errors name the service only: the full link can hold the address or the AirNow key.
const getJson = async (source: string, url: string, params: Record<string, string>, timeout = 8000) => {
  const query = new URLSearchParams(params).toString();
  try {
    const response = await fetchWithRetry(query ? `${url}?${query}` : url, AbortSignal.timeout(timeout));
    if (!response.ok) throw new Error(`status ${response.status}`);
    const body = JSON.parse((await response.text()).replace(/^\uFEFF/, ''));
    if (body.error) throw new Error(`status ${Number(body.error.code) || 500}`); // the map services report failures as 200
    return body;
  } catch (error) {
    const reason = error instanceof Error && /^status \d+$/.test(error.message) ? error.message : (error as Error)?.name;
    throw new Error(`${source}: ${reason}`);
  }
};

const atPoint = ({ lat, lon }: Point, outFields: string) => ({
  geometry: `${lon},${lat}`, geometryType: 'esriGeometryPoint', inSR: '4326', spatialRel: 'esriSpatialRelIntersects',
  outFields, returnGeometry: 'false', f: 'json',
});

const orNull = async <T,>(work: Promise<T>): Promise<T | null> => {
  try {
    return await work;
  } catch (error) {
    console.warn('Local hazards source failed.', (error as Error).message);
    return null;
  }
};

let radonZones: Promise<ReturnType<typeof parseRadonZones>> | undefined;
const loadRadonZones = () => {
  radonZones ??= getJson('EPA radon', RADON, {}).then(parseRadonZones).catch(error => {
    radonZones = undefined; // allow another try
    throw error;
  });
  return radonZones;
};

const airQuality = async ({ lat, lon }: Point) => {
  const key = process.env.AIRNOW_API_KEY;
  if (!key) return null;
  return parseAir(await getJson('AirNow', AIRNOW, {
    // Rounded to about 1 km: a reading does not need the exact home.
    latitude: lat.toFixed(2), longitude: lon.toFixed(2), format: 'application/json', API_KEY: key,
  }));
};

const reply = (status: number, body: LocalHazards | { error: LocalHazardsError }) =>
  Response.json(body, { status, headers: { 'Cache-Control': 'no-store' } });

export default async (request: Request): Promise<Response> => {
  if (request.method !== 'POST') return reply(405, { error: 'invalid' });
  const input = await request.json().catch(() => null) as { zip?: unknown; address?: unknown } | null;
  const zip = typeof input?.zip === 'string' ? input.zip.trim() : '';
  const address = typeof input?.address === 'string' ? input.address.trim() : '';
  const byAddress = !zip;
  if (byAddress ? address.length < 5 || address.length > 200 : !/^\d{5}$/.test(zip)) return reply(400, { error: 'invalid' });

  try {
    const point = byAddress
      ? parseAddress(await getJson('Census geocoder', GEOCODER, { address, benchmark: 'Public_AR_Current', format: 'json' }))
      : parseZip(await getJson('Census ZIP areas', `${TIGER}/PUMA_TAD_TAZ_UGA_ZCTA/MapServer/1/query`, {
        where: `ZCTA5='${zip}'`, outFields: 'INTPTLAT,INTPTLON', returnGeometry: 'false', f: 'json',
      }));
    if (!point) return reply(404, { error: 'not_found' });

    // 2020 counties, because Connecticut has since replaced the counties that EPA's radon map uses.
    const [county, zones, flood, air] = await Promise.all([
      getJson('Census counties', `${TIGER}/tigerWMS_Census2020/MapServer/82/query`, atPoint(point, 'NAME,STATE')).then(parseCounty),
      orNull(loadRadonZones()),
      byAddress ? orNull(getJson('FEMA', FEMA, atPoint(point, 'FLD_ZONE,ZONE_SUBTY,SFHA_TF')).then(parseFlood)) : 'not_checked' as const,
      orNull(airQuality(point)),
    ]);
    if (!county) return reply(404, { error: 'not_found' });

    return reply(200, {
      lookedUpAt: new Date().toISOString(),
      method: byAddress ? 'address' : 'zip',
      county: county.name,
      state: county.state,
      radonZone: zones ? findRadonZone(zones, county) : null,
      flood,
      air,
    });
  } catch (error) {
    console.warn('Local hazards lookup failed.', (error as Error).message);
    return reply(502, { error: 'unavailable' });
  }
};

export const config = {
  path: '/api/local-hazards',
  rateLimit: { windowLimit: 20, windowSize: 60, aggregateBy: ['ip', 'domain'] },
};
