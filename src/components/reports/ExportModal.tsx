import React, { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { LANGUAGES, LanguageCode, toLanguageCode } from '../../i18n';
import { AssessmentRecord, ResponseMap } from '../../types/checklist';
import { AssessmentSection } from '../../data/assessmentSections';
import { LocalHazards } from '../../types/localHazards';
import { downloadFile } from '../../utils/downloadFile';

interface ExportModalProps {
  onClose: () => void;
  record: AssessmentRecord;
  responses: ResponseMap;
  sections: AssessmentSection[];
  notes: Record<string, string>;
  localHazards: LocalHazards | null;
}

type ExportFormat = 'household' | 'provider' | 'fhir' | 'csv';
const FORMATS: ExportFormat[] = ['household', 'provider', 'fhir', 'csv'];

/** Both ask whether the resident feels safe at home. */
const SAFETY_ITEMS = ['SDOH_7', 'ELDER_40'];

const toBase64 = (blob: Blob) => new Promise<string>((resolve, reject) => {
  const reader = new FileReader();
  reader.onload = () => resolve((reader.result as string).split(',')[1]);
  reader.onerror = () => reject(reader.error);
  reader.readAsDataURL(blob);
});

const Option: React.FC<{ checked: boolean; onChange: (checked: boolean) => void; label: string; note?: string }> = ({
  checked, onChange, label, note,
}) => (
  <label className="flex items-start gap-2">
    <input type="checkbox" checked={checked} onChange={event => onChange(event.target.checked)} className="mt-1" />
    <span>
      {label}
      {note && <span className="block text-sm text-gray-600">{note}</span>}
    </span>
  </label>
);

export const ExportModal: React.FC<ExportModalProps> = ({ onClose, record, responses, sections, notes, localHazards }) => {
  const { t, i18n } = useTranslation();
  const [format, setFormat] = useState<ExportFormat>('household');
  const [languages, setLanguages] = useState<{ household: LanguageCode; provider: LanguageCode }>({
    household: toLanguageCode(i18n.language), provider: 'en',
  });
  // The PDFs carry the name. Files that travel further leave it out unless chosen.
  const [includeName, setIncludeName] = useState<Record<ExportFormat, boolean>>({
    household: true, provider: true, fhir: false, csv: false,
  });
  // Paper can be read by others in the home. A record system file is only for the provider.
  const [includeSafety, setIncludeSafety] = useState<Record<ExportFormat, boolean>>({
    household: false, provider: false, fhir: true, csv: true,
  });
  const [attachReport, setAttachReport] = useState(true);
  const [codedOnly, setCodedOnly] = useState(false);
  const [status, setStatus] = useState<'idle' | 'working' | 'done' | 'failed'>('idle');
  const hasSafetyAnswer = SAFETY_ITEMS.some(id => responses[id]);

  const chooseFormat = (next: ExportFormat) => {
    setFormat(next);
    setStatus('idle');
  };

  // Each exporter loads only when used, which keeps the first page light.
  const createExport = async () => {
    const questions = sections.flatMap(section => section.questions);
    const filename = `${record.startedAt.slice(0, 10)}-${record.assessmentId.slice(0, 8)}`;
    const input = { record, responses, sections, notes, localHazards };
    const omitItems = includeSafety[format] ? [] : SAFETY_ITEMS;

    if (format === 'household' || format === 'provider') {
      const { DirectPDFService } = await import('../../services/export/DirectPDFService');
      const options = { language: languages[format], includeName: includeName[format], omitItems };
      const pdf = format === 'household'
        ? await new DirectPDFService().generateHouseholdSummary(input, options)
        : await new DirectPDFService().generateProviderReport(input, options);
      downloadFile(pdf, 'application/pdf', `home-health-${format}-${filename}.pdf`);
    } else if (format === 'fhir') {
      const { FHIRMappingService } = await import('../../services/export/FHIRMappingService');
      let reportPdf: string | undefined;
      if (attachReport) {
        const { DirectPDFService } = await import('../../services/export/DirectPDFService');
        reportPdf = await toBase64(await new DirectPDFService().generateProviderReport(input, {
          language: 'en', includeName: includeName.fhir, omitItems,
        }));
      }
      const bundle = FHIRMappingService.createFHIRBundle(record, responses, questions, {
        codedOnly, includeName: includeName.fhir, omitItems, reportPdf,
      });
      downloadFile(JSON.stringify(bundle, null, 2), 'application/fhir+json', `home-health-${filename}.fhir.json`);
    } else {
      const { CSVExportService } = await import('../../services/export/CSVExportService');
      const csv = CSVExportService.generateCSV(record, responses, questions, { includeName: includeName.csv });
      downloadFile(csv, 'text/csv;charset=utf-8', `home-health-${filename}.csv`);
    }
  };

  const handleExport = async () => {
    setStatus('working');
    try {
      await createExport();
      setStatus('done');
    } catch (error) {
      console.error('Export failed', error);
      setStatus('failed');
    }
  };

  return (
    <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50 p-4">
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="export-title"
        onKeyDown={event => event.key === 'Escape' && onClose()}
        className="bg-white rounded-lg p-6 w-full max-w-3xl max-h-[90vh] overflow-y-auto"
      >
        <h2 id="export-title" className="text-2xl font-bold text-gray-900 mb-6">{t('export.title')}</h2>

        <fieldset className="mb-6">
          <legend className="text-lg font-semibold mb-3">{t('export.selectFormat')}</legend>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {FORMATS.map(option => (
              <label
                key={option}
                className={`border-2 rounded-lg p-4 cursor-pointer ${
                  format === option ? 'border-blue-600 bg-blue-50' : 'border-gray-200 hover:border-gray-400'
                }`}
              >
                <span className="flex items-center gap-2 font-semibold text-gray-900">
                  <input
                    type="radio"
                    name="export-format"
                    autoFocus={option === 'household'}
                    checked={format === option}
                    onChange={() => chooseFormat(option)}
                  />
                  {t(`export.formats.${option}`)}
                </span>
                <span className="block text-sm text-gray-600 mt-1">{t(`export.formats.${option}Desc`)}</span>
              </label>
            ))}
          </div>
        </fieldset>

        {format === 'fhir' && (
          <fieldset className="mb-6 space-y-2">
            <legend className="text-lg font-semibold mb-3">{t('export.fhirScope')}</legend>
            {[false, true].map(coded => (
              <label key={String(coded)} className="flex items-start gap-2">
                <input
                  type="radio" name="fhir-scope" className="mt-1"
                  checked={codedOnly === coded}
                  onChange={() => setCodedOnly(coded)}
                />
                <span>
                  {t(coded ? 'export.fhirCoded' : 'export.fhirAll')}
                  <span className="block text-sm text-gray-600">{t(coded ? 'export.fhirCodedDesc' : 'export.fhirAllDesc')}</span>
                </span>
              </label>
            ))}
          </fieldset>
        )}

        <fieldset className="mb-6 space-y-3">
          <legend className="text-lg font-semibold mb-3">{t('export.options')}</legend>
          <Option
            checked={includeName[format]}
            onChange={checked => setIncludeName(previous => ({ ...previous, [format]: checked }))}
            label={t('export.includeName')}
          />
          {format === 'fhir' && (
            <Option checked={attachReport} onChange={setAttachReport} label={t('export.attachReport')} />
          )}
          {format !== 'csv' && hasSafetyAnswer && (
            <Option
              checked={includeSafety[format]}
              onChange={checked => setIncludeSafety(previous => ({ ...previous, [format]: checked }))}
              label={t('export.includeSafetyAnswer')}
              note={format === 'fhir' ? undefined : t('export.safetyAnswerNote')}
            />
          )}
          {(format === 'household' || format === 'provider') && (
            <label className="flex flex-wrap items-center gap-2">
              {t('export.language')}
              <select
                value={languages[format]}
                onChange={event => setLanguages(previous => ({ ...previous, [format]: event.target.value as LanguageCode }))}
                className="rounded-md border border-gray-300 bg-white p-2"
              >
                {Object.entries(LANGUAGES).map(([code, { label }]) => <option key={code} value={code}>{label}</option>)}
              </select>
            </label>
          )}
        </fieldset>

        <div role="status">
          {status === 'done' && <p className="mb-4 p-3 bg-green-50 text-green-800 rounded-lg">{t('export.success')}</p>}
          {status === 'failed' && <p className="mb-4 p-3 bg-red-50 text-red-800 rounded-lg">{t('export.error')}</p>}
        </div>

        <div className="flex justify-end gap-3">
          <button onClick={onClose} className="px-6 py-2 bg-gray-200 text-gray-800 rounded-lg hover:bg-gray-300">
            {t('export.close')}
          </button>
          <button
            onClick={handleExport}
            disabled={status === 'working'}
            className="px-6 py-2 bg-blue-600 text-white rounded-lg hover:bg-blue-700 disabled:opacity-50"
          >
            {status === 'working' ? t('export.generating') : t('export.generate')}
          </button>
        </div>
      </div>
    </div>
  );
};

export default ExportModal;
