import { useState } from 'react';

import { api } from '../lib/api.js';
import { getApiErrorMessage } from '../lib/apiError.js';
import Button from './Button.jsx';
import Modal from './Modal.jsx';

const SAMPLE_CSV = '﻿Name,Mobile Number\r\nRamesh Kumar,9876543210\r\nLakshmi Devi,+919812345678\r\n';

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

/**
 * Import pre-registered farmers from a CSV (Name, Mobile Number).
 * Step 1 previews (dry run) - nothing is written. Step 2 confirms.
 * Add-only: existing roster entries and registered farmers are never changed.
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
      const { data } = await api.post('/farmers/contacts/import', form);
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
    <Modal open={open} onClose={close} title="Import pre-registered farmers" footer={footer} size="xl">
      <div className="space-y-4">
        <p className="text-body-md text-on-surface-variant">
          Upload a CSV with a <b>Name</b> and a <b>Mobile Number</b> column. Imported farmers appear under
          Pre-registered; they still register in the app themselves, with their name pre-filled. Existing
          entries and registered farmers are never changed.
        </p>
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
              <Stat label="Already in list" value={summary.alreadyInRoster} />
              <Stat label="Already registered" value={summary.alreadyRegistered} />
              <Stat label="Skipped rows" value={summary.skipped} tone={summary.skipped ? 'text-error' : 'text-on-surface'} />
            </div>
            {summary.skippedRows?.length > 0 && (
              <div className="max-h-40 overflow-auto rounded-lg border border-outline-variant p-2 text-label-md text-on-surface-variant">
                {summary.skippedRows.map((s) => (
                  <p key={s.row}>Row {s.row}: {s.reason}</p>
                ))}
                {summary.skipped > summary.skippedRows.length && (
                  <p>… and {summary.skipped - summary.skippedRows.length} more</p>
                )}
              </div>
            )}
          </div>
        )}
      </div>
    </Modal>
  );
}
