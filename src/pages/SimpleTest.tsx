// The assessment app: choose checklists, answer questions, see results.

import React, { useEffect, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import LanguageSwitcher from '../components/LanguageSwitcher';
import QuestionField from '../components/QuestionField';
import VisitFileDialog from '../components/VisitFileDialog';
import FindingsList from '../components/FindingsList';
import LocalHazardsCard from '../components/LocalHazardsCard';
import { ExportModal } from '../components/reports/ExportModal';
import { useAssessmentSession } from '../hooks/useAssessmentSession';
import { AssessmentSection, CHECKLISTS, HomeChecklistType, buildSections } from '../data/assessmentSections';
import { toLanguageCode } from '../i18n';
import { isQuestionVisible } from '../services/assessment/IssueIdentificationService';

const NOTE_LIMIT = 200;

export default function SimpleTest() {
  const { t, i18n } = useTranslation();
  const { session, update, setResponse, reset, restore } = useAssessmentSession();
  const [showExportModal, setShowExportModal] = useState(false);
  const [visitDialog, setVisitDialog] = useState<'save' | 'open' | null>(null);
  const [startError, setStartError] = useState('');

  const {
    phase, homeChecklistType, includeSDOH, includeElderSafety, sectionIndex, responses, notes,
    consentGiven, residentName, numberOfResidents, tenureMonths,
  } = session;

  const checklistIds = useMemo(
    () => [homeChecklistType, includeElderSafety && 'elder', includeSDOH && 'sdoh'].filter(Boolean) as string[],
    [homeChecklistType, includeElderSafety, includeSDOH]
  );
  // The data covers the US only.
  const localHazards = homeChecklistType === 'taiwan' ? null : session.localHazards;
  const sections = useMemo(() => buildSections(checklistIds), [checklistIds]);
  const questions = useMemo(() => sections.flatMap(section => section.questions), [sections]);
  const currentSection = sections[sectionIndex];

  // Follow-up questions that do not apply are left out of every count.
  const progressOf = (items: typeof questions) => {
    const visible = items.filter(question => isQuestionVisible(question, responses));
    const answered = visible.filter(question => responses[question.item_id]).length;
    return { answered, total: visible.length, percentage: visible.length ? Math.round((answered / visible.length) * 100) : 0 };
  };
  const overall = progressOf(questions);

  useEffect(() => {
    window.scrollTo(0, 0);
  }, [phase, sectionIndex]);

  // Load the exporters while online, so a report can still be made if the connection drops mid-visit.
  const language = toLanguageCode(i18n.language);
  useEffect(() => {
    if (phase === 'selection') return;
    Promise.all([
      import('../services/export/DirectPDFService').then(pdf => (language === 'zh' ? pdf.loadCjkFont() : undefined)),
      import('../services/export/FHIRMappingService'),
      import('../services/export/CSVExportService'),
    ]).catch(() => { /* offline already: the export itself will report the problem */ });
  }, [phase, language]);

  // Clear a "please complete this" message as soon as something changes.
  useEffect(() => setStartError(''), [consentGiven, residentName, checklistIds]);

  const startAssessment = () => {
    const error = !consentGiven ? 'consent.required'
      : !residentName.trim() ? 'resident.nameRequired'
        : !checklistIds.length ? 'assessment.selectAtLeastOne'
          : '';
    setStartError(error);
    if (error) return;
    update({
      phase: 'assessment',
      sectionIndex: 0,
      assessmentId: session.assessmentId || crypto.randomUUID(),
      startedAt: session.startedAt || new Date().toISOString(),
    });
  };

  const goToNextSection = () => {
    if (sectionIndex < sections.length - 1) update({ sectionIndex: sectionIndex + 1 });
    else update({ phase: 'results' });
  };

  // Clears consent and name too, so they never carry over to the next household.
  const startNewAssessment = () => {
    if (!window.confirm(t('assessment.startNewConfirm'))) return;
    setShowExportModal(false);
    reset();
  };

  const renderSelectionPhase = () => (
    <div className="max-w-4xl mx-auto p-6">
      <div className="flex flex-col-reverse gap-4 mb-8 sm:flex-row sm:justify-between sm:items-center">
        <div className="text-center flex-1">
          <h1 className="text-3xl font-bold text-gray-900 mb-4">{t('assessment.title')}</h1>
          <p className="text-lg text-gray-600">{t('assessment.subtitle')}</p>
        </div>
        <LanguageSwitcher />
      </div>

      <div className="mb-6 text-right">
        <button onClick={() => setVisitDialog('open')} className="px-4 py-2 rounded-lg border border-blue-600 text-blue-700 hover:bg-blue-50">
          {t('visit.open')}
        </button>
      </div>

{/* Consent Section */}
<div className="bg-green-50 p-6 rounded-lg shadow-md border border-green-200 mb-6">
  <h2 className="text-xl font-semibold text-gray-900 mb-4">
    {t('consent.title', 'Consent for Home Health Assessment')}
  </h2>
  <p className="text-gray-700 mb-4">
    {t('consent.text', 'This assessment will help identify potential health and safety concerns in your living environment. Your responses will be kept confidential and used solely for improving your home health conditions.')}
  </p>
  <label className="flex items-start cursor-pointer">
    <input
      type="checkbox"
      checked={consentGiven}
      onChange={(e) => update({ consentGiven: e.target.checked })}
      className="mt-1 mr-3 text-green-600"
    />
    <span className="text-gray-800">
      {t('consent.agree', 'I consent to participate in this home health assessment')}
    </span>
  </label>
</div>

{/* Resident Information Section */}
<div className="bg-blue-50 p-6 rounded-lg shadow-md border border-blue-200 mb-6">
  <h2 className="text-xl font-semibold text-gray-900 mb-4">
    {t('resident.title', 'Resident Information')}
  </h2>
  <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
    <div>
      <label htmlFor="resident-name" className="block text-sm font-medium text-gray-700 mb-1">
        {t('resident.nameLabel', 'Name/ID')}*
      </label>
      <input
        id="resident-name"
        type="text"
        placeholder={t('resident.namePlaceholder', 'Enter name or ID')}
        value={residentName}
        onChange={(e) => update({ residentName: e.target.value })}
        className="w-full p-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500"
      />
    </div>
    <div>
      <label htmlFor="resident-count" className="block text-sm font-medium text-gray-700 mb-1">
        {t('resident.countLabel', 'Number of Residents')}
      </label>
      <input
        id="resident-count"
        type="number"
        min="1"
        value={numberOfResidents}
        onChange={(e) => update({ numberOfResidents: parseInt(e.target.value) || 1 })}
        className="w-full p-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500"
      />
    </div>
    <div>
      <label htmlFor="resident-tenure" className="block text-sm font-medium text-gray-700 mb-1">
        {t('resident.tenureLabel', 'Months in Residence')}
      </label>
      <input
        id="resident-tenure"
        type="text"
        placeholder={t('resident.tenurePlaceholder', 'e.g., 12')}
        value={tenureMonths}
        onChange={(e) => update({ tenureMonths: e.target.value })}
        className="w-full p-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500"
      />
    </div>
  </div>
</div>
      
      <div className="space-y-6">
        <div className="bg-white p-6 rounded-lg shadow-md border">
          <h2 className="text-xl font-semibold text-gray-900 mb-4">{t('assessment.homeInspection')}</h2>
          <p className="text-gray-600 mb-4">{t('assessment.chooseRegion')}</p>
          
          <div className="space-y-3">
            <label className="flex items-center p-4 border rounded-lg cursor-pointer hover:bg-gray-50">
              <input
                type="radio"
                name="homeChecklist"
                value="taiwan"
                checked={homeChecklistType === 'taiwan'}
                onChange={(e) => update({ homeChecklistType: e.target.value as HomeChecklistType })}
                className="mr-3"
              />
              <div>
                <div className="font-medium text-gray-900">{t('checklists.taiwan.title')}</div>
                <div className="text-sm text-gray-600">{t('checklists.taiwan.description', { count: CHECKLISTS.taiwan.length })}</div>
              </div>
            </label>

            <label className="flex items-center p-4 border rounded-lg cursor-pointer hover:bg-gray-50">
              <input
                type="radio"
                name="homeChecklist"
                value="us"
                checked={homeChecklistType === 'us'}
                onChange={(e) => update({ homeChecklistType: e.target.value as HomeChecklistType })}
                className="mr-3"
              />
              <div>
                <div className="font-medium text-gray-900">{t('checklists.us.title')}</div>
                <div className="text-sm text-gray-600">{t('checklists.us.description', { count: CHECKLISTS.us.length })}</div>
              </div>
            </label>

            <label className="flex items-center p-4 border rounded-lg cursor-pointer hover:bg-gray-50">
              <input
                type="radio"
                name="homeChecklist"
                value=""
                checked={homeChecklistType === null}
                onChange={() => update({ homeChecklistType: null })}
                className="mr-3"
              />
              <div>
                <div className="font-medium text-gray-900">{t('assessment.skipHomeInspection')}</div>
                <div className="text-sm text-gray-600">{t('assessment.onlyCompleteAdditional')}</div>
              </div>
            </label>
          </div>
        </div>

        <div className="bg-orange-50 p-6 rounded-lg shadow-md border border-orange-200">
          <label className="flex items-start cursor-pointer">
            <input
              type="checkbox"
              checked={includeElderSafety}
              onChange={(e) => update({ includeElderSafety: e.target.checked })}
              className="mt-1 mr-3 text-orange-600"
            />
            <div>
              <div className="font-medium text-gray-900">{t('checklists.elderSafety.title')}</div>
              <div className="text-sm text-gray-600">
                {t('checklists.elderSafety.description', { count: CHECKLISTS.elder.length })}
              </div>
            </div>
          </label>
        </div>

        <div className="bg-purple-50 p-6 rounded-lg shadow-md border border-purple-200">
          <label className="flex items-start cursor-pointer">
            <input
              type="checkbox"
              checked={includeSDOH}
              onChange={(e) => update({ includeSDOH: e.target.checked })}
              className="mt-1 mr-3 text-purple-600"
            />
            <div>
              <div className="font-medium text-gray-900">{t('checklists.sdoh.title')}</div>
              <div className="text-sm text-gray-600">
                {t('checklists.sdoh.description', { count: CHECKLISTS.sdoh.length })}
              </div>
            </div>
          </label>
        </div>

        {(homeChecklistType || includeElderSafety || includeSDOH) && (
          <div className="bg-blue-50 p-6 rounded-lg border border-blue-200">
            <h3 className="font-semibold text-gray-900 mb-2">{t('assessment.assessmentSummary')}</h3>
            <div className="text-sm text-gray-600 space-y-1">
              <div>{t('assessment.totalQuestions')}: <span className="font-medium">{questions.length}</span></div>
              <div>{t('assessment.totalSections')}: <span className="font-medium">{sections.length}</span></div>
              <div>{t('assessment.estimatedTime')}: <span className="font-medium">{Math.ceil(questions.length / 2)} {t('assessment.minutes')}</span></div>
            </div>
          </div>
        )}

        <div className="flex flex-col items-end gap-3 pt-6">
          {startError && <p role="alert" className="text-red-700 font-medium">{t(startError)}</p>}
          <button
            onClick={startAssessment}
            className="px-8 py-3 rounded-lg font-medium bg-blue-600 text-white hover:bg-blue-700"
          >
            {t('navigation.startAssessment')}
          </button>
        </div>
      </div>
    </div>
  );

  const renderSectionList = () => (
    <div className="space-y-2">
      {sections.map((section, index) => {
        const progress = progressOf(section.questions);
        const isActive = index === sectionIndex;
        const isComplete = progress.total > 0 && progress.answered === progress.total;
        return (
          <button
            key={section.id}
            onClick={() => update({ sectionIndex: index })}
            aria-current={isActive ? 'step' : undefined}
            className={`w-full text-left p-3 rounded-lg text-sm transition-colors ${
              isActive
                ? 'bg-blue-100 border-l-4 border-blue-500 text-blue-900'
                : isComplete
                ? 'bg-green-50 text-green-800 hover:bg-green-100'
                : 'bg-gray-50 text-gray-700 hover:bg-gray-100'
            }`}
          >
            <div className="flex justify-between items-center">
              <span className="font-medium">{t(section.nameKey)}</span>
              {isComplete && <span className="text-green-600" aria-hidden="true">✓</span>}
            </div>
            <div className="text-xs text-gray-600 mt-1">{t('sections.completed', progress)}</div>
          </button>
        );
      })}
    </div>
  );

  const renderAssessmentPhase = (section: AssessmentSection) => {
    const note = notes[section.id] ?? '';
    const stepLabel = t('sections.progress', { current: sectionIndex + 1, total: sections.length });
    return (
      <div className="max-w-6xl mx-auto p-4 sm:p-6">
        <div className="mb-6">
          <div className="flex flex-wrap justify-between items-center gap-3 mb-4">
            <h1 className="text-2xl font-bold text-gray-900">{t('assessment.title')}</h1>
            <div className="flex flex-wrap items-center gap-3">
              <button onClick={() => setVisitDialog('save')} className="px-4 py-2 rounded-lg border border-blue-600 text-blue-700 hover:bg-blue-50">
                {t('visit.save')}
              </button>
              <LanguageSwitcher />
            </div>
          </div>
          <div className="text-sm text-gray-600 mb-2">{t('results.questionsAnswered', overall)}</div>
          <div className="w-full bg-gray-200 rounded-full h-2">
            <div className="bg-blue-600 h-2 rounded-full transition-all duration-300" style={{ width: `${overall.percentage}%` }} />
          </div>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-4 gap-6">
          <nav className="lg:col-span-1" aria-label={stepLabel}>
            {/* On phones the list is folded so the questions come first. */}
            <details className="lg:hidden bg-white rounded-lg shadow-md p-4">
              <summary className="font-semibold text-gray-900 cursor-pointer">{stepLabel}</summary>
              <div className="mt-4">{renderSectionList()}</div>
            </details>
            <div className="hidden lg:block bg-white rounded-lg shadow-md p-4 sticky top-6 max-h-[calc(100vh-3rem)] overflow-y-auto">
              <h2 className="font-semibold text-gray-900 mb-4">{stepLabel}</h2>
              {renderSectionList()}
            </div>
          </nav>

          <div className="lg:col-span-3">
            <div className="bg-white rounded-lg shadow-md">
              <div className="p-6 border-b border-gray-200">
                <h2 className="text-xl font-bold text-gray-900 mb-2">{t(section.nameKey)}</h2>
                <div className="text-sm text-gray-600">{t('sections.completed', progressOf(section.questions))}</div>
              </div>

              <div className="p-6 space-y-6">
                {section.questions
                  .filter(question => isQuestionVisible(question, responses))
                  .map(question => (
                    <QuestionField key={question.item_id} question={question} responses={responses} onChange={setResponse} />
                  ))}

                <div className="bg-gray-50 p-4 rounded-lg">
                  <label htmlFor="section-note" className="block text-sm font-medium text-gray-700 mb-2">
                    {t('sections.sectionNotes')}
                  </label>
                  <textarea
                    id="section-note"
                    value={note}
                    onChange={event => update({ notes: { ...notes, [section.id]: event.target.value.slice(0, NOTE_LIMIT) } })}
                    maxLength={NOTE_LIMIT}
                    rows={3}
                    className="w-full p-3 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-transparent resize-none"
                    placeholder={t('sections.notesPlaceholder')}
                  />
                  <div className="text-xs text-gray-600 mt-1">
                    {t('sections.charactersRemaining', { remaining: NOTE_LIMIT - note.length })}
                  </div>
                </div>
              </div>

              <div className="p-6 border-t border-gray-200 flex flex-wrap justify-between gap-3">
                <button
                  onClick={() => (sectionIndex > 0 ? update({ sectionIndex: sectionIndex - 1 }) : update({ phase: 'selection' }))}
                  className="px-6 py-2 rounded-lg font-medium bg-gray-200 text-gray-800 hover:bg-gray-300"
                >
                  {sectionIndex > 0 ? t('navigation.previousSection') : `← ${t('common.back')}`}
                </button>
                <button
                  onClick={goToNextSection}
                  className="bg-blue-600 text-white px-6 py-2 rounded-lg font-medium hover:bg-blue-700"
                >
                  {sectionIndex === sections.length - 1 ? t('navigation.completeAssessment') : t('navigation.nextSection')}
                </button>
              </div>
            </div>
          </div>
        </div>
      </div>
    );
  };

  const renderResultsPhase = () => {
    const writtenNotes = sections.filter(section => notes[section.id]?.trim());
    return (
      <div className="max-w-4xl mx-auto p-4 sm:p-6">
        <div className="flex flex-col-reverse gap-4 mb-8 sm:flex-row sm:justify-between sm:items-center">
          <div className="text-center flex-1">
            <h1 className="text-3xl font-bold text-gray-900 mb-4">{t('results.title')}</h1>
            <p className="text-lg text-gray-600">{t('results.subtitle')}</p>
          </div>
          <LanguageSwitcher />
        </div>

        <div className="bg-white rounded-lg shadow-md">
          <div className="p-6 border-b border-gray-200 text-center">
            <div className="p-4 bg-blue-50 rounded-lg">
              <div className="text-3xl font-bold text-blue-700">{overall.percentage}%</div>
              <div className="text-blue-800">{t('results.completionRate')}</div>
              <div className="text-sm text-blue-700 mt-1">{t('results.questionsAnswered', overall)}</div>
            </div>
          </div>

          <FindingsList questions={questions} responses={responses} unansweredCount={overall.total - overall.answered} />

          {homeChecklistType !== 'taiwan' && (
            <LocalHazardsCard hazards={localHazards} onChange={hazards => update({ localHazards: hazards })} />
          )}

          {writtenNotes.length > 0 && (
            <div className="p-6 border-b border-gray-200">
              <h2 className="text-xl font-bold text-gray-900 mb-4">{t('results.sectionNotes')}</h2>
              <div className="space-y-3">
                {writtenNotes.map(section => (
                  <div key={section.id} className="p-4 bg-gray-50 rounded-lg">
                    <h3 className="font-semibold text-gray-900">{t(section.nameKey)}</h3>
                    <p className="text-gray-700 text-sm">{notes[section.id]}</p>
                  </div>
                ))}
              </div>
            </div>
          )}

          <div className="p-6 flex flex-wrap justify-between gap-3">
            <button
              onClick={() => update({ phase: 'assessment' })}
              className="bg-gray-200 text-gray-800 px-6 py-3 rounded-lg hover:bg-gray-300"
            >
              {t('navigation.backToAnswers')}
            </button>
            <button onClick={startNewAssessment} className="bg-gray-200 text-gray-800 px-6 py-3 rounded-lg hover:bg-gray-300">
              {t('results.takeNewAssessment')}
            </button>
            <button
              onClick={() => setShowExportModal(true)}
              className="bg-green-700 text-white px-6 py-3 rounded-lg hover:bg-green-800"
            >
              {t('export.title')}
            </button>
          </div>
        </div>
      </div>
    );
  };

  return (
    <div className="min-h-screen bg-gray-100">
      {phase === 'assessment' && currentSection ? renderAssessmentPhase(currentSection)
        : phase === 'results' ? renderResultsPhase()
          : renderSelectionPhase()}

      {visitDialog && (
        <VisitFileDialog
          mode={visitDialog}
          session={session}
          onClose={() => setVisitDialog(null)}
          onOpened={saved => {
            restore(saved);
            setVisitDialog(null);
          }}
        />
      )}

      {showExportModal && (
        <ExportModal
          onClose={() => setShowExportModal(false)}
          record={{
            assessmentId: session.assessmentId,
            assessmentType: checklistIds.join('+'),
            startedAt: session.startedAt,
            residentName: residentName.trim(),
            numberOfResidents,
            tenureMonths,
          }}
          responses={responses}
          sections={sections}
          notes={notes}
          localHazards={localHazards}
        />
      )}
    </div>
  );
}
