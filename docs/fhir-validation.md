# FHIR validation

Checked 2026-12-31 with the official HL7 validator (`validator_cli.jar` 7.0.11).

| Resource | Profile claimed | Result |
| --- | --- | --- |
| Patient | US Core 7.0.0 Patient | 0 errors |
| Every answer | US Core 7.0.0 Observation Screening Assessment | 0 errors |
| Answers with a LOINC question, and the housing problems summary | Gravity SDOHCC Observation Screening Response | 0 errors |
| DiagnosticReport | None (plain FHIR R4) | 0 errors |

A test file with a deliberately removed category and name extension failed, so the profile rules were applied.

## Limits

- Gravity was checked against the 3.0.0-ballot package, not the published 2.3.0 release.
- The check ran without a terminology server. LOINC codes were compared with the Gravity value sets in `us.nlm.vsac` 0.24.0 instead.
- The FHIR R4 core package was assembled from the definitions in `@medplum/definitions`, because the official download was not reachable.
- No electronic health record system has imported a file yet.

Expected warnings: no performer is recorded, and the app's own code systems are not published.

## Run it again

```
java -jar validator_cli.jar visit.fhir.json -version 4.0.1 \
  -ig hl7.fhir.us.core#7.0.0 -ig hl7.fhir.us.sdoh-clinicalcare#2.3.0
```
