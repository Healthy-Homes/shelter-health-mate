// Password-protected files for finishing a visit later or on another device.
//
// The key is derived from the worker's password and never stored, so a lost password
// means a lost file. Nothing is sent to a server.

import { AssessmentSession } from '../hooks/useAssessmentSession';

const FORMAT = 'shelter-health-visit';
const VERSION = 1;
const ITERATIONS = 600_000;

interface VisitFile { format: string; version: number; iterations: number; salt: string; iv: string; data: string }

const toBase64 = (bytes: Uint8Array) => btoa(Array.from(bytes, byte => String.fromCharCode(byte)).join(''));
const fromBase64 = (text: string) => Uint8Array.from(atob(text), char => char.charCodeAt(0));

const deriveKey = async (password: string, salt: Uint8Array, iterations: number, usage: 'encrypt' | 'decrypt') => {
  const material = await crypto.subtle.importKey('raw', new TextEncoder().encode(password), 'PBKDF2', false, ['deriveKey']);
  return crypto.subtle.deriveKey(
    { name: 'PBKDF2', hash: 'SHA-256', salt, iterations }, material, { name: 'AES-GCM', length: 256 }, false, [usage]
  );
};

export async function encryptVisit(session: AssessmentSession, password: string): Promise<string> {
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const key = await deriveKey(password, salt, ITERATIONS, 'encrypt');
  const data = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, new TextEncoder().encode(JSON.stringify(session)));
  const file: VisitFile = {
    format: FORMAT, version: VERSION, iterations: ITERATIONS,
    salt: toBase64(salt), iv: toBase64(iv), data: toBase64(new Uint8Array(data)),
  };
  return JSON.stringify(file);
}

/** Throws if the password is wrong, or the file was changed or is not a saved visit. */
export async function decryptVisit(content: string, password: string): Promise<AssessmentSession> {
  const file = JSON.parse(content) as VisitFile;
  // The upper limit stops a damaged file from freezing the page.
  if (file.format !== FORMAT || file.version !== VERSION || !(file.iterations > 0 && file.iterations <= 2_000_000)) {
    throw new Error('Not a saved visit');
  }
  const key = await deriveKey(password, fromBase64(file.salt), file.iterations, 'decrypt');
  const data = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: fromBase64(file.iv) }, key, fromBase64(file.data));
  return JSON.parse(new TextDecoder().decode(data)) as AssessmentSession;
}
