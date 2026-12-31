import React from 'react';
import { useTranslation } from 'react-i18next';
import { toLanguageCode } from '@/i18n';
import { ChecklistItem, ResponseMap } from '@/types/checklist';
import { getOptionLabel, getQuestionText } from '@/utils/assessmentText';

interface Props {
  question: ChecklistItem;
  responses: ResponseMap;
  onChange: (itemId: string, value: string) => void;
}

const optionValues = (question: ChecklistItem): string[] =>
  Array.isArray(question.response_options)
    ? question.response_options.map(option => option.value)
    : question.response_options.split(',').map(option => option.trim()).filter(Boolean);

const QuestionField: React.FC<Props> = ({ question, responses, onChange }) => {
  const { t, i18n } = useTranslation();
  const language = toLanguageCode(i18n.language);
  const response = responses[question.item_id] ?? '';
  const text = getQuestionText(question, language);
  const isMulti = question.response_type === 'multi_select';
  const selected = new Set(isMulti ? response.split('|').filter(Boolean) : [response]);

  const toggle = (value: string, checked: boolean) => {
    if (!isMulti) return onChange(question.item_id, value);
    const next = new Set(selected);
    if (checked) next.add(value);
    else next.delete(value);
    onChange(question.item_id, [...next].join('|'));
  };

  return (
    <fieldset className="border-b border-gray-100 pb-6 last:border-b-0">
      <legend className="text-lg font-medium text-gray-900 mb-3">{text}</legend>

      {question.response_type === 'numeric' ? (
        <input
          type="number"
          inputMode="decimal"
          aria-label={text}
          value={response}
          onChange={event => onChange(question.item_id, event.target.value)}
          min={question.min}
          max={question.max}
          step="any"
          className="w-44 p-3 border rounded-lg"
          placeholder={t('assessment.enterValue')}
        />
      ) : (
        <div className="space-y-2">
          {optionValues(question).map(value => (
            <label key={value} className="flex items-center p-3 border rounded-lg cursor-pointer hover:bg-gray-50">
              <input
                type={isMulti ? 'checkbox' : 'radio'}
                name={question.item_id}
                value={value}
                checked={selected.has(value)}
                onChange={event => toggle(value, event.target.checked)}
                className="mr-3"
              />
              <span className="text-gray-800">{getOptionLabel(question, value, language)}</span>
            </label>
          ))}
        </div>
      )}

      {question.other_specify && response === 'other' && (
        <input
          type="text"
          aria-label={t('assessment.pleaseSpecify')}
          placeholder={t('assessment.pleaseSpecify')}
          value={responses[`${question.item_id}__other`] ?? ''}
          onChange={event => onChange(`${question.item_id}__other`, event.target.value)}
          className="mt-3 w-full p-2 border rounded-lg"
        />
      )}
    </fieldset>
  );
};

export default QuestionField;
