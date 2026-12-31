// Builds the printable report in the language shown on screen.

import jsPDF from 'jspdf';
import { AssessmentRecord, ChecklistItem, ResponseMap } from '../../types/checklist';
import { AssessmentSection } from '../../data/assessmentSections';
import { IssueIdentificationService, IssueCategory, isQuestionVisible } from '../assessment/IssueIdentificationService';
import { getAnswerText, getQuestionText, translate } from '../../utils/assessmentText';
import { LANGUAGES, LanguageCode } from '../../i18n';

const LOGO_URL = '/shelter-health-logo.png';
const CJK_FONT_URL = '/fonts/NotoSansTC-Regular-subset.ttf';
const CJK_FONT = 'NotoSansTC';

const LEFT = 20;
const WIDTH = 170;
const BOTTOM = 278;
const GREEN: [number, number, number] = [42, 104, 55];
const GROUP_COLORS: Record<IssueCategory, [number, number, number]> = {
  critical: [185, 28, 28], high: [194, 65, 12], moderate: [146, 100, 0], low: [55, 65, 81],
};

export interface PDFReportOptions {
  language: LanguageCode;
  includeName: boolean;
  includeAllAnswers: boolean;
  /** Items kept out of the report. The report never says so: that alone could put someone at risk. */
  omitItems?: string[];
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

  async generateReport(
    record: AssessmentRecord,
    responses: ResponseMap,
    sections: AssessmentSection[],
    notes: Record<string, string>,
    options: PDFReportOptions
  ): Promise<Blob> {
    const { language, omitItems = [] } = options;
    const t = (key: string, values?: Record<string, unknown>) => translate(language, key, values);
    const allQuestions = sections.flatMap(section => section.questions);
    const questions = allQuestions.filter(q => !omitItems.includes(q.item_id));
    const visible = questions.filter(q => isQuestionVisible(q, responses));
    const answeredCount = visible.filter(q => responses[q.item_id]).length;
    const issues = IssueIdentificationService.identifyIssues(questions, responses);

    const typedText = [record.residentName, ...Object.values(notes), ...Object.values(responses)].join('');
    if (language === 'zh' || needsUnicodeFont(typedText)) {
      this.doc.addFileToVFS('cjk.ttf', await loadCjkFont());
      this.doc.addFont('cjk.ttf', CJK_FONT, 'normal');
      this.font = CJK_FONT;
    }

    await this.addHeader(t('report.title'));
    this.addText(`${t('report.date')}: ${new Date(record.startedAt).toLocaleDateString(LANGUAGES[language].locale, { dateStyle: 'long' })}`);
    this.addText(`${t('report.reportId')}: ${record.assessmentId}`);
    if (options.includeName) this.addText(`${t('report.nameId')}: ${record.residentName || t('report.notProvided')}`);
    this.addText(`${t('report.residents')}: ${record.numberOfResidents}`);
    this.addText(`${t('report.tenure')}: ${record.tenureMonths || t('report.notProvided')}`);
    this.addText(t('report.answered', { answered: answeredCount, total: visible.length }));

    this.addHeading(t('results.findings.title'));
    if (!issues.length) this.addText(t('results.findings.none'));
    (['critical', 'high', 'moderate', 'low'] as const).forEach(level => {
      const group = issues.filter(issue => issue.category === level);
      if (!group.length) return;
      this.addSubheading(t(`results.findings.groups.${level}`), GROUP_COLORS[level]);
      group.forEach(issue => {
        const question = questions.find(q => q.item_id === issue.item_id)!;
        this.addAnswer(getQuestionText(question, language), getAnswerText(question, responses, language));
      });
    });
    if (visible.length > answeredCount) {
      this.y += 2;
      this.addText(t('results.findings.unanswered', { count: visible.length - answeredCount }), 10, [90, 90, 90]);
    }

    const written = sections.filter(section => notes[section.id]?.trim());
    if (written.length) {
      this.addHeading(t('report.notes'));
      written.forEach(section => {
        this.addSubheading(t(section.nameKey));
        this.addText(notes[section.id].trim());
      });
    }

    this.addHeading(t('report.sections'));
    sections.forEach(section => {
      const applicable = section.questions.filter(q => !omitItems.includes(q.item_id) && isQuestionVisible(q, responses));
      const done = applicable.filter(q => responses[q.item_id]).length;
      this.addText(`${t(section.nameKey)}: ${t('sections.completed', { answered: done, total: applicable.length })}`, 10);
    });

    if (options.includeAllAnswers) {
      this.addHeading(t('report.allAnswers'));
      sections.forEach(section => {
        const applicable = section.questions.filter(q => !omitItems.includes(q.item_id) && isQuestionVisible(q, responses));
        if (!applicable.length) return;
        this.addSubheading(t(section.nameKey));
        applicable.forEach(q => this.addAnswer(
          getQuestionText(q, language), getAnswerText(q, responses, language) || t('report.notAnswered'),
          responses[q.item_id] ? GREEN : [90, 90, 90]));
      });
    }

    this.addFooters(t('report.disclaimer'), (page, total) => t('report.page', { page, total }));
    return this.doc.output('blob');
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
    this.ensureSpace(22);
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

  private addAnswer(question: string, answer: string, color = GREEN) {
    this.setStyle(11);
    const height = this.doc.splitTextToSize(question, WIDTH - 4).length * 5.2
      + this.doc.splitTextToSize(answer, WIDTH - 4).length * 5.2;
    this.ensureSpace(Math.min(height, 60));
    this.writeLines(question, 4, 5.2);
    this.setStyle(11, true, color);
    this.writeLines(answer, 4, 5.2);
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
    this.y = 24;
    this.doc.text(title, LEFT, this.y);
    this.y = 40;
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
