// Minimal FHIR R4 types covering the resources this app exports.

export interface FHIRCoding { system?: string; code?: string; display?: string }
export interface FHIRCodeableConcept { coding?: FHIRCoding[]; text?: string }
export interface FHIRReference { reference: string; display?: string }

export interface FHIRPatient {
  resourceType: 'Patient';
  id: string;
  identifier: { system: string; value: string }[];
  name?: { text: string }[];
  communication: { language: FHIRCodeableConcept; preferred: boolean }[];
}

export interface FHIRObservation {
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

export interface FHIRDiagnosticReport {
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
}

export type FHIRResource = FHIRPatient | FHIRObservation | FHIRDiagnosticReport;

export interface FHIRBundle {
  resourceType: 'Bundle';
  id: string;
  type: 'collection';
  timestamp: string;
  entry: { fullUrl: string; resource: FHIRResource }[];
}
