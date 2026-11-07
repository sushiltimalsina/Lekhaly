# Advanced Algorithm Modules

## Bank reconciliation

Statement uploads accept CSV, XLS/XLSX, text-based PDF, JPG, and PNG. Files are preserved under `uploads/bank-statements/<company>/<statement>/<sha256>.<extension>`. CSV and XLS/XLSX data are normalized by date, amount, direction, currency, reference, and description. Text PDF files are extracted from embedded text. JPG/PNG files use local Tesseract OCR.

CSV, XLSX, PDF, and OCR parsing reports malformed rows and duplicate documents; malformed rows are not silently imported.

One-to-one matches use the rectangular Hungarian algorithm. Split, partial, multiple-bank-to-one, bank-fee, and combined-deposit cases use the controlled reconciliation endpoint with explicit allocations and audit events.

## Merkle integrity vault

Protected journal leaves use:

```text
SHA256("lekhaly:merkle:leaf:v1" || 0x00 || canonicalJson)
```

Internal nodes use:

```text
SHA256("lekhaly:merkle:node:v1" || 0x00 || leftHex || 0x00 || rightHex)
```

Odd levels duplicate the last node deterministically. JSON canonicalization sorts object keys, normalizes arrays, decimals to two places, ISO timestamps, null values, and voucher lines.

The export endpoint includes the Merkle root, ordered record hashes, proof metadata, and external anchor records. Anchor mechanisms can be `offline_export`, `external_timestamp`, `signed_root`, or `immutable_storage`.

## Isolation Forest

The implementation is a reproducible Isolation Forest using 200 estimators, a dataset-dependent sample size capped at 256, seed 42, and configurable contamination. The persisted model artifact contains the parameters and fitted tree structure.

Scores are anomaly scores, not fraud probabilities. Human review statuses are legitimate, dismissed, escalated, and resolved. Alerts never mutate journal entries.

## Offline behavior

Web and desktop API clients queue supported draft operations while offline and synchronize them when connectivity returns. Mobile document uploads require connectivity because files must be parsed and validated by the server. Offline sales/proformas continue to be stored locally and synchronized through the existing mobile workflow.
