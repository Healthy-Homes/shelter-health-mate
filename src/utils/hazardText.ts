// Wording for local hazards, shared by the results page and both PDF reports.

import { LocalHazards } from '../types/localHazards';
import { LANGUAGES, LanguageCode } from '../i18n';
import { translate } from './assessmentText';

export interface HazardLine { id: 'radon' | 'flood' | 'air'; title: string; finding: string; advice?: string }

const airLevel = (aqi: number) =>
  aqi <= 50 ? 'good' : aqi <= 100 ? 'moderate' : aqi <= 150 ? 'sensitive' : aqi <= 200 ? 'unhealthy' : aqi <= 300 ? 'veryUnhealthy' : 'hazardous';

export function describeHazards({ radonZone, flood, air }: LocalHazards, language: LanguageCode): HazardLine[] {
  const t = (key: string, values?: Record<string, unknown>) => translate(language, `hazards.${key}`, values);
  const level = air && airLevel(air.aqi);
  return [
    {
      id: 'radon', title: t('radon.title'),
      finding: t(radonZone ? `radon.zone${radonZone}` : 'radon.unknown'),
      advice: t('radon.advice'), // EPA: test every home, whatever the zone
    },
    {
      id: 'flood', title: t('flood.title'),
      finding: t(`flood.${flood ?? 'unavailable'}`),
      advice: flood === 'high' || flood === 'moderate' || flood === 'levee' ? t('flood.advice') : undefined,
    },
    {
      id: 'air', title: t('air.title'),
      finding: air ? t('air.reading', { level: t(`air.levels.${level}`), aqi: air.aqi, observed: air.observed }) : t('air.unavailable'),
      advice: !air || level === 'good' ? undefined : t(level === 'moderate' ? 'air.adviceModerate' : 'air.advicePoor'),
    },
  ];
}

export const hazardPlace = ({ county, state, method, lookedUpAt }: LocalHazards, language: LanguageCode) =>
  translate(language, method === 'zip' ? 'hazards.placeZip' : 'hazards.place', {
    county, state, date: new Date(lookedUpAt).toLocaleDateString(LANGUAGES[language].locale, { dateStyle: 'long' }),
  });
