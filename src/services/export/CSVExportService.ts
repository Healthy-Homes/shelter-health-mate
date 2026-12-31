// Research export: one row per question, answered or not, in English and Traditional Chinese.
// Column names and order match earlier exports.

import { AssessmentRecord, ChecklistItem, ResponseMap } from '../../types/checklist';
import { QUESTION_CODES } from '../../constants/clinicalMappings';
import { isQuestionVisible, scoreResponse } from '../assessment/IssueIdentificationService';
import { getAnswerText, getQuestionText } from '../../utils/assessmentText';

const HEADERS = [
  'QuestionID', 'QuestionText_EN', 'QuestionText_ZH', 'Section', 'ResponseValue', 'ResponseText_EN', 'ResponseText_ZH',
  'ResponseStatus', 'RiskScore', 'HasIssue', 'Category', 'AssessmentType', 'Timestamp', 'ParticipantID', 'SessionID',
  'QuestionOrder', 'ResponseType', 'IsRequired', 'LOINC_Code', 'LOINC_Display', 'SNOMED_Code', 'SNOMED_Display',
  'ICD10_Code', 'ICD10_Display',
];

const categoryOf = (itemId: string) =>
  itemId.startsWith('SDOH_') ? 'Social Determinants'
    : itemId.startsWith('ELDER_') ? 'Elder Safety'
      : 'Housing & Environment';

/** Quotes a field, and stops spreadsheets from running typed text as a formula. */
const toField = (value: string | number | boolean): string => {
  let text = String(value);
  if (typeof value === 'string' && /^[=+\-@\t\r]/.test(text)) text = `'${text}`;
  return /[",\r\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
};

export class CSVExportService {
  static generateCSV(
    record: AssessmentRecord,
    responses: ResponseMap,
    questions: ChecklistItem[],
    { includeName = false }: { includeName?: boolean } = {}
  ): string {
    const rows = questions.map((question, index) => {
      const visible = isQuestionVisible(question, responses);
      const response = visible ? responses[question.item_id] ?? '' : '';
      const score = scoreResponse(question, response);
      const standard = QUESTION_CODES[question.item_id];
      return [
        question.item_id,
        getQuestionText(question, 'en'),
        getQuestionText(question, 'zh'),
        question.section,
        response,
        response && getAnswerText(question, responses, 'en'),
        response && getAnswerText(question, responses, 'zh'),
        response ? 'answered' : visible ? 'not_answered' : 'not_applicable',
        score,
        score > 0,
        categoryOf(question.item_id),
        record.assessmentType,
        record.startedAt,
        includeName ? record.residentName : record.assessmentId,
        record.assessmentId,
        index + 1,
        question.response_type,
        false,
        standard?.loinc ?? '',
        standard?.display ?? '',
        '', '', '', '',
      ];
    });
    // The byte order mark makes Excel read the Chinese columns correctly.
    return '\uFEFF' + [HEADERS, ...rows].map(row => row.map(toField).join(',')).join('\r\n');
  }
}
