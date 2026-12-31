import React, { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { toLanguageCode } from '../../i18n';
import { AssessmentRecord, ResponseMap } from '../../types/checklist';
import { AssessmentSection } from '../../data/assessmentSections';
import { downloadFile } from '../../utils/downloadFile';

interface ExportModalProps {
  onClose: () => void;
  record: AssessmentRecord;
  responses: ResponseMap;
  sections: AssessmentSection[];
  notes: Record<string, string>;
}

type ExportFormat = 'pdf' | 'fhir' | 'csv';
const FORMATS: ExportFormat[] = ['pdf', 'fhir', 'csv'];

/** "Do you feel safe in your home?" */
const SAFETY_ITEM = 'SDOH_7';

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

export const ExportModal: React.FC<ExportModalProps> = ({ onClose, record, responses, sections, notes }) => {
  const { t, i18n } = useTranslation();
  const language = toLanguageCode(i18n.language);
  const [format, setFormat] = useState<ExportFormat>('pdf');
  // The household report carries the name. Files that travel further leave it out unless chosen.
  const [includeName, setIncludeName] = useState<Record<ExportFormat, boolean>>({ pdf: true, fhir: false, csv: false });
  const [includeAllAnswers, setIncludeAllAnswers] = useState(false);
  const [includeSafetyAnswer, setIncludeSafetyAnswer] = useState(false);
  const [codedOnly, setCodedOnly] = useState(false);
  const [status, setStatus] = useState<'idle' | 'working' | 'done' | 'failed'>('idle');

  const chooseFormat = (next: ExportFormat) => {
    setFormat(next);
    setStatus('idle');
  };

  // Each exporter loads only when used, which keeps the first page light.
  const createExport = async () => {
    const questions = sections.flatMap(section => section.questions);
    const filename = `home-health-assessment-${record.startedAt.slice(0, 10)}-${record.assessmentId.slice(0, 8)}`;

    if (format === 'pdf') {
      const { DirectPDFService } = await import('../../services/export/DirectPDFService');
      const pdf = await new DirectPDFService().generateReport(record, responses, sections, notes, {
        language,
        includeName: includeName.pdf,
        includeAllAnswers,
        omitItems: includeSafetyAnswer ? [] : [SAFETY_ITEM],
      });
      downloadFile(pdf, 'application/pdf', `${filename}.pdf`);
    } else if (format === 'fhir') {
      const { FHIRMappingService } = await import('../../services/export/FHIRMappingService');
      const bundle = FHIRMappingService.createFHIRBundle(record, responses, questions, {
        codedOnly, includeName: includeName.fhir, language,
      });
      downloadFile(JSON.stringify(bundle, null, 2), 'application/fhir+json', `${filename}.fhir.json`);
    } else {
      const { CSVExportService } = await import('../../services/export/CSVExportService');
      const csv = CSVExportService.generateCSV(record, responses, questions, { includeName: includeName.csv });
      downloadFile(csv, 'text/csv;charset=utf-8', `${filename}.csv`);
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
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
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
                    autoFocus={option === 'pdf'}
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
          {format === 'pdf' && (
            <Option checked={includeAllAnswers} onChange={setIncludeAllAnswers} label={t('export.includeAllAnswers')} />
          )}
          {format === 'pdf' && responses[SAFETY_ITEM] && (
            <Option
              checked={includeSafetyAnswer}
              onChange={setIncludeSafetyAnswer}
              label={t('export.includeSafetyAnswer')}
              note={t('export.safetyAnswerNote')}
            />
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
