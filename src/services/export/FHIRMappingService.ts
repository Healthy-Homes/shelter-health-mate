// Converts one visit to an HL7 FHIR R4 Bundle.
//
// Profiles claimed (checked with the official HL7 validator, see docs/fhir-validation.md):
// - Patient: US Core 7.0.0
// - All answers: US Core 7.0.0 screening and assessment observation
// - Answers with a standard LOINC question: also Gravity SDOH Clinical Care screening response
// The DiagnosticReport is plain R4: no LOINC report code was found that fits a home health assessment.

import {
  FHIRBundle, FHIRCodeableConcept, FHIRDiagnosticReport, FHIRObservation, FHIRPatient, FHIRReference, FHIRResource,
} from '../../types/export/fhirTypes';
import { AssessmentRecord, ChecklistItem, ResponseMap } from '../../types/checklist';
import { HOUSING_PROBLEMS, HOUSING_PROBLEMS_CODE, QUESTION_CODES } from '../../constants/clinicalMappings';
import { IdentifiedIssue, IssueIdentificationService, isQuestionVisible } from '../assessment/IssueIdentificationService';
import { getAnswerText, getOptionLabel, getQuestionText } from '../../utils/assessmentText';

const LOINC = 'http://loinc.org';
const APP = 'https://shelterhealth.app/fhir';
const OBSERVATION_CATEGORY = 'http://terminology.hl7.org/CodeSystem/observation-category';

const category = (code: string, display: string): FHIRCodeableConcept => ({
  coding: [{ system: OBSERVATION_CATEGORY, code, display }],
});
const SURVEY = category('survey', 'Survey');
const SDOH: FHIRCodeableConcept = {
  coding: [{ system: 'http://hl7.org/fhir/us/core/CodeSystem/us-core-category', code: 'sdoh', display: 'SDOH' }],
};
const gravityCategory = ({ code, display }: { code: string; display: string }): FHIRCodeableConcept => ({
  coding: [{ system: 'http://hl7.org/fhir/us/sdoh-clinicalcare/CodeSystem/SDOHCC-CodeSystemTemporaryCodes', code, display }],
});

const PROFILES = {
  patient: 'http://hl7.org/fhir/us/core/StructureDefinition/us-core-patient',
  screening: 'http://hl7.org/fhir/us/core/StructureDefinition/us-core-observation-screening-assessment',
  gravity: 'http://hl7.org/fhir/us/sdoh-clinicalcare/StructureDefinition/SDOHCC-ObservationScreeningResponse',
};

/** Readable summary that record systems can show as is. */
const narrative = (...lines: string[]) => ({
  status: 'generated' as const,
  div: `<div xmlns="http://www.w3.org/1999/xhtml">${lines.map(line => `<p>${line
    .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')}</p>`).join('')}</div>`,
});

const urn = (id: string) => `urn:uuid:${id}`;
const refTo = (resource: { id: string }): FHIRReference => ({ reference: urn(resource.id) });

export interface FHIRExportOptions {
  /** Only answers that have an exact standard code. */
  codedOnly?: boolean;
  includeName?: boolean;
  omitItems?: string[];
  /** Provider report as base64 PDF, carried inside the file. */
  reportPdf?: string;
}

export class FHIRMappingService {
  static createFHIRBundle(
    record: AssessmentRecord,
    responses: ResponseMap,
    allQuestions: ChecklistItem[],
    { codedOnly = false, includeName = false, omitItems = [], reportPdf }: FHIRExportOptions = {}
  ): FHIRBundle {
    const now = new Date().toISOString();
    const questions = allQuestions.filter(q => !omitItems.includes(q.item_id));
    const issues = IssueIdentificationService.identifyIssues(questions, responses);

    const showName = includeName && record.residentName;
    const patient: FHIRPatient = {
      resourceType: 'Patient',
      id: crypto.randomUUID(),
      meta: { profile: [PROFILES.patient] },
      text: narrative(showName ? `Resident: ${record.residentName}` : 'Resident (name left out)'),
      identifier: [{ system: `${APP}/assessment-subject`, value: record.assessmentId }],
      // The app takes one "Name/ID" field, so the parts of the name are not known.
      name: [{
        ...(showName ? { text: record.residentName } : {}),
        extension: [{
          url: 'http://hl7.org/fhir/StructureDefinition/data-absent-reason',
          valueCode: showName ? 'unknown' : 'masked',
        }],
      }],
      gender: 'unknown', // not asked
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

    const conclusion = this.createConclusion(
      issues, answered.length, questions.filter(q => isQuestionVisible(q, responses)).length
    );
    const report: FHIRDiagnosticReport = {
      resourceType: 'DiagnosticReport',
      id: crypto.randomUUID(),
      text: narrative('Home health assessment', conclusion),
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
      conclusion,
      ...(reportPdf ? {
        presentedForm: [{
          contentType: 'application/pdf', language: 'en', data: reportPdf, title: 'Home health assessment: provider report',
        }],
      } : {}),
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
      meta: { profile: [standard ? PROFILES.gravity : PROFILES.screening] },
      text: narrative(text, getAnswerText(question, responses, 'en')),
      status: 'final',
      category: [
        SURVEY,
        ...(question.item_id.startsWith('SDOH_') ? [SDOH] : []),
        ...(standard ? [gravityCategory(standard.category)] : []),
      ],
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
      meta: { profile: [PROFILES.gravity] },
      text: narrative(`Problems found in the home: ${problems.map(problem => problem.display).join('; ')}`),
      status: 'final',
      category: [SURVEY, SDOH, gravityCategory({ code: 'inadequate-housing', display: 'Inadequate Housing' })],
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
