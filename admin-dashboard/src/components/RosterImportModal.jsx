import { useState } from 'react';

import { api } from '../lib/api.js';
import { getApiErrorMessage } from '../lib/apiError.js';
import Button from './Button.jsx';
import Modal from './Modal.jsx';

// Same fields as the app's registration form. Only Name + Mobile Number are
// required; a row with every other column filled gets a full profile.
const SAMPLE_CSV =
  '﻿Name,Mobile Number,Gender,State,District,Village,Species,Pond Size (acres),Stocking Density (seeds/acre)\r\n' +
  'Ramesh Kumar,9876543210,Male,Andhra Pradesh,Nellore,Kavali,Shrimp,2.5,100000\r\n' +
  'Lakshmi Devi,9812345678,Female,Andhra Pradesh,Krishna,Kaikaluru,Fish,1,5000\r\n' +
  'Suresh Babu,9700012345,,,,,,,\r\n';

function downloadSample() {
  const url = URL.createObjectURL(new Blob([SAMPLE_CSV], { type: 'text/csv;charset=utf-8' }));
  const a = document.createElement('a');
  a.href = url;
  a.download = 'matsya-farmer-import-sample.csv';
  a.click();
  URL.revokeObjectURL(url);
}

function Stat({ label, value, tone = 'text-on-surface' }) {
  return (
    <div className="rounded-lg bg-surface-container p-3">
      <p className={`text-title-lg font-semibold ${tone}`}>{value}</p>
      <p className="text-label-md text-on-surface-variant">{label}</p>
    </div>
  );
}

function RowNotes({ rows, total, tone }) {
  if (!rows?.length) return null;
  return (
    <div className={`max-h-40 overflow-auto rounded-lg border border-outline-variant p-2 text-label-md ${tone}`}>
      {rows.map((s) => (
        <p key={s.row}>Row {s.row}: {s.reason}</p>
      ))}
      {total > rows.length && <p>… and {total - rows.length} more</p>}
    </div>
  );
}

/**
 * Import farmers from a CSV: Name + Mobile Number, plus optionally the
 * registration-form details (gender, state, district, village, species, pond
 * size, stocking density) for a full profile.
 * Step 1 previews (dry run) - nothing is written. Step 2 confirms.
 * Add-only: farmers already in the list are never changed.
 */
export default function RosterImportModal({ open, onClose, onImported }) {
  const [file, setFile] = useState(null);
  const [preview, setPreview] = useState(null);
  const [result, setResult] = useState(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const reset = () => {
    setFile(null);
    setPreview(null);
    setResult(null);
    setError('');
  };
  const close = () => {
    reset();
    onClose();
  };

  const send = async (dryRun) => {
    if (!file) return;
    setBusy(true);
    setError('');
    try {
      const form = new FormData();
      form.append('file', file);
      form.append('dryRun', String(dryRun));
      // Thousands of rows take longer than the default 15 s request timeout.
      const { data } = await api.post('/farmers/contacts/import', form, { timeout: 10 * 60 * 1000 });
      if (dryRun) setPreview(data);
      else {
        setResult(data);
        onImported?.();
      }
    } catch (err) {
      setError(getApiErrorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  const summary = result ?? preview;

  const footer = result ? (
    <Button onClick={close}>Done</Button>
  ) : (
    <>
      <Button variant="secondary" onClick={close}>Cancel</Button>
      {preview ? (
        <Button icon="upload" busy={busy} disabled={!preview.toCreate} onClick={() => send(false)}>
          Import {preview.toCreate} farmer{preview.toCreate === 1 ? '' : 's'}
        </Button>
      ) : (
        <Button icon="preview" busy={busy} disabled={!file} onClick={() => send(true)}>Preview</Button>
      )}
    </>
  );

  return (
    <Modal open={open} onClose={close} title="Import farmers from CSV" footer={footer} size="xl">
      <div className="space-y-4">
        <div className="space-y-2 text-body-md text-on-surface-variant">
          <p>
            Upload a CSV with the registration form details: <b>Name</b>, <b>Mobile Number</b>, Gender,
            State, District, Village, Species, Pond Size (acres) and Stocking Density (seeds/acre).
          </p>
          <p>
            Rows with every detail filled are saved as a complete farmer profile. The farmer can log in to the
            app with OTP and go straight in. Rows with only name and number are added too, and the farmer
            completes the rest in the app. Farmers already in the list are never changed.
          </p>
        </div>
        <button type="button" onClick={downloadSample} className="text-label-lg text-primary underline">
          Download sample CSV
        </button>

        {!result && (
          <input
            type="file"
            accept=".csv,text/csv"
            aria-label="CSV file"
            onChange={(e) => {
              setFile(e.target.files?.[0] ?? null);
              setPreview(null);
              setError('');
            }}
            className="block w-full text-body-md"
          />
        )}

        {error && (
          <p className="rounded-lg bg-error-container px-3 py-2 text-body-md text-on-error-container">{error}</p>
        )}

        {summary && (
          <div className="space-y-3">
            <p className="text-title-md text-on-surface">
              {result ? 'Import complete' : 'Preview — nothing has been saved yet'}
            </p>
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
              <Stat label={result ? 'Added' : 'Will be added'} value={result ? result.created : summary.toCreate} tone="text-primary" />
              <Stat label="With full details" value={summary.toCreateFull ?? 0} />
              <Stat label="Already in list" value={summary.alreadyInList ?? 0} />
              <Stat label="Skipped rows" value={summary.skipped} tone={summary.skipped ? 'text-error' : 'text-on-surface'} />
            </div>
            {summary.toCreateBasic > 0 && (
              <p className="text-body-md text-on-surface-variant">
                {summary.toCreateBasic} farmer{summary.toCreateBasic === 1 ? '' : 's'} with name and number only
                {summary.hasProfileColumns ? '' : ' (this file has no registration form columns)'}.
                {summary.upgraded > 0 && ` ${summary.upgraded} earlier import${summary.upgraded === 1 ? '' : 's'} will get their full details.`}
              </p>
            )}
            {!summary.toCreateBasic && summary.upgraded > 0 && (
              <p className="text-body-md text-on-surface-variant">
                {summary.upgraded} earlier import{summary.upgraded === 1 ? '' : 's'} will get their full details.
              </p>
            )}
            <RowNotes rows={summary.incompleteRows} total={summary.incomplete} tone="text-on-surface-variant" />
            <RowNotes rows={summary.skippedRows} total={summary.skipped} tone="text-error" />
          </div>
        )}
      </div>
    </Modal>
  );
}
