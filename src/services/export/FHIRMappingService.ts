// Converts one visit to an HL7 FHIR R4 Bundle.
//
// This is base FHIR R4. It does not claim US Core or Gravity (SDOHCC) conformance,
// which needs profile validation first.

import {
  FHIRBundle, FHIRCodeableConcept, FHIRDiagnosticReport, FHIRObservation, FHIRPatient, FHIRReference, FHIRResource,
} from '../../types/export/fhirTypes';
import { AssessmentRecord, ChecklistItem, ResponseMap } from '../../types/checklist';
import { HOUSING_PROBLEMS, HOUSING_PROBLEMS_CODE, QUESTION_CODES } from '../../constants/clinicalMappings';
import { IdentifiedIssue, IssueIdentificationService, isQuestionVisible } from '../assessment/IssueIdentificationService';
import { getAnswerText, getOptionLabel, getQuestionText } from '../../utils/assessmentText';
import { LANGUAGES, LanguageCode } from '../../i18n';

const LOINC = 'http://loinc.org';
const APP = 'https://shelterhealth.app/fhir';
const OBSERVATION_CATEGORY = 'http://terminology.hl7.org/CodeSystem/observation-category';

const category = (code: string, display: string): FHIRCodeableConcept => ({
  coding: [{ system: OBSERVATION_CATEGORY, code, display }],
});
const SURVEY = category('survey', 'Survey');
const SOCIAL_HISTORY = category('social-history', 'Social History');

const urn = (id: string) => `urn:uuid:${id}`;
const refTo = (resource: { id: string }): FHIRReference => ({ reference: urn(resource.id) });

export interface FHIRExportOptions {
  /** Only answers that have an exact standard code. */
  codedOnly?: boolean;
  includeName?: boolean;
  language: LanguageCode;
}

export class FHIRMappingService {
  static createFHIRBundle(
    record: AssessmentRecord,
    responses: ResponseMap,
    questions: ChecklistItem[],
    { codedOnly = false, includeName = false, language }: FHIRExportOptions
  ): FHIRBundle {
    const now = new Date().toISOString();
    const issues = IssueIdentificationService.identifyIssues(questions, responses);

    const patient: FHIRPatient = {
      resourceType: 'Patient',
      id: crypto.randomUUID(),
      identifier: [{ system: `${APP}/assessment-subject`, value: record.assessmentId }],
      ...(includeName && record.residentName ? { name: [{ text: record.residentName }] } : {}),
      communication: [{
        language: {
          coding: [{
            system: 'urn:ietf:bcp:47',
            code: LANGUAGES[language].locale,
          }],
        },
        preferred: true,
      }],
    };

    const answered = questions.filter(q => responses[q.item_id] && isQuestionVisible(q, responses));
    const byItem = new Map<string, FHIRObservation>();
    answered.forEach(question => {
      byItem.set(question.item_id, this.createObservation(question, responses, record, patient,
        issues.find(issue => issue.item_id === question.item_id)));
    });

    const housing = this.createHousingProblems(responses, byItem, record, patient);
    // The housing summary points to the inspection answers behind it, so those always travel with it.
    const housingSources = new Set(housing?.derivedFrom?.map(ref => ref.reference));
    const observations = [...byItem.entries()]
      .filter(([itemId, obs]) => !codedOnly || QUESTION_CODES[itemId] || housingSources.has(urn(obs.id)))
      .map(([, obs]) => obs);
    if (housing) observations.push(housing);

    const report: FHIRDiagnosticReport = {
      resourceType: 'DiagnosticReport',
      id: crypto.randomUUID(),
      identifier: [{ system: `${APP}/assessment`, value: record.assessmentId }],
      status: 'final',
      category: [{ text: 'Home health assessment' }],
      code: {
        coding: [{ system: `${APP}/CodeSystem/report-type`, code: 'home-health-assessment', display: 'Home health assessment' }],
        text: 'Home health assessment',
      },
      subject: refTo(patient),
      effectiveDateTime: record.startedAt,
      issued: now,
      ...(observations.length ? { result: observations.map(refTo) } : {}),
      conclusion: this.createConclusion(issues, answered.length, questions.filter(q => isQuestionVisible(q, responses)).length),
    };

    const resources: FHIRResource[] = [patient, report, ...observations];
    return {
      resourceType: 'Bundle',
      id: crypto.randomUUID(),
      type: 'collection',
      timestamp: now,
      entry: resources.map(resource => ({ fullUrl: urn(resource.id), resource })),
    };
  }

  private static createObservation(
    question: ChecklistItem,
    responses: ResponseMap,
    record: AssessmentRecord,
    patient: FHIRPatient,
    issue: IdentifiedIssue | undefined
  ): FHIRObservation {
    const standard = QUESTION_CODES[question.item_id];
    const text = getQuestionText(question, 'en');
    return {
      resourceType: 'Observation',
      id: crypto.randomUUID(),
      status: 'final',
      category: question.item_id.startsWith('SDOH_') ? [SOCIAL_HISTORY, SURVEY] : [SURVEY],
      code: {
        coding: [
          ...(standard ? [{ system: LOINC, code: standard.loinc, display: standard.display }] : []),
          { system: `${APP}/CodeSystem/assessment-item`, code: question.item_id, display: text },
        ],
        text,
      },
      subject: refTo(patient),
      effectiveDateTime: record.startedAt,
      ...this.createValue(question, responses),
      ...(issue ? {
        interpretation: [{
          coding: [{
            system: 'http://terminology.hl7.org/CodeSystem/v3-ObservationInterpretation', code: 'A', display: 'Abnormal',
          }],
          text: `Needs attention (${issue.category} priority)`,
        }],
      } : {}),
    };
  }

  private static createValue(question: ChecklistItem, responses: ResponseMap): Partial<FHIRObservation> {
    const response = responses[question.item_id];

    if (question.response_type === 'numeric') {
      const value = Number(response);
      return Number.isFinite(value) ? { valueQuantity: { value } } : { valueString: response };
    }
    if (question.response_type === 'multi_select') {
      return { valueString: getAnswerText(question, responses, 'en') };
    }

    const standard = QUESTION_CODES[question.item_id];
    if (!standard && (response === 'yes' || response === 'no')) return { valueBoolean: response === 'yes' };

    const standardAnswer = standard?.answers[response];
    return {
      valueCodeableConcept: {
        coding: [
          ...(standardAnswer ? [{ system: LOINC, ...standardAnswer }] : []),
          { system: `${APP}/CodeSystem/assessment-answer`, code: response, display: getOptionLabel(question, response, 'en') },
        ],
        text: getAnswerText(question, responses, 'en'),
      },
    };
  }

  /** Summarizes inspection findings under the standard LOINC housing problems item. */
  private static createHousingProblems(
    responses: ResponseMap,
    byItem: Map<string, FHIRObservation>,
    record: AssessmentRecord,
    patient: FHIRPatient
  ): FHIRObservation | undefined {
    const problems = HOUSING_PROBLEMS
      .map(problem => ({
        ...problem,
        sources: Object.entries(problem.findings)
          .filter(([itemId, values]) => byItem.has(itemId) && values.includes(responses[itemId]))
          .map(([itemId]) => byItem.get(itemId)!),
      }))
      .filter(problem => problem.sources.length > 0);
    if (!problems.length) return undefined;

    const code: FHIRCodeableConcept = {
      coding: [{ system: LOINC, code: HOUSING_PROBLEMS_CODE.loinc, display: HOUSING_PROBLEMS_CODE.display }],
    };
    return {
      resourceType: 'Observation',
      id: crypto.randomUUID(),
      status: 'final',
      category: [SOCIAL_HISTORY, SURVEY],
      code,
      subject: refTo(patient),
      effectiveDateTime: record.startedAt,
      note: [{ text: 'Derived from home inspection answers, not asked of the resident as a screening question.' }],
      derivedFrom: problems.flatMap(problem => problem.sources.map(refTo)),
      component: problems.map(({ code: answer, display }) => ({
        code,
        valueCodeableConcept: { coding: [{ system: LOINC, code: answer, display }] },
      })),
    };
  }

  private static createConclusion(issues: IdentifiedIssue[], answered: number, total: number): string {
    const coverage = `${answered} of ${total} applicable questions were answered.`;
    if (!issues.length) return `The answers given did not point to any problems. ${coverage}`;
    const counts = (['critical', 'high', 'moderate', 'low'] as const)
      .map(level => [level, issues.filter(issue => issue.category === level).length] as const)
      .filter(([, count]) => count > 0)
      .map(([level, count]) => `${count} ${level}`)
      .join(', ');
    return `${issues.length} item${issues.length > 1 ? 's' : ''} need attention (${counts}). ${coverage}`;
  }
}
