import React, { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { AssessmentSession } from '../hooks/useAssessmentSession';
import { decryptVisit, encryptVisit } from '../utils/visitFile';
import { downloadFile } from '../utils/downloadFile';

interface Props {
  mode: 'save' | 'open';
  session: AssessmentSession;
  onOpened: (session: AssessmentSession) => void;
  onClose: () => void;
}

const VisitFileDialog: React.FC<Props> = ({ mode, session, onOpened, onClose }) => {
  const { t } = useTranslation();
  const [password, setPassword] = useState('');
  const [confirmation, setConfirmation] = useState('');
  const [file, setFile] = useState<File>();
  const [error, setError] = useState('');
  const [state, setState] = useState<'idle' | 'working' | 'saved'>('idle');
  const isSave = mode === 'save';

  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    const problem = !isSave ? '' : password.length < 8 ? 'visit.tooShort' : password !== confirmation ? 'visit.mismatch' : '';
    setError(problem);
    if (problem) return;

    setState('working');
    try {
      if (isSave) {
        const content = await encryptVisit(session, password);
        // No name in the file name: it can be seen without the password.
        downloadFile(content, 'application/json',
          `home-health-visit-${session.startedAt.slice(0, 10)}-${session.assessmentId.slice(0, 8)}.json`);
        setState('saved');
      } else {
        onOpened(await decryptVisit(await file!.text(), password));
      }
    } catch {
      setState('idle');
      setError(isSave ? 'visit.saveFailed' : 'visit.failed');
    }
  };

  return (
    <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50 p-4">
      <form
        role="dialog"
        aria-modal="true"
        aria-labelledby="visit-title"
        onSubmit={submit}
        onKeyDown={event => event.key === 'Escape' && onClose()}
        className="bg-white rounded-lg p-6 w-full max-w-md max-h-[90vh] overflow-y-auto space-y-4"
      >
        <h2 id="visit-title" className="text-xl font-bold text-gray-900">{t(isSave ? 'visit.saveTitle' : 'visit.openTitle')}</h2>
        {isSave && <p className="text-gray-700">{t('visit.saveText')}</p>}
        {!isSave && (
          <label className="block">
            {t('visit.file')}
            <input type="file" accept=".json,application/json" required className="mt-1 block w-full"
              onChange={event => setFile(event.target.files?.[0])} />
          </label>
        )}
        <label className="block">
          {t('visit.password')}
          <input type="password" autoComplete={isSave ? 'new-password' : 'off'} required value={password}
            onChange={event => setPassword(event.target.value)} className="mt-1 w-full p-2 border border-gray-300 rounded-lg" />
        </label>
        {isSave && (
          <>
            <label className="block">
              {t('visit.confirm')}
              <input type="password" autoComplete="new-password" required value={confirmation}
                onChange={event => setConfirmation(event.target.value)} className="mt-1 w-full p-2 border border-gray-300 rounded-lg" />
            </label>
            <p className="text-sm font-medium text-red-800">{t('visit.warning')}</p>
          </>
        )}
        {error && <p role="alert" className="text-red-700">{t(error)}</p>}
        <div role="status">{state === 'saved' && <p className="text-green-800">{t('visit.saved')}</p>}</div>
        <div className="flex justify-end gap-3">
          <button type="button" onClick={onClose} className="px-5 py-2 bg-gray-200 text-gray-800 rounded-lg hover:bg-gray-300">
            {t(state === 'saved' ? 'export.close' : 'visit.cancel')}
          </button>
          <button type="submit" disabled={state === 'working'}
            className="px-5 py-2 bg-blue-600 text-white rounded-lg hover:bg-blue-700 disabled:opacity-50">
            {t(isSave ? 'visit.saveButton' : 'visit.openButton')}
          </button>
        </div>
      </form>
    </div>
  );
};

export default VisitFileDialog;
