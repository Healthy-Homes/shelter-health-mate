// Which checklists a visit includes, split into ordered sections.

import { ChecklistItem } from '../types/checklist';
import { TAIWAN_HALST_QUESTIONS } from './taiwanHalstChecklist';
import { US_HEALTHY_HOMES_QUESTIONS } from './usHealthyHomesChecklist';
import { ELDER_SAFETY_QUESTIONS } from './elderSafetyChecklist';
import { SDOH_QUESTIONS } from './sdohChecklist';

export type HomeChecklistType = 'taiwan' | 'us' | null;

export interface AssessmentSection {
  /** Unique across checklists: the Taiwan and elder checklists both have a "Kitchen". */
  id: string;
  nameKey: string;
  questions: ChecklistItem[];
}

// [translation key under sections.names, section name used in the question data]
const SECTIONS: Record<string, [string, string][]> = {
  taiwan: [
    ['layout', 'Layout'], ['bedroomDay1', 'Bedroom (Day 1)'], ['bedroomDay8', 'Bedroom (Day 8)'],
    ['general', 'General'], ['kitchen', 'Kitchen'], ['bathroom', 'Bathroom'], ['safe', 'Safe'],
  ],
  us: [
    ['yardAndExterior', 'Yard and Exterior'], ['exteriorRoof', 'Exterior Roof, Walls, and Windows'],
    ['basementCrawlspace', 'Basement and Crawlspace'], ['hvacEquipment', 'HVAC Equipment'], ['attic', 'Attic'],
    ['plumbingFixtures', 'Plumbing, Fixtures, and Appliances'],
    ['interiorWalls', 'Interior Walls, Ceilings, Windows, and Doors'], ['appliances', 'Appliances'],
    ['electricalEquipment', 'Electrical Equipment'], ['garage', 'Garage'],
  ],
  elder: [
    ['floors', 'Floors'], ['stairsSteps', 'Stairs and Steps'], ['kitchen', 'Kitchen'], ['bedrooms', 'Bedrooms'],
    ['bathrooms', 'Bathrooms'], ['livingAreas', 'Living Areas'], ['fireSafety', 'Fire Safety'],
    ['electricalSafety', 'Electrical Safety'], ['medications', 'Medications'], ['generalSafety', 'General Safety'],
  ],
  sdoh: [
    ['foodSecurity', 'Food Security'], ['housingSecurity', 'Housing Security'], ['transportation', 'Transportation'],
    ['socialSupport', 'Social Support'], ['stressAndSafety', 'Stress and Safety'],
  ],
};

export const CHECKLISTS: Record<string, ChecklistItem[]> = {
  taiwan: TAIWAN_HALST_QUESTIONS,
  us: US_HEALTHY_HOMES_QUESTIONS,
  elder: ELDER_SAFETY_QUESTIONS,
  sdoh: SDOH_QUESTIONS,
};

export function buildSections(checklistIds: string[]): AssessmentSection[] {
  return checklistIds.flatMap(id =>
    SECTIONS[id].map(([key, name]) => ({
      id: `${id}:${key}`,
      nameKey: `sections.names.${key}`,
      questions: CHECKLISTS[id].filter(question => question.section === name),
    }))
  );
}
