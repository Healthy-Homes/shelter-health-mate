import { describe, expect, it } from 'vitest';
import { CHECKLISTS, buildSections } from '../data/assessmentSections';
import { IssueIdentificationService } from '../services/assessment/IssueIdentificationService';
import { TAIWAN_HAZARD_RULES } from '../services/assessment/taiwanHazardRules';
import { HOUSING_PROBLEMS, QUESTION_CODES } from '../constants/clinicalMappings';
import { FHIRMappingService } from '../services/export/FHIRMappingService';
import { CSVExportService } from '../services/export/CSVExportService';
import { decryptVisit, encryptVisit } from '../utils/visitFile';
import { AssessmentRecord, ChecklistItem, ResponseMap } from '../types/checklist';
import { LANGUAGES, LanguageCode } from '../i18n';
import { getActionText, getOptionLabel, getQuestionText } from '../utils/assessmentText';

const all = Object.values(CHECKLISTS).flat();
const byId = new Map(all.map(q => [q.item_id, q]));
const flagged = (questions: ChecklistItem[], responses: ResponseMap) =>
  IssueIdentificationService.identifyIssues(questions, responses).map(i => `${i.item_id}:${i.category}`);

const record: AssessmentRecord = {
  assessmentId: '7d9f3a52-6f0e-4a46-9c39-0a7f1b1d2c3e', assessmentType: 'us+sdoh', startedAt: '2026-12-30T12:00:00.000Z',
  residentName: '王小明', numberOfResidents: 3, tenureMonths: '12',
};

describe('hazard detection', () => {
  it('reports serious Taiwan hazards', () => {
    expect(flagged(CHECKLISTS.taiwan, {
      B6a: 'more_than_standard_door', D6a: 'yes', D6c: 'no', D8: 'no', D7: 'unsure',
    })).toEqual(expect.arrayContaining(['B6a:critical', 'D6c:critical', 'D8:critical', 'D7:moderate']));
  });

  it('reports elder safety hazards on multiple choice questions', () => {
    expect(flagged(CHECKLISTS.elder, { ELDER_32: 'no', ELDER_5: 'no', ELDER_22: 'not_applicable', ELDER_3: 'not_applicable' }))
      .toEqual(['ELDER_32:critical', 'ELDER_5:critical', 'ELDER_22:critical']);
  });

  it('does not report safe answers', () => {
    expect(flagged(CHECKLISTS.us, { US016: 'yes', US035: 'no', US043: 'yes', US010: 'not_applicable' })).toEqual([]);
    expect(flagged(CHECKLISTS.taiwan, { B6a: 'none', D8: 'yes', D6c: 'yes', G3: 'every_time', I6f: 'no' })).toEqual([]);
    expect(flagged(CHECKLISTS.sdoh, { SDOH_1: 'never_true', SDOH_4: 'no', SDOH_7: 'yes' })).toEqual([]);
  });

  it('ignores a follow-up answer once its parent answer hides it', () => {
    expect(flagged(CHECKLISTS.taiwan, { D6a: 'no', D6c: 'no' })).toEqual([]);
  });
});

describe('checklist data', () => {
  it('uses rules and codes only for questions and answers that exist', () => {
    const used: [string, string[]][] = [
      ...Object.entries(TAIWAN_HAZARD_RULES).map(([id, r]): [string, string[]] => [id, Object.keys(r)]),
      ...Object.entries(QUESTION_CODES).map(([id, c]): [string, string[]] => [id, Object.keys(c.answers)]),
      ...HOUSING_PROBLEMS.flatMap(p => Object.entries(p.findings)),
    ];
    used.forEach(([id, values]) => {
      const options = byId.get(id)?.response_options;
      expect(options, id).toBeDefined();
      const known = Array.isArray(options) ? options.map(o => o.value) : options!.split(',').map(o => o.trim());
      values.forEach(value => expect(known, `${id} ${value}`).toContain(value));
    });
  });

  it('puts every question in exactly one section', () => {
    const ids = buildSections(['taiwan', 'us', 'elder', 'sdoh']).flatMap(s => s.questions.map(q => q.item_id));
    expect(ids).toHaveLength(all.length);
    expect(new Set(ids).size).toBe(all.length);
  });

  it('has every question, answer and screen text in every language', () => {
    const flatten = (value: object, path = ''): string[] => Object.entries(value).flatMap(([key, child]) =>
      typeof child === 'object' ? flatten(child, `${path}${key}.`) : [`${path}${key}`]);
    // Spanish holds only text the app uses, so it is the list the other languages must cover.
    const { questions: _questions, ...screens } = LANGUAGES.es.translation;
    const needed = flatten(screens);

    (Object.keys(LANGUAGES) as LanguageCode[]).forEach(language => {
      const { questions, ...ui } = LANGUAGES[language].translation;
      const present = new Set(flatten(ui));
      expect(needed.filter(key => !present.has(key)), `${language} screens`).toEqual([]);

      const ids = new Set(Object.values(questions).flatMap(group => Object.keys(group)));
      expect(all.map(q => q.item_id).filter(id => !ids.has(id)), `${language} questions`).toEqual([]);

      const responses = questions.common.responses as Record<string, string>;
      const untranslated = all.flatMap(q => (Array.isArray(q.response_options)
        ? q.response_options
        : q.response_options.split(',').filter(Boolean).map(value => ({ value: value.trim(), label: '' })))
        // A label with extra detail needs its own entry, so "No smoke alarms" is never shown as "N/A".
        .filter(({ value, label }) => language === 'en'
          ? !label && !responses[value]
          : !(responses[label] || (responses[value] && !['na', 'not_applicable'].includes(value)) || ['', 'N/A', 'Not applicable'].includes(label)))
        .map(({ value, label }) => `${q.item_id}=${value} (${label})`));
      expect(untranslated, `${language} answers`).toEqual([]);
    });
  });

  it('has a next step in every language for every US finding', () => {
    const us = all.filter(q => /^(US|ELDER_|SDOH_)/.test(q.item_id));
    (Object.keys(LANGUAGES) as LanguageCode[]).forEach(language =>
      expect(us.filter(q => !getActionText(q, language)).map(q => q.item_id), language).toEqual([]));
  });

  it('has Traditional Chinese for every question and answer', () => {
    const missing = all.flatMap(q => [
      ...(/[\u4e00-\u9fff]/.test(getQuestionText(q, 'zh')) ? [] : [q.item_id]),
      ...(Array.isArray(q.response_options) ? q.response_options.map(o => o.value) : q.response_options.split(',').filter(Boolean))
        .filter(v => !/[\u4e00-\u9fff]/.test(getOptionLabel(q, v.trim(), 'zh'))).map(v => `${q.item_id}=${v}`),
    ]);
    expect(missing).toEqual([]);
  });
});

describe('FHIR export', () => {
  const questions = [...CHECKLISTS.us, ...CHECKLISTS.sdoh];
  const responses = { US035: 'yes', US016: 'yes', US001: 'yes', SDOH_6: 'very_much', SDOH_4: 'yes' };
  const bundle = FHIRMappingService.createFHIRBundle(record, responses, questions);

  it('states the hazards in the conclusion', () => {
    const report = bundle.entry.map(e => e.resource).find(r => r.resourceType === 'DiagnosticReport');
    expect(report).toMatchObject({ conclusion: expect.stringContaining('3 items need attention') });
  });

  it('has only references that resolve, and no name unless chosen', () => {
    const json = JSON.stringify(bundle);
    const urls = new Set(bundle.entry.map(e => e.fullUrl));
    [...json.matchAll(/"reference":"([^"]+)"/g)].forEach(([, ref]) => expect(urls).toContain(ref));
    expect(json).not.toContain(record.residentName);
    expect(json).toContain('LA28580-1');
  });

  it('keeps only coded answers and their sources when asked', () => {
    const coded = JSON.stringify(FHIRMappingService.createFHIRBundle(record, responses, questions, { codedOnly: true }));
    expect(coded).toContain('"US035"');
    expect(coded).not.toContain('"US001"');
  });
});

describe('CSV export', () => {
  const csv = CSVExportService.generateCSV(record, { US016: 'yes', US035: 'yes' }, CHECKLISTS.us);
  const row = (id: string) => csv.split('\r\n').find(line => line.startsWith(`${id},`))!;

  it('marks a mold finding as an issue and working heat as fine', () => {
    expect(row('US035')).toContain(',answered,80,true,');
    expect(row('US016')).toContain(',answered,0,false,');
  });
  it('fills the Chinese columns and leaves the name out', () => {
    expect(row('US035')).toMatch(/[\u4e00-\u9fff]/);
    expect(csv).not.toContain(record.residentName);
  });
});

describe('saved visits', () => {
  const session = { residentName: '王小明', responses: { US035: 'yes' } } as unknown as Parameters<typeof encryptVisit>[0];

  it('opens with the right password only, and hides the contents', async () => {
    const content = await encryptVisit(session, 'correct horse');
    expect(content).not.toContain('US035');
    expect(await decryptVisit(content, 'correct horse')).toEqual(session);
    await expect(decryptVisit(content, 'wrong horse')).rejects.toThrow();
    await expect(decryptVisit('{"format":"other"}', 'correct horse')).rejects.toThrow();
  });
});
