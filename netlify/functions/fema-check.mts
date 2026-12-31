// Temporary: finds out why FEMA's service fails from Netlify. Uses one fixed public building.
const FEMA = 'https://hazards.fema.gov/arcgis/rest/services/public/NFHL/MapServer/28/query';
export default async () => {
  const run = async (name: string, geometry: string, headers: Record<string, string>) => {
    const start = Date.now();
    try {
      const query = new URLSearchParams({ geometry, geometryType: 'esriGeometryPoint', inSR: '4326', spatialRel: 'esriSpatialRelIntersects', outFields: 'FLD_ZONE,ZONE_SUBTY,SFHA_TF', returnGeometry: 'false', f: 'json' });
      const response = await fetch(`${FEMA}?${query}`, { headers, signal: AbortSignal.timeout(15000) });
      const text = await response.text();
      return { name, status: response.status, type: response.headers.get('content-type'), server: response.headers.get('server'), ms: Date.now() - start, body: text.slice(-300) };
    } catch (error) {
      const e = error as Error & { cause?: { code?: string; message?: string } };
      return { name, error: e.name, message: e.message, cause: e.cause?.code ?? e.cause?.message, ms: Date.now() - start };
    }
  };
  return Response.json([
    await run('default', '-80.1337,25.7927', {}),
    await run('identified', '-80.1337,25.7927', { 'User-Agent': 'ShelterHealth/1.0 (+https://assess.shelterhealth.app)', Accept: 'application/json' }),
    await run('long decimals', '-80.133712345678901,25.792712345678901', {}),
  ]);
};
export const config = { path: '/api/fema-check' };
