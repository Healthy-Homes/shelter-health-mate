import React, { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { toLanguageCode } from '@/i18n';
import { LocalHazards, LocalHazardsError } from '@/types/localHazards';
import { describeHazards, hazardPlace } from '@/utils/hazardText';

interface Props {
  hazards: LocalHazards | null;
  onChange: (hazards: LocalHazards | null) => void;
}

type Problem = LocalHazardsError | 'offline' | 'zipFormat';

/** The ZIP code or address stays in this component. Only the results are kept with the visit. */
const LocalHazardsCard: React.FC<Props> = ({ hazards, onChange }) => {
  const { t, i18n } = useTranslation();
  const language = toLanguageCode(i18n.language);
  const [method, setMethod] = useState<'zip' | 'address'>('zip');
  const [value, setValue] = useState('');
  const [problem, setProblem] = useState<Problem | null>(null);
  const [loading, setLoading] = useState(false);

  const lookUp = async (event: React.FormEvent) => {
    event.preventDefault();
    if (method === 'zip' && !/^\d{5}$/.test(value.trim())) return setProblem('zipFormat');
    if (method === 'address' && value.trim().length < 5) return setProblem('invalid');
    setProblem(null);
    setLoading(true);
    try {
      const response = await fetch('/api/local-hazards', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ [method]: value.trim() }),
      });
      const body = await response.json().catch(() => ({ error: 'unavailable' }));
      if (response.ok && body.county) {
        onChange(body);
        setValue('');
      } else {
        setProblem(['invalid', 'not_found'].includes(body.error) ? body.error : 'unavailable');
      }
    } catch {
      setProblem('offline');
    } finally {
      setLoading(false);
    }
  };

  return (
    <section className="p-6 border-b border-gray-200">
      <h2 className="text-xl font-bold text-gray-900 mb-2">{t('hazards.title')}</h2>
      {hazards ? (
        <div>
          <p className="mb-4 text-sm text-gray-600">{hazardPlace(hazards, language)}</p>
          <ul className="space-y-2">
            {describeHazards(hazards, language).map(line => (
              <li key={line.id} className="rounded-r-lg border-l-4 border-blue-600 bg-blue-50 p-3 text-blue-900">
                <div><span className="font-semibold">{line.title}:</span> {line.finding}</div>
                {line.advice && <div className="mt-1 text-gray-900">{line.advice}</div>}
              </li>
            ))}
          </ul>
          <p className="mt-3 text-sm text-gray-600">{t('hazards.sources')}</p>
          <button type="button" onClick={() => onChange(null)} className="mt-3 px-4 py-2 rounded-lg border border-blue-600 text-blue-700 hover:bg-blue-50">
            {t('hazards.change')}
          </button>
        </div>
      ) : (
        <form onSubmit={lookUp} noValidate>
          <p className="mb-4 text-gray-700">{t('hazards.intro')}</p>
          <fieldset className="mb-3 flex flex-wrap gap-x-6 gap-y-2">
            <legend className="sr-only">{t('hazards.title')}</legend>
            {(['zip', 'address'] as const).map(option => (
              <label key={option} className="flex items-center gap-2 cursor-pointer">
                <input
                  type="radio"
                  name="hazard-method"
                  value={option}
                  checked={method === option}
                  onChange={() => { setMethod(option); setValue(''); setProblem(null); }}
                />
                {t(`hazards.use.${option}`)}
              </label>
            ))}
          </fieldset>
          <label htmlFor="hazard-place" className="block text-sm font-medium text-gray-700 mb-1">{t(`hazards.label.${method}`)}</label>
          <div className="flex flex-wrap gap-3">
            <input
              id="hazard-place"
              value={value}
              onChange={event => setValue(event.target.value)}
              inputMode={method === 'zip' ? 'numeric' : 'text'}
              maxLength={method === 'zip' ? 5 : 200}
              autoComplete="off"
              aria-describedby="hazard-privacy"
              className={`${method === 'zip' ? 'w-32' : 'w-full sm:flex-1'} p-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500`}
            />
            <button type="submit" disabled={loading} className="px-5 py-2 rounded-lg bg-blue-600 text-white hover:bg-blue-700 disabled:opacity-60">
              {t(loading ? 'hazards.loading' : 'hazards.lookUp')}
            </button>
          </div>
          <p id="hazard-privacy" className="mt-2 text-sm text-gray-600">{t(`hazards.privacy.${method}`)}</p>
          {problem && <p role="alert" className="mt-2 font-medium text-red-700">{t(`hazards.problems.${problem}`)}</p>}
        </form>
      )}
    </section>
  );
};

export default LocalHazardsCard;
