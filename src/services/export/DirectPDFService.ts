// Builds the two printable reports: a short summary for the household and a full report for providers.

import jsPDF from 'jspdf';
import { AssessmentRecord, ChecklistItem, ResponseMap } from '../../types/checklist';
import { AssessmentSection } from '../../data/assessmentSections';
import { IdentifiedIssue, IssueIdentificationService, IssueCategory, isQuestionVisible } from '../assessment/IssueIdentificationService';
import { HOUSING_PROBLEMS, HOUSING_PROBLEMS_CODE, QUESTION_CODES } from '../../constants/clinicalMappings';
import { getActionText, getAnswerText, getQuestionText, translate } from '../../utils/assessmentText';
import { LANGUAGES, LanguageCode } from '../../i18n';
import { LocalHazards } from '../../types/localHazards';
import { describeHazards, hazardPlace } from '../../utils/hazardText';

const LOGO_URL = '/shelter-health-logo.png';
const CJK_FONT_URL = '/fonts/NotoSansTC-Regular-subset.ttf';
const CJK_FONT = 'NotoSansTC';

const LEFT = 20;
const WIDTH = 170;
const BOTTOM = 278;
const GREEN: [number, number, number] = [42, 104, 55];
const GRAY: [number, number, number] = [90, 90, 90];
const GROUP_COLORS: Record<IssueCategory, [number, number, number]> = {
  critical: [185, 28, 28], high: [194, 65, 12], moderate: [146, 100, 0], low: [55, 65, 81],
};

/** Findings about the person rather than the building, which a landlord should not see. */
const PERSONAL_ELDER_ITEMS = ['ELDER_28', 'ELDER_29', 'ELDER_30', 'ELDER_31', 'ELDER_37', 'ELDER_40'];
const isPersonal = (itemId: string) => itemId.startsWith('SDOH_') || PERSONAL_ELDER_ITEMS.includes(itemId);

type Translate = (key: string, values?: Record<string, unknown>) => string;

export interface PDFReportOptions {
  language: LanguageCode;
  includeName: boolean;
  /** Items kept out of the report. The report never says so: that alone could put someone at risk. */
  omitItems?: string[];
}

export interface PDFReportInput {
  record: AssessmentRecord;
  responses: ResponseMap;
  sections: AssessmentSection[];
  notes: Record<string, string>;
  localHazards?: LocalHazards | null;
}

const loadImage = (url: string) => new Promise<HTMLImageElement>((resolve, reject) => {
  const image = new Image();
  image.onload = () => resolve(image);
  image.onerror = () => reject(new Error(`Could not load ${url}`));
  image.src = url;
});

const loadBase64 = async (url: string): Promise<string> => {
  const response = await fetch(url);
  if (!response.ok) throw new Error(`Could not load ${url}`);
  const blob = await response.blob();
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve((reader.result as string).split(',')[1]);
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(blob);
  });
};

let cjkFont: Promise<string> | undefined;

/** Keeps the Chinese font in memory, so a report can still be made if the connection drops. */
export const loadCjkFont = (): Promise<string> => {
  cjkFont ??= loadBase64(CJK_FONT_URL).catch(error => {
    cjkFont = undefined; // allow another try
    throw error;
  });
  return cjkFont;
};

/** The PDF's built-in fonts only cover Western European text. */
// eslint-disable-next-line no-control-regex
const needsUnicodeFont = (text: string) => /[^\u0000-\u00FF\u2013\u2014\u2018\u2019\u201C\u201D\u2022\u2026]/.test(text);

export class DirectPDFService {
  private doc = new jsPDF({ compress: true });
  private font = 'helvetica';
  private y = 20;

  /**
   * Next steps for the resident. Home repairs come first, on pages that are safe to hand to a landlord.
   * Personal needs go on a separate last page.
   */
  async generateHouseholdSummary(input: PDFReportInput, options: PDFReportOptions): Promise<Blob> {
    const { language } = options;
    const { t, questions, issues } = await this.prepare(input, options);
    const found = t('report.found');

    // Two answers can lead to the same step, e.g. the smoke alarm questions on two checklists.
    const stepsFor = (group: IdentifiedIssue[]) => {
      const steps = new Map<string, string[]>();
      group.forEach(issue => {
        const question = questions.find(q => q.item_id === issue.item_id)!;
        const finding = `${getQuestionText(question, language)} ${getAnswerText(question, input.responses, language)}`;
        const action = getActionText(question, language);
        steps.set(action ?? finding, [...(steps.get(action ?? finding) ?? []), ...(action ? [finding] : [])]);
      });
      return [...steps.entries()];
    };
    const homeSteps = stepsFor(issues.filter(issue => !isPersonal(issue.item_id)));
    const personalSteps = stepsFor(issues.filter(issue => isPersonal(issue.item_id)));

    await this.addHeader(t('report.householdTitle'));
    this.addVisitLine(input.record, options, t);
    if (!homeSteps.length) {
      this.y += 6;
      this.addText(t('report.noSteps'), 12);
    } else {
      this.addHeading(t('report.stepsFirst'));
    }

    // The renter and 911 advice is written for the US.
    const showUSAdvice = !input.record.assessmentType.split('+').includes('taiwan');
    const firstPageEnd = 232; // leaves room for that advice at the foot of the page
    homeSteps.forEach(([action, findings], index) => {
      const height = this.measureStep(action, findings);
      if (this.doc.getNumberOfPages() === 1 && this.y + height > firstPageEnd) {
        if (showUSAdvice) this.addUSAdvice(t);
        this.startPage(t('report.moreSteps'));
      }
      this.ensureSpace(height);
      this.addStep(index + 1, action, findings, found);
    });
    if (showUSAdvice && this.doc.getNumberOfPages() === 1) this.addUSAdvice(t);

    if (input.localHazards) {
      // The foot of the first page is taken by the advice above.
      if (this.doc.getNumberOfPages() === 1) {
        this.doc.addPage();
        this.y = 14;
      }
      this.addLocalHazards(input.localHazards, language, t);
    }

    if (personalSteps.length) {
      this.startPage(t('report.supportTitle'));
      this.addText(t('report.supportNote'), 10.5, GRAY);
      this.y += 4;
      personalSteps.forEach(([action, findings], index) => {
        this.ensureSpace(this.measureStep(action, findings));
        this.addStep(index + 1, action, findings, found);
      });
    }

    this.addFooters(t('report.disclaimer'), (page, total) => t('report.page', { page, total }));
    return this.doc.output('blob');
  }

  /** Findings, screening answers with codes, notes and every answer, for a clinic or program. */
  async generateProviderReport(input: PDFReportInput, options: PDFReportOptions): Promise<Blob> {
    const { record, responses, sections, notes } = input;
    const { language, omitItems = [] } = options;
    const { t, questions, issues } = await this.prepare(input, options);
    const visible = questions.filter(q => isQuestionVisible(q, responses));
    const answered = visible.filter(q => responses[q.item_id]);
    const issueFor = (itemId: string) => issues.find(issue => issue.item_id === itemId);

    await this.addHeader(t('report.providerTitle'));
    this.addVisitLine(record, options, t);
    this.addText(`${t('report.reportId')}: ${record.assessmentId}`);
    this.addText(`${t('report.residents')}: ${record.numberOfResidents}`);
    this.addText(`${t('report.tenure')}: ${record.tenureMonths || t('report.notProvided')}`);

    this.addHeading(t('report.summary'));
    const count = (level: IssueCategory) => issues.filter(issue => issue.category === level).length;
    this.addText(t('report.priorityCount', {
      critical: count('critical'), high: count('high'), moderate: count('moderate'), low: count('low'),
    }));
    this.addText(t('report.answered', { answered: answered.length, total: visible.length }));
    this.addText(t('report.sourceNote'), 9.5, GRAY);

    const screening = answered.filter(q => q.item_id.startsWith('SDOH_'));
    if (screening.length) {
      this.addHeading(t('report.screening'));
      screening.forEach(q => {
        const issue = issueFor(q.item_id);
        this.addAnswer(getQuestionText(q, language), getAnswerText(q, responses, language), {
          color: issue ? GROUP_COLORS[issue.category] : undefined,
          detail: [
            issue && t('report.needsFollowUp'),
            QUESTION_CODES[q.item_id] && `${t('report.code')}: LOINC ${QUESTION_CODES[q.item_id].loinc}`,
          ],
        });
      });
    }

    this.addHeading(t('report.homeFindings'));
    const homeIssues = issues.filter(issue => !issue.item_id.startsWith('SDOH_'));
    if (!homeIssues.length) this.addText(t('results.findings.none'));
    (['critical', 'high', 'moderate', 'low'] as const).forEach(level => {
      const group = homeIssues.filter(issue => issue.category === level);
      if (!group.length) return;
      this.addSubheading(t(`results.findings.groups.${level}`), GROUP_COLORS[level]);
      group.forEach(issue => {
        const q = questions.find(item => item.item_id === issue.item_id)!;
        const problem = HOUSING_PROBLEMS.find(item => item.findings[q.item_id]?.includes(responses[q.item_id]));
        this.addAnswer(getQuestionText(q, language), getAnswerText(q, responses, language), {
          detail: [
            q.item_id,
            problem && `${t('report.code')}: LOINC ${HOUSING_PROBLEMS_CODE.loinc} = ${problem.code} (${problem.display})`,
          ],
        });
      });
    });

    if (input.localHazards) this.addLocalHazards(input.localHazards, language, t);

    const written = sections.filter(section => notes[section.id]?.trim());
    if (written.length) {
      this.addHeading(t('report.notes'));
      written.forEach(section => {
        this.addSubheading(t(section.nameKey));
        this.addText(notes[section.id].trim());
      });
    }

    this.addHeading(t('report.allAnswers'));
    const listSections = (items: ChecklistItem[], write: (item: ChecklistItem) => void) => sections.forEach(section => {
      const group = section.questions.filter(q => !omitItems.includes(q.item_id) && items.includes(q));
      if (!group.length) return;
      this.addSubheading(t(section.nameKey));
      group.forEach(write);
    });
    listSections(answered, q => this.addAnswer(getQuestionText(q, language), getAnswerText(q, responses, language)));

    const unanswered = visible.filter(q => !responses[q.item_id]);
    if (unanswered.length) {
      this.addHeading(t('report.unanswered'));
      listSections(unanswered, q => this.addText(getQuestionText(q, language), 10, GRAY));
    }

    this.addFooters(t('report.disclaimer'), (page, total) => t('report.page', { page, total }));
    return this.doc.output('blob');
  }

  private async prepare({ record, responses, sections, notes }: PDFReportInput, { language, omitItems = [] }: PDFReportOptions) {
    const typedText = [record.residentName, ...Object.values(notes), ...Object.values(responses)].join('');
    if (language === 'zh' || needsUnicodeFont(typedText)) {
      this.doc.addFileToVFS('cjk.ttf', await loadCjkFont());
      this.doc.addFont('cjk.ttf', CJK_FONT, 'normal');
      this.font = CJK_FONT;
    }
    const questions = sections.flatMap(section => section.questions).filter(q => !omitItems.includes(q.item_id));
    return {
      t: (key: string, values?: Record<string, unknown>) => translate(language, key, values),
      questions,
      issues: IssueIdentificationService.identifyIssues(questions, responses),
    };
  }

  private addVisitLine(record: AssessmentRecord, { language, includeName }: PDFReportOptions, t: Translate) {
    if (includeName) this.addText(`${t('report.nameId')}: ${record.residentName || t('report.notProvided')}`);
    const date = new Date(record.startedAt).toLocaleDateString(LANGUAGES[language].locale, { dateStyle: 'long' });
    this.addText(`${t('report.date')}: ${date}`);
  }

  private measureStep(action: string, found: string[]): number {
    this.setStyle(12.5, true);
    const actionLines = this.doc.splitTextToSize(action, WIDTH - 12).length;
    this.setStyle(9.5);
    const foundLines = found.reduce((sum, text) => sum + this.doc.splitTextToSize(text, WIDTH - 32).length, 0);
    return actionLines * 6 + foundLines * 4.6 + 4;
  }

  private addStep(number: number, action: string, found: string[], foundLabel: string) {
    this.setStyle(12.5, true, GREEN);
    this.doc.text(`${number}.`, LEFT, this.y);
    this.setStyle(12.5, true);
    this.writeLines(action, 10, 6);
    this.setStyle(9.5, false, GRAY);
    found.forEach(text => this.writeLines(`${foundLabel}: ${text}`, 10, 4.6));
    this.y += 4;
  }

  private addLocalHazards(hazards: LocalHazards, language: LanguageCode, t: Translate) {
    this.addHeading(t('hazards.title'));
    this.addText(hazardPlace(hazards, language), 10.5, GRAY);
    this.y += 2;
    describeHazards(hazards, language).forEach(({ title, finding, advice }) => {
      this.addSubheading(title);
      this.addText(finding);
      if (advice) this.addText(advice, 11, GRAY);
    });
    this.y += 2;
    this.addText(t('hazards.sources'), 9.5, GRAY);
  }

  private startPage(heading: string) {
    this.doc.addPage();
    this.y = 20;
    this.addHeading(heading);
  }

  private addUSAdvice(t: Translate) {
    this.y = 240;
    this.addText(t('report.renters'), 10.5);
    this.y = 254;
    this.doc.setDrawColor(...GROUP_COLORS.critical);
    this.doc.roundedRect(LEFT, this.y, WIDTH, 22, 2, 2);
    this.setStyle(12, true, GROUP_COLORS.critical);
    this.doc.text(t('report.emergencyTitle'), LEFT + 4, this.y + 7);
    this.setStyle(11);
    this.y += 13;
    this.writeLines(t('report.emergency'), 4, 5);
  }

  private setStyle(size: number, bold = false, color: [number, number, number] = [31, 41, 55]) {
    this.doc.setFontSize(size);
    // The Chinese font ships in one weight, so headings there rely on size and color.
    this.doc.setFont(this.font, bold && this.font === 'helvetica' ? 'bold' : 'normal');
    this.doc.setTextColor(...color);
  }

  private ensureSpace(height: number) {
    if (this.y + height > BOTTOM) {
      this.doc.addPage();
      this.y = 20;
    }
  }

  private writeLines(text: string, indent: number, lineHeight: number) {
    (this.doc.splitTextToSize(text, WIDTH - indent) as string[]).forEach(line => {
      this.ensureSpace(lineHeight);
      this.doc.text(line, LEFT + indent, this.y);
      this.y += lineHeight;
    });
  }

  private addText(text: string, size = 11, color?: [number, number, number]) {
    this.setStyle(size, false, color);
    this.writeLines(text, 0, size * 0.5);
  }

  private addHeading(text: string) {
    this.y += 6;
    this.ensureSpace(42); // keep a heading with what follows it
    this.setStyle(15, true, GREEN);
    this.doc.text(text, LEFT, this.y);
    this.doc.setDrawColor(...GREEN);
    this.doc.line(LEFT, this.y + 2, LEFT + WIDTH, this.y + 2);
    this.y += 9;
  }

  private addSubheading(text: string, color?: [number, number, number]) {
    this.y += 2;
    this.ensureSpace(24); // keep a heading with its first answer
    this.setStyle(12, true, color);
    this.doc.text(text, LEFT, this.y);
    this.y += 6;
  }

  private addAnswer(
    question: string,
    answer: string,
    { color = GREEN, detail = [] }: { color?: [number, number, number]; detail?: (string | false | undefined)[] } = {}
  ) {
    const detailText = detail.filter(Boolean).join('  |  ');
    this.setStyle(11);
    const height = this.doc.splitTextToSize(question, WIDTH - 4).length * 5.2
      + this.doc.splitTextToSize(answer, WIDTH - 4).length * 5.2
      + (detailText ? 5 : 0);
    this.ensureSpace(Math.min(height, 60));
    this.writeLines(question, 4, 5.2);
    this.setStyle(11, true, color);
    this.writeLines(answer, 4, 5.2);
    if (detailText) {
      this.setStyle(8.5, false, GRAY);
      this.writeLines(detailText, 4, 4.5);
    }
    this.y += 2;
  }

  private async addHeader(title: string) {
    try {
      const logo = await loadImage(LOGO_URL);
      const height = 24;
      const width = height * (logo.width / logo.height);
      this.doc.addImage(logo, 'PNG', LEFT + WIDTH - width, 10, width, height);
    } catch (error) {
      console.warn('Report logo was not loaded', error);
    }
    this.setStyle(20, true, GREEN);
    this.y = 22;
    (this.doc.splitTextToSize(title, WIDTH - 34) as string[]).forEach(line => {
      this.doc.text(line, LEFT, this.y);
      this.y += 8;
    });
    this.y = 42;
  }

  private addFooters(disclaimer: string, pageLabel: (page: number, total: number) => string) {
    const total = this.doc.getNumberOfPages();
    for (let page = 1; page <= total; page++) {
      this.doc.setPage(page);
      this.setStyle(8.5, false, [90, 90, 90]);
      this.doc.text(disclaimer, LEFT, 288);
      this.doc.text(pageLabel(page, total), LEFT + WIDTH, 293, { align: 'right' });
    }
  }
}
