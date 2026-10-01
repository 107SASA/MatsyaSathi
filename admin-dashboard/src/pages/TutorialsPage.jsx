import { useEffect, useMemo, useRef, useState } from 'react';
import { useSearchParams } from 'react-router-dom';

import { api } from '../lib/api.js';
import { useList } from '../hooks/useList.js';
import { useMutation } from '../hooks/useMutation.js';
import { useCategoryOptions } from '../hooks/useReferenceData.js';
import { formatDate, youTubeThumb } from '../lib/format.js';
import { getApiErrorMessage } from '../lib/apiError.js';
import { validateTutorial, tutorialToForm, emptyTutorialForm, blankResource } from '../validation/tutorial.js';
import Button from '../components/Button.jsx';
import ConfirmDialog from '../components/ConfirmDialog.jsx';
import DataTable from '../components/DataTable.jsx';
import FilterBar from '../components/FilterBar.jsx';
import Icon from '../components/Icon.jsx';
import Modal from '../components/Modal.jsx';
import PageHeader from '../components/PageHeader.jsx';
import Pagination from '../components/Pagination.jsx';
import SearchInput from '../components/SearchInput.jsx';
import { SelectField, TextField } from '../components/fields.jsx';
import { EmptyState, ErrorState, LoadingState } from '../components/states.jsx';

function hasYoutube(t) {
  return Boolean(t.youtubeUrl || t.resources?.some((r) => r.youtubeUrl));
}

function hasPdf(t) {
  return Boolean(t.pdfUrl || t.resources?.some((r) => r.pdfUrl));
}

function resourceCount(t) {
  return t.resources?.length || (t.youtubeUrl || t.pdfUrl ? 1 : 0);
}

function TutorialFormModal({ open, onClose, tutorial, categoryOptions, onSaved }) {
  const isEdit = !!tutorial;
  const [values, setValues] = useState(emptyTutorialForm());
  const [errors, setErrors] = useState({});
  const [pdfBusy, setPdfBusy] = useState(null);
  const [pdfError, setPdfError] = useState('');
  const pdfInput = useRef(null);
  const pdfIndex = useRef(0);
  const save = useMutation((payload) =>
    isEdit ? api.patch(`/tutorials/${tutorial.id}`, payload) : api.post('/tutorials', payload),
  );

  useEffect(() => {
    if (open) {
      setValues(tutorialToForm(tutorial));
      setErrors({});
      save.reset();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, tutorial]);

  const set = (k) => (e) => setValues((v) => ({ ...v, [k]: e.target.value }));

  const setResource = (index, key) => (e) => {
    const value = e.target.value;
    setValues((v) => ({
      ...v,
      resources: v.resources.map((r, i) => (i === index ? { ...r, [key]: value } : r)),
    }));
  };

  const uploadPdf = async (e) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    const index = pdfIndex.current;
    if (!file) return;
    setPdfError('');
    setPdfBusy(index);
    try {
      const formData = new FormData();
      formData.append('file', file);
      const { data } = await api.post('/uploads/tutorial-pdf', formData);
      setValues((v) => ({
        ...v,
        resources: v.resources.map((r, i) =>
          i === index ? { ...r, pdfUrl: data.url, pdfName: data.fileName || file.name } : r,
        ),
      }));
    } catch (err) {
      setPdfError(getApiErrorMessage(err, 'Could not upload the PDF.'));
    } finally {
      setPdfBusy(null);
    }
  };

  const addResource = () =>
    setValues((v) => ({ ...v, resources: [...v.resources, blankResource()] }));

  const removeResource = (index) =>
    setValues((v) => ({
      ...v,
      resources: v.resources.length <= 1 ? v.resources : v.resources.filter((_, i) => i !== index),
    }));

  const submit = async (e) => {
    e.preventDefault();
    const clientErrors = validateTutorial(values);
    setErrors(clientErrors);
    if (Object.keys(clientErrors).length) return;

    const resources = values.resources.map((r) => ({
      ...(r.title.trim() && { title: r.title.trim() }),
      ...(r.youtubeUrl.trim() && { youtubeUrl: r.youtubeUrl.trim() }),
      ...(r.pdfUrl.trim() && { pdfUrl: r.pdfUrl.trim() }),
    }));

    const payload = {
      title: values.title.trim(),
      categoryId: values.categoryId,
      resources,
    };

    try {
      await save.mutate(payload);
      onSaved();
      onClose();
    } catch {
      /* save.fieldErrors */
    }
  };

  const fieldError = (k) => errors[k] ?? save.fieldErrors?.[k];
  const many = values.resources.length > 1;

  return (
    <Modal
      open={open}
      onClose={onClose}
      size="xl"
      title={isEdit ? (many ? 'Edit course' : 'Edit resource') : 'Add resource'}
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            Cancel
          </Button>
          <Button busy={save.busy} onClick={submit}>
            {isEdit ? 'Save changes' : many ? 'Add course' : 'Add resource'}
          </Button>
        </>
      }
    >
      <form onSubmit={submit} className="space-y-4">
        {save.fieldErrors?._form && (
          <p className="rounded-lg bg-error-container px-3 py-2 text-body-md text-on-error-container">
            {save.fieldErrors._form}
          </p>
        )}
        <TextField label="Title" required value={values.title} onChange={set('title')} error={fieldError('title')} />
        <SelectField
          label="Category"
          required
          value={values.categoryId}
          onChange={set('categoryId')}
          error={fieldError('categoryId')}
        >
          <option value="">Select a category…</option>
          {categoryOptions.map((c) => (
            <option key={c.value} value={c.value}>
              {c.label}
            </option>
          ))}
        </SelectField>

        <div className="space-y-3">
          <div className="flex items-end justify-between gap-3">
            <div>
              <p className="text-label-md font-medium text-on-surface">Resources</p>
              <p className="text-label-md text-on-surface-variant">
                One video or PDF, or several lessons in this course.
              </p>
            </div>
            <Button type="button" variant="secondary" icon="add" onClick={addResource}>
              Add lesson
            </Button>
          </div>
          {fieldError('resources') ? (
            <p className="text-label-md text-error">{fieldError('resources')}</p>
          ) : null}
          {pdfError ? <p className="text-label-md text-error">{pdfError}</p> : null}
          <input
            ref={pdfInput}
            type="file"
            accept="application/pdf"
            className="hidden"
            onChange={uploadPdf}
          />

          {values.resources.map((r, i) => (
            <div
              key={i}
              className="space-y-3 rounded-xl border border-outline-variant bg-surface p-4"
            >
              <div className="flex items-center justify-between">
                <p className="text-label-md font-medium text-on-surface">
                  {many ? `Lesson ${i + 1}` : 'Resource'}
                </p>
                {values.resources.length > 1 ? (
                  <button
                    type="button"
                    onClick={() => removeResource(i)}
                    className="grid h-8 w-8 place-items-center rounded-full text-on-surface-variant hover:bg-error-container hover:text-error"
                    title="Remove lesson"
                  >
                    <Icon name="delete" size={18} />
                  </button>
                ) : null}
              </div>
              {many ? (
                <TextField
                  label="Lesson title"
                  value={r.title}
                  onChange={setResource(i, 'title')}
                  error={fieldError(`resources.${i}.title`)}
                  placeholder="Optional — defaults to the course title"
                />
              ) : null}
              <TextField
                label="YouTube URL"
                value={r.youtubeUrl}
                onChange={setResource(i, 'youtubeUrl')}
                error={fieldError(`resources.${i}.youtubeUrl`)}
                placeholder="https://www.youtube.com/watch?v=…"
              />
              <div>
                <p className="mb-1 text-label-md font-medium text-on-surface">PDF</p>
                {r.pdfUrl ? (
                  <a
                    href={r.pdfUrl}
                    target="_blank"
                    rel="noreferrer"
                    className="mb-2 block truncate text-label-md text-primary hover:underline"
                  >
                    {r.pdfName || 'Uploaded PDF'}
                  </a>
                ) : (
                  <p className="mb-2 text-label-md text-on-surface-variant">No PDF uploaded.</p>
                )}
                <Button
                  type="button"
                  variant="secondary"
                  icon="upload_file"
                  busy={pdfBusy === i}
                  disabled={pdfBusy != null}
                  onClick={() => {
                    pdfIndex.current = i;
                    pdfInput.current?.click();
                  }}
                >
                  {r.pdfUrl ? 'Replace PDF' : 'Upload PDF'}
                </Button>
                {fieldError(`resources.${i}.pdfUrl`) ? (
                  <p className="mt-1 text-label-md text-error">{fieldError(`resources.${i}.pdfUrl`)}</p>
                ) : null}
              </div>
            </div>
          ))}
        </div>
      </form>
    </Modal>
  );
}

export default function TutorialsPage() {
  const [searchParams, setSearchParams] = useSearchParams();
  const { options: categoryOptions } = useCategoryOptions();

  const [tab, setTab] = useState('videos');
  const [q, setQ] = useState('');
  const [category, setCategory] = useState('');
  const [page, setPage] = useState(1);

  const params = useMemo(() => {
    const p = { page, pageSize: 24 };
    if (q) p.q = q;
    if (category) p.category = category;
    return p;
  }, [q, category, page]);

  const { items, meta, loading, error, refetch } = useList('/tutorials', params);
  const [editing, setEditing] = useState(undefined);
  const [deleteTarget, setDeleteTarget] = useState(null);

  useEffect(() => {
    if (searchParams.get('new')) {
      setEditing(null);
      searchParams.delete('new');
      setSearchParams(searchParams, { replace: true });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [searchParams]);

  const videos = items.filter(hasYoutube);
  const pdfs = items.filter((t) => hasPdf(t) && !hasYoutube(t));

  const rowActions = (t) => (
    <div className="flex items-center gap-1">
      <button
        type="button"
        title="Edit"
        onClick={() => setEditing(t)}
        className="grid h-8 w-8 place-items-center rounded-full text-on-surface-variant hover:bg-primary-fixed hover:text-primary"
      >
        <Icon name="edit" size={18} />
      </button>
      <button
        type="button"
        title="Delete"
        onClick={() => setDeleteTarget(t)}
        className="grid h-8 w-8 place-items-center rounded-full text-on-surface-variant hover:bg-error-container hover:text-error"
      >
        <Icon name="delete" size={18} />
      </button>
    </div>
  );

  const pdfColumns = [
    {
      key: 'title',
      header: 'Resource',
      render: (t) => (
        <div className="flex items-center gap-3">
          <span className="grid h-9 w-9 place-items-center rounded-lg bg-error-container text-on-error-container">
            <Icon name="picture_as_pdf" size={20} />
          </span>
          <span className="font-medium text-on-surface">{t.title}</span>
          {resourceCount(t) > 1 ? (
            <span className="text-label-md text-on-surface-variant"> · {resourceCount(t)} files</span>
          ) : null}
        </div>
      ),
    },
    {
      key: 'category',
      header: 'Category',
      render: (t) => (
        <span className="rounded-full bg-surface-container px-2 py-0.5 text-label-md text-on-surface-variant">
          {t.category?.name ?? '—'}
        </span>
      ),
    },
    { key: 'createdAt', header: 'Added', render: (t) => formatDate(t.createdAt) },
    { key: 'actions', header: 'Actions', align: 'right', render: rowActions },
  ];

  return (
    <div>
      <PageHeader
        title="Learning Management"
        description="Publish a single video or PDF, or a course with several lessons."
      >
        <Button icon="add" onClick={() => setEditing(null)}>
          Add Resource
        </Button>
      </PageHeader>

      <FilterBar
        showReset={!!(q || category)}
        onReset={() => {
          setQ('');
          setCategory('');
          setPage(1);
        }}
      >
        <SearchInput
          value={q}
          onChange={(v) => {
            setQ(v);
            setPage(1);
          }}
          placeholder="Search by title…"
          className="w-64"
        />
        <SelectField
          value={category}
          onChange={(e) => {
            setCategory(e.target.value);
            setPage(1);
          }}
        >
          <option value="">All categories</option>
          {categoryOptions.map((c) => (
            <option key={c.value} value={c.value}>
              {c.label}
            </option>
          ))}
        </SelectField>
      </FilterBar>

      <div className="mb-lg flex gap-6 border-b border-outline-variant">
        {[
          ['videos', 'Video Tutorials', 'video_library'],
          ['pdfs', 'PDF Resources', 'picture_as_pdf'],
        ].map(([id, label, icon]) => (
          <button
            key={id}
            type="button"
            onClick={() => setTab(id)}
            className={`flex items-center gap-2 border-b-2 pb-3 text-title-md transition-colors ${
              tab === id
                ? 'border-primary text-primary'
                : 'border-transparent text-on-surface-variant hover:text-primary'
            }`}
          >
            <Icon name={icon} size={20} />
            {label}
          </button>
        ))}
      </div>

      {error ? (
        <ErrorState message={error} onRetry={refetch} />
      ) : loading ? (
        <LoadingState label="Loading resources…" />
      ) : tab === 'videos' ? (
        videos.length === 0 ? (
          <EmptyState
            icon="video_library"
            title="No video tutorials"
            description="Add a resource with a YouTube URL to see it here."
          />
        ) : (
          <div className="grid grid-cols-1 gap-lg sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
            {videos.map((t) => (
              <div
                key={t.id}
                className="group overflow-hidden rounded-xl border border-outline-variant bg-surface-container-lowest transition-shadow hover:shadow-md"
              >
                <div className="relative h-40 w-full overflow-hidden bg-surface-container-high">
                  {youTubeThumb(t.youtubeUrl) ? (
                    <img
                      src={youTubeThumb(t.youtubeUrl)}
                      alt=""
                      className="h-full w-full object-cover transition-transform group-hover:scale-105"
                    />
                  ) : (
                    <div className="grid h-full place-items-center text-outline">
                      <Icon name="video_file" size={40} />
                    </div>
                  )}
                  {resourceCount(t) > 1 ? (
                    <span className="absolute left-2 top-2 rounded-full bg-black/60 px-2 py-0.5 text-label-md text-white">
                      {resourceCount(t)} lessons
                    </span>
                  ) : null}
                  {t.youtubeUrl ? (
                    <a
                      href={t.youtubeUrl}
                      target="_blank"
                      rel="noreferrer"
                      className="absolute inset-0 grid place-items-center bg-black/30 opacity-0 transition-opacity group-hover:opacity-100"
                    >
                      <Icon name="play_circle" size={48} className="text-white" />
                    </a>
                  ) : null}
                </div>
                <div className="p-4">
                  <h3 className="line-clamp-2 text-title-md text-on-surface">{t.title}</h3>
                  <div className="mt-3 flex items-center justify-between border-t border-outline-variant pt-3">
                    <span className="rounded-full bg-surface-container px-2 py-1 text-label-md text-on-surface-variant">
                      {t.category?.name ?? '—'}
                    </span>
                    {rowActions(t)}
                  </div>
                </div>
              </div>
            ))}
          </div>
        )
      ) : pdfs.length === 0 ? (
        <EmptyState
          icon="picture_as_pdf"
          title="No PDF resources"
          description="Add a resource with a PDF URL (and no YouTube URL) to see it here."
        />
      ) : (
        <DataTable columns={pdfColumns} rows={pdfs} />
      )}

      {meta && meta.totalPages > 1 && (
        <div className="mt-lg overflow-hidden rounded-xl border border-outline-variant">
          <Pagination meta={meta} onPageChange={setPage} />
        </div>
      )}

      <TutorialFormModal
        open={editing !== undefined}
        tutorial={editing || null}
        categoryOptions={categoryOptions}
        onClose={() => setEditing(undefined)}
        onSaved={refetch}
      />

      <ConfirmDialog
        open={!!deleteTarget}
        onClose={() => setDeleteTarget(null)}
        title="Delete this resource?"
        message={`"${deleteTarget?.title}" will be permanently removed from Learning Management.`}
        confirmLabel="Delete"
        danger
        onConfirm={async () => {
          await api.delete(`/tutorials/${deleteTarget.id}`);
          refetch();
        }}
      />
    </div>
  );
}
