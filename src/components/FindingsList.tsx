import React from 'react';
import { useTranslation } from 'react-i18next';
import { toLanguageCode } from '@/i18n';
import { ChecklistItem, ResponseMap } from '@/types/checklist';
import { IssueCategory, IssueIdentificationService } from '@/services/assessment/IssueIdentificationService';
import { getActionText, getAnswerText, getQuestionText } from '@/utils/assessmentText';

const GROUP_STYLES: Record<IssueCategory, string> = {
  critical: 'border-red-600 bg-red-50 text-red-900',
  high: 'border-orange-600 bg-orange-50 text-orange-900',
  moderate: 'border-yellow-600 bg-yellow-50 text-yellow-900',
  low: 'border-gray-400 bg-gray-50 text-gray-800',
};

interface Props {
  questions: ChecklistItem[];
  responses: ResponseMap;
  unansweredCount: number;
}

const FindingsList: React.FC<Props> = ({ questions, responses, unansweredCount }) => {
  const { t, i18n } = useTranslation();
  const language = toLanguageCode(i18n.language);
  const issues = IssueIdentificationService.identifyIssues(questions, responses);

  return (
    <section className="p-6 border-b border-gray-200">
      <h2 className="text-xl font-bold text-gray-900 mb-4">{t('results.findings.title')}</h2>
      {issues.length === 0 && <p className="text-gray-700">{t('results.findings.none')}</p>}
      <div className="space-y-6">
        {(['critical', 'high', 'moderate', 'low'] as const).map(level => {
          const group = issues.filter(issue => issue.category === level);
          if (!group.length) return null;
          return (
            <div key={level}>
              <h3 className="mb-2 font-semibold text-gray-900">
                {t(`results.findings.groups.${level}`)} ({group.length})
              </h3>
              <ul className="space-y-2">
                {group.map(issue => {
                  const question = questions.find(q => q.item_id === issue.item_id)!;
                  return (
                    <li key={issue.item_id} className={`rounded-r-lg border-l-4 p-3 ${GROUP_STYLES[level]}`}>
                      <div>{getQuestionText(question, language)}</div>
                      <div className="font-semibold">{getAnswerText(question, responses, language)}</div>
                      {getActionText(question, language) && (
                        <div className="mt-2 text-gray-900">
                          <span className="font-semibold">{t('results.findings.whatToDo')}:</span>{' '}
                          {getActionText(question, language)}
                        </div>
                      )}
                    </li>
                  );
                })}
              </ul>
            </div>
          );
        })}
      </div>
      {unansweredCount > 0 && (
        <p className="mt-4 text-sm text-gray-600">{t('results.findings.unanswered', { count: unansweredCount })}</p>
      )}
    </section>
  );
};

export default FindingsList;
