// Keeps an in-progress visit through a page reload.
//
// Uses sessionStorage, so answers stay on this device and disappear when the tab closes.
// Nothing is sent to a server, apart from the ZIP code or address of an optional local hazards lookup.

import { useCallback, useEffect, useState } from 'react';
import { ResponseMap } from '../types/checklist';
import { HomeChecklistType } from '../data/assessmentSections';
import { LocalHazards } from '../types/localHazards';

const STORAGE_KEY = 'shelter-health-visit';

export interface AssessmentSession {
  phase: 'selection' | 'assessment' | 'results';
  homeChecklistType: HomeChecklistType;
  includeSDOH: boolean;
  includeElderSafety: boolean;
  sectionIndex: number;
  responses: ResponseMap;
  /** Keyed by section id, so notes survive a language change. */
  notes: Record<string, string>;
  consentGiven: boolean;
  residentName: string;
  numberOfResidents: number;
  tenureMonths: string;
  assessmentId: string;
  startedAt: string;
  localHazards: LocalHazards | null;
}

const EMPTY: AssessmentSession = {
  phase: 'selection',
  homeChecklistType: null,
  includeSDOH: false,
  includeElderSafety: false,
  sectionIndex: 0,
  responses: {},
  notes: {},
  consentGiven: false,
  residentName: '',
  numberOfResidents: 1,
  tenureMonths: '',
  assessmentId: '',
  startedAt: '',
  localHazards: null,
};

const load = (): AssessmentSession => {
  try {
    const saved = sessionStorage.getItem(STORAGE_KEY);
    return saved ? { ...EMPTY, ...JSON.parse(saved) } : EMPTY;
  } catch {
    return EMPTY; // Storage can be blocked, or hold data from an older version
  }
};

export function useAssessmentSession() {
  const [session, setSession] = useState<AssessmentSession>(load);

  useEffect(() => {
    try {
      sessionStorage.setItem(STORAGE_KEY, JSON.stringify(session));
    } catch {
      // The visit still works without saving
    }
  }, [session]);

  useEffect(() => {
    // Earlier versions left the resident's name on the device permanently.
    try { localStorage.removeItem('residentInfo'); } catch { /* storage blocked */ }
  }, []);

  const update = useCallback(
    (changes: Partial<AssessmentSession>) => setSession(previous => ({ ...previous, ...changes })),
    []
  );
  const setResponse = useCallback(
    (itemId: string, value: string) =>
      setSession(previous => ({ ...previous, responses: { ...previous.responses, [itemId]: value } })),
    []
  );
  const reset = useCallback(() => setSession(EMPTY), []);
  const restore = useCallback((saved: AssessmentSession) => setSession({ ...EMPTY, ...saved }), []);

  return { session, update, setResponse, reset, restore };
}
