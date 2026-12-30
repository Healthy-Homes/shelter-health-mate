// The single place that decides which answers are problems.
// The results screen, PDF, FHIR and CSV exports all use it, so they always agree.

import { ChecklistItem, ResponseMap } from '../../types/checklist';
import { TAIWAN_HAZARD_RULES } from './taiwanHazardRules';

export type IssueCategory = 'critical' | 'high' | 'moderate' | 'low';

export interface IdentifiedIssue {
  item_id: string;
  question_text: string;
  response: string;
  risk_score: number;
  category: IssueCategory;
  section: string;
}

const PRIORITY_SCORES: Record<string, number> = { critical: 90, high: 70, medium: 50, low: 30, none: 0 };
const PRIORITY_STEPS = ['none', 'low', 'medium', 'high', 'critical'];

const SDOH_SCORES: Record<string, Record<string, number>> = {
  SDOH_1: { often_true: 75, sometimes_true: 52.5 },
  SDOH_2: { often_true: 80, sometimes_true: 56 },
  SDOH_3: { transitional: 85, temporary: 59.5 },
  SDOH_4: { yes: 60 },
  SDOH_5: { less_than_once_week: 55, '1_2_times_week': 55 },
  SDOH_6: { very_much: 50, quite_a_bit: 50, somewhat: 35 },
  SDOH_7: { no: 70 },
  SDOH_8: { no: 65 },
};

/** Risk score (0-100) for one answer. 0 means the answer is not a problem. */
export function scoreResponse(question: ChecklistItem, response: string | undefined): number {
  if (!response) return 0;

  if (SDOH_SCORES[question.item_id]) return SDOH_SCORES[question.item_id][response] ?? 0;

  const taiwanRule = TAIWAN_HAZARD_RULES[question.item_id]?.[response];
  if (taiwanRule) {
    const step = PRIORITY_STEPS.indexOf(question.priority) - (taiwanRule === 'reduced' ? 1 : 0);
    return PRIORITY_SCORES[PRIORITY_STEPS[Math.max(step, 1)]];
  }

  if (response === 'yes') return question.risk_score_yes ?? 0;
  if (response === 'no') return question.risk_score_no ?? 0;

  // "Not sure", or an N/A option that is itself a problem (e.g. "No smoke alarms")
  if (Array.isArray(question.response_options)) {
    const weight = question.response_options.find(o => o.value === response)?.weight ?? 0;
    return Math.round(weight * Math.max(question.risk_score_yes ?? 0, question.risk_score_no ?? 0));
  }
  return 0;
}

export function categorizeRisk(score: number): IssueCategory {
  if (score >= 80) return 'critical';
  if (score >= 60) return 'high';
  if (score >= 40) return 'moderate';
  return 'low';
}

/** False when a follow-up question does not apply because of an earlier answer. */
export function isQuestionVisible(question: ChecklistItem, responses: ResponseMap): boolean {
  const condition = question.conditional;
  if (!condition) return true;
  const parent = responses[condition.question_id];
  if (!parent) return false;

  const selected = new Set(parent.split('|').filter(Boolean));
  if (condition.value !== undefined) return selected.has(condition.value);
  if (condition.value_not !== undefined) {
    const excluded = Array.isArray(condition.value_not) ? condition.value_not : [condition.value_not];
    return !excluded.some(value => selected.has(value));
  }
  return true;
}

export class IssueIdentificationService {
  /** Problems found, most serious first. Answers to hidden follow-ups are ignored. */
  static identifyIssues(questions: ChecklistItem[], responses: ResponseMap): IdentifiedIssue[] {
    return questions
      .filter(question => isQuestionVisible(question, responses))
      .map(question => ({ question, score: scoreResponse(question, responses[question.item_id]) }))
      .filter(({ score }) => score > 0)
      .map(({ question, score }) => ({
        item_id: question.item_id,
        question_text: question.question_text,
        response: responses[question.item_id],
        risk_score: score,
        category: categorizeRisk(score),
        section: question.section,
      }))
      .sort((a, b) => b.risk_score - a.risk_score);
  }
}
