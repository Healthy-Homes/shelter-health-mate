import React from 'react';
import { useTranslation } from 'react-i18next';
import { Globe } from 'lucide-react';
import { LANGUAGES, toLanguageCode } from '@/i18n';

const LanguageSwitcher: React.FC = () => {
  const { i18n, t } = useTranslation();

  return (
    <label className="inline-flex shrink-0 items-center gap-2 rounded-md border border-blue-200 bg-white px-3 py-2 text-sm font-medium text-blue-700">
      <Globe size={16} aria-hidden="true" />
      <span className="sr-only">{t('ui.language')}</span>
      <select
        value={toLanguageCode(i18n.language)}
        onChange={event => i18n.changeLanguage(event.target.value)}
        className="bg-transparent"
      >
        {Object.entries(LANGUAGES).map(([code, { label }]) => (
          <option key={code} value={code}>{label}</option>
        ))}
      </select>
    </label>
  );
};

export default LanguageSwitcher;
