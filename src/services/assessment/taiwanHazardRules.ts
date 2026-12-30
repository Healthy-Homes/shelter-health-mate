// Which answers on the Taiwan checklist count as a hazard.
//
// The Taiwan questions carry a `priority` but no risk scores, so without these
// rules no answer on that checklist could ever be reported as a problem.
//
// 'full'    -> reported at the question's own priority
// 'reduced' -> reported one priority level lower (small area, partial use, "unsure")
//
// Severity always comes from the question's priority in taiwanHalstChecklist.ts.
// DRAFT: the choice of hazardous answers needs review against the study protocol.

export type HazardLevel = 'full' | 'reduced';

const area: Record<string, HazardLevel> = {
  less_than_a4_paper: 'reduced',
  more_than_a4_paper_and_less_than_standard_door: 'full',
  more_than_standard_door: 'full',
};
const ifNo: Record<string, HazardLevel> = { no: 'full' };
const ifYes: Record<string, HazardLevel> = { yes: 'full' };
const detector: Record<string, HazardLevel> = { no: 'full', unsure: 'reduced' };

export const TAIWAN_HAZARD_RULES: Record<string, Record<string, HazardLevel>> = {
  // Moisture and mold
  B1: { weak_or_slight: 'reduced', strong: 'full' },
  B5: area,
  B6a: area,
  B7: area,
  H1: area,

  // Sleeping area
  B10a: ifYes,
  E13: { not_washed_in_past_three_months: 'full' },
  E3a: { no: 'reduced' },
  E14a: ifYes,
  E15a: ifYes,

  // Combustion and air quality
  D4a: ifYes,
  D5a: ifYes,
  D6a: { yes: 'reduced' },
  D6c: ifNo,
  D7: detector,
  D8: detector,
  G3: { sometimes: 'reduced', never: 'full' },
  G4: { never: 'reduced' },
  H2: { never: 'reduced' },

  // Falls and accessibility
  I1a: ifNo, I1b: ifNo, I1c: ifNo,
  I2a: ifNo, I2b: ifNo, I2c: ifNo, I2d: ifNo, I2e: ifNo,
  I3a: ifNo, I3b: ifNo, I3c: ifNo,
  I4a: ifNo, I4b: ifNo,
  I5a: ifNo, I5b: ifNo,
  I6a: ifNo, I6b: ifNo, I6c: ifNo, I6d: ifNo, I6e: ifNo,
  I6f: ifYes, // "Are loose-fitting clothes or long pants easy to trip over?"
  I7a: ifNo, I7b: ifNo, I7c: ifNo,
};
