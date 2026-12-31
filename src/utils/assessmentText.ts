// Wording of questions, answers and sections in any supported language.
// Shared by the screens and every export.

import i18n, { LANGUAGES, LanguageCode } from '../i18n';
import { ChecklistItem, ResponseMap } from '../types/checklist';

type Dictionary = Record<string, Record<string, { question: string; action?: string }>> & {
  common: { responses: Record<string, string> };
};

const questionsFor = (language: LanguageCode) =>
  LANGUAGES[language].translation.questions as unknown as Dictionary;

const translationGroup = (itemId: string): string => {
  if (itemId.startsWith('US')) return 'us';
  if (itemId.startsWith('ELDER_')) return 'elder';
  if (itemId.startsWith('SDOH_')) return 'sdoh';
  return 'taiwan';
};

export function getQuestionText(question: ChecklistItem, language: LanguageCode): string {
  const translated = questionsFor(language)[translationGroup(question.item_id)]?.[question.item_id];
  return translated?.question ?? question.question_text;
}

/** Plain-language next step for a finding. The Taiwan checklist has none yet. */
export function getActionText(question: ChecklistItem, language: LanguageCode): string | undefined {
  return questionsFor(language)[translationGroup(question.item_id)]?.[question.item_id]?.action;
}

export function getOptionLabel(question: ChecklistItem, value: string, language: LanguageCode): string {
  const responses = questionsFor(language).common.responses;
  const label = Array.isArray(question.response_options)
    ? question.response_options.find(option => option.value === value)?.label
    : undefined;
  // Try the full label first: "No smoke alarms" must not be shown as a plain "N/A".
  return (label && responses[label]) || (language === 'en' && label) || responses[value] || label || value;
}

/** Readable answer, including multiple choices and any "other" text. */
export function getAnswerText(question: ChecklistItem, responses: ResponseMap, language: LanguageCode): string {
  const response = responses[question.item_id];
  if (!response) return '';
  if (question.response_type === 'numeric') return response;
  const answer = response.split('|').map(value => getOptionLabel(question, value, language)).join('; ');
  const other = response === 'other' ? responses[`${question.item_id}__other`]?.trim() : '';
  return other ? `${answer}: ${other}` : answer;
}

export const translate = (language: LanguageCode, key: string, options: Record<string, unknown> = {}): string =>
  i18n.t(key, { ...options, lng: language }) as string;
