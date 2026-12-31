// Minimal FHIR R4 types covering the resources this app exports.

export interface FHIRCoding { system?: string; code?: string; display?: string }
export interface FHIRCodeableConcept { coding?: FHIRCoding[]; text?: string }
export interface FHIRReference { reference: string; display?: string }

interface FHIRBase {
  meta?: { profile: string[] };
  text?: { status: 'generated'; div: string };
}

export interface FHIRPatient extends FHIRBase {
  resourceType: 'Patient';
  id: string;
  identifier: { system: string; value: string }[];
  name: { text?: string; extension: { url: string; valueCode: string }[] }[];
  gender: 'unknown';
}

export interface FHIRObservation extends FHIRBase {
  resourceType: 'Observation';
  id: string;
  status: 'final';
  category: FHIRCodeableConcept[];
  code: FHIRCodeableConcept;
  subject: FHIRReference;
  effectiveDateTime: string;
  valueBoolean?: boolean;
  valueInteger?: number;
  valueQuantity?: { value: number };
  valueString?: string;
  valueCodeableConcept?: FHIRCodeableConcept;
  interpretation?: FHIRCodeableConcept[];
  note?: { text: string }[];
  derivedFrom?: FHIRReference[];
  component?: { code: FHIRCodeableConcept; valueCodeableConcept: FHIRCodeableConcept }[];
}

export interface FHIRDiagnosticReport extends FHIRBase {
  resourceType: 'DiagnosticReport';
  id: string;
  identifier: { system: string; value: string }[];
  status: 'final';
  category: FHIRCodeableConcept[];
  code: FHIRCodeableConcept;
  subject: FHIRReference;
  effectiveDateTime: string;
  issued: string;
  result?: FHIRReference[];
  conclusion: string;
  presentedForm?: { contentType: string; language: string; data: string; title: string }[];
}

export type FHIRResource = FHIRPatient | FHIRObservation | FHIRDiagnosticReport;

export interface FHIRBundle {
  resourceType: 'Bundle';
  id: string;
  type: 'collection';
  timestamp: string;
  entry: { fullUrl: string; resource: FHIRResource }[];
}
