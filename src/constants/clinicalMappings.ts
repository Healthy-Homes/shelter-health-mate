// Standard clinical codes for exports.
//
// Only codes checked against loinc.org or the published HL7 questionnaires are listed
// (checked 2026-12-31 against the Gravity Project value sets). A question without an exact match is exported under the app's own
// code. A wrong code is worse than none: the receiving record system would believe it.
//
// ICD-10 and SNOMED CT are left out on purpose. A home inspection answer is not a
// diagnosis, and the earlier mappings contained mismatches (transportation, for example,
// was sent with an unrelated ICD-10 code).

export interface StandardCode {
  loinc: string;
  display: string;
  /** Gravity Project topic */
  category: { code: string; display: string };
  /** App answer value -> LOINC answer code */
  answers: Record<string, { code: string; display: string }>;
}

const FOOD_ANSWERS = {
  often_true: { code: 'LA28397-0', display: 'Often true' },
  sometimes_true: { code: 'LA6729-3', display: 'Sometimes true' },
  never_true: { code: 'LA28398-8', display: 'Never true' },
};

export const QUESTION_CODES: Record<string, StandardCode> = {
  SDOH_1: {
    loinc: '88122-7',
    category: { code: 'food-insecurity', display: 'Food Insecurity' },
    display: 'Within the past 12 months we worried whether our food would run out before we got money to buy more',
    answers: FOOD_ANSWERS,
  },
  SDOH_2: {
    loinc: '88123-5',
    category: { code: 'food-insecurity', display: 'Food Insecurity' },
    display: "Within the past 12 months the food we bought just didn't last and we didn't have money to get more",
    answers: FOOD_ANSWERS,
  },
  SDOH_3: {
    loinc: '71802-3',
    category: { code: 'housing-instability', display: 'Housing Instability' },
    display: 'Housing status',
    answers: {
      own: { code: 'LA30189-7', display: 'I have housing' },
      // Still housed. The worry about losing it is carried in the answer text and the finding.
      temporary: { code: 'LA30189-7', display: 'I have housing' },
      transitional: { code: 'LA30190-5', display: 'I do not have housing' },
    },
  },
  SDOH_4: {
    loinc: '93030-5',
    category: { code: 'transportation-insecurity', display: 'Transportation Insecurity' },
    display: 'Has lack of transportation kept you from medical appointments, meetings, work, or from getting things needed for daily living',
    // LOINC splits "yes" into medical and non-medical, which the app does not ask.
    answers: { no: { code: 'LA32-8', display: 'No' } },
  },
  SDOH_5: {
    loinc: '93029-7',
    category: { code: 'social-connection', display: 'Social Connection' },
    display: 'How often do you see or talk to people that you care about and feel close to',
    answers: {
      less_than_once_week: { code: 'LA27722-0', display: 'Less than once a week' },
      '1_2_times_week': { code: 'LA30130-1', display: '1 or 2 times a week' },
      '3_5_times_week': { code: 'LA30131-9', display: '3 to 5 times a week' },
      '5_or_more_times_week': { code: 'LA30132-7', display: '5 or more times a week' },
    },
  },
  SDOH_6: {
    loinc: '93038-8',
    category: { code: 'stress', display: 'Stress' },
    display: 'Stress level',
    answers: {
      not_at_all: { code: 'LA6568-5', display: 'Not at all' },
      a_little_bit: { code: 'LA13863-8', display: 'A little bit' },
      somewhat: { code: 'LA13909-9', display: 'Somewhat' },
      quite_a_bit: { code: 'LA13902-4', display: 'Quite a bit' },
      very_much: { code: 'LA13914-9', display: 'Very much' },
    },
  },
};

/** LOINC 96778-6: the standard "problems with the place where you live" item. */
export const HOUSING_PROBLEMS_CODE = { loinc: '96778-6', display: 'Problems with place where you live' };

/**
 * Findings that match an answer on that item. Peeling paint is not listed as lead,
 * because the inspection does not confirm lead.
 */
export const HOUSING_PROBLEMS: { code: string; display: string; findings: Record<string, string[]> }[] = [
  { code: 'LA31996-4', display: 'Pests such as bugs, ants, or mice', findings: { US014: ['yes'], US024: ['yes'] } },
  {
    code: 'LA28580-1',
    display: 'Mold',
    findings: {
      US035: ['yes'],
      B6a: ['less_than_a4_paper', 'more_than_a4_paper_and_less_than_standard_door', 'more_than_standard_door'],
      H1: ['less_than_a4_paper', 'more_than_a4_paper_and_less_than_standard_door', 'more_than_standard_door'],
    },
  },
  { code: 'LA31998-0', display: 'Lack of heat', findings: { US016: ['no'] } },
  { code: 'LA31999-8', display: 'Oven or stove not working', findings: { US036: ['no'] } },
  {
    code: 'LA32000-4',
    display: 'Smoke detectors missing or not working',
    findings: { US043: ['no'], D7: ['no'], ELDER_21: ['no'], ELDER_22: ['not_applicable'] },
  },
  { code: 'LA32001-2', display: 'Water leaks', findings: { US023: ['yes'], US026: ['yes'] } },
];
