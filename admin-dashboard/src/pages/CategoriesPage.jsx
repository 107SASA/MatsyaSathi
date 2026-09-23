import { useEffect, useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';

import { api } from '../lib/api.js';
import { useList } from '../hooks/useList.js';
import { useMutation } from '../hooks/useMutation.js';
import { slugPreview } from '../lib/slug.js';
import { validateCategory } from '../validation/category.js';
import Button from '../components/Button.jsx';
import ConfirmDialog from '../components/ConfirmDialog.jsx';
import FilterBar from '../components/FilterBar.jsx';
import Icon from '../components/Icon.jsx';
import Modal from '../components/Modal.jsx';
import PageHeader from '../components/PageHeader.jsx';
import Pagination from '../components/Pagination.jsx';
import SearchInput from '../components/SearchInput.jsx';
import { TextField } from '../components/fields.jsx';
import { EmptyState, ErrorState, LoadingState } from '../components/states.jsx';

function CategoryFormModal({ open, onClose, category, onSaved }) {
  const isEdit = !!category;
  const [values, setValues] = useState({ name: '', slug: '' });
  const [errors, setErrors] = useState({});
  const save = useMutation((payload) =>
    isEdit ? api.patch(`/categories/${category.id}`, payload) : api.post('/categories', payload),
  );

  useEffect(() => {
    if (open) {
      setValues({ name: category?.name ?? '', slug: category?.slug ?? '' });
      setErrors({});
      save.reset();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, category]);

  const submit = async (e) => {
    e.preventDefault();
    const clientErrors = validateCategory(values);
    setErrors(clientErrors);
    if (Object.keys(clientErrors).length) return;

    const payload = { name: values.name.trim() };
    if (values.slug.trim()) payload.slug = values.slug.trim();

    try {
      await save.mutate(payload);
      onSaved();
      onClose();
    } catch {
      /* handled by save.fieldErrors */
    }
  };

  const fieldError = (k) => errors[k] ?? save.fieldErrors?.[k];

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={isEdit ? 'Edit category' : 'New category'}
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            Cancel
          </Button>
          <Button busy={save.busy} onClick={submit}>
            {isEdit ? 'Save changes' : 'Create category'}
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
        <TextField
          label="Name"
          required
          value={values.name}
          onChange={(e) => setValues((v) => ({ ...v, name: e.target.value }))}
          error={fieldError('name')}
        />
        <TextField
          label="Slug"
          value={values.slug}
          onChange={(e) => setValues((v) => ({ ...v, slug: e.target.value }))}
          error={fieldError('slug')}
          hint={
            values.slug.trim()
              ? 'Lowercase, hyphen-separated.'
              : `Leave blank to auto-generate: ${slugPreview(values.name) || '…'}`
          }
        />
      </form>
    </Modal>
  );
}

export default function CategoriesPage() {
  const [searchParams, setSearchParams] = useSearchParams();
  const [q, setQ] = useState('');
  const [page, setPage] = useState(1);

  const params = useMemo(() => {
    const p = { page, pageSize: 12 };
    if (q) p.q = q;
    return p;
  }, [q, page]);

  const { items, meta, loading, error, refetch } = useList('/categories', params);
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

  return (
    <div>
      <PageHeader
        title="Categories"
        description="Topics used across consult and learning."
      >
        <Button icon="add" onClick={() => setEditing(null)}>
          New Category
        </Button>
      </PageHeader>

      <FilterBar showReset={!!q} onReset={() => setQ('')}>
        <SearchInput
          value={q}
          onChange={(v) => {
            setQ(v);
            setPage(1);
          }}
          placeholder="Search categories…"
          className="w-64"
        />
      </FilterBar>

      {error ? (
        <ErrorState message={error} onRetry={refetch} />
      ) : loading ? (
        <LoadingState label="Loading categories…" />
      ) : items.length === 0 ? (
        <EmptyState
          icon="category"
          title="No categories yet"
          description="Create a category to organise doctors and tutorials."
          action={
            <Button icon="add" onClick={() => setEditing(null)}>
              New Category
            </Button>
          }
        />
      ) : (
        <>
          <div className="grid grid-cols-1 gap-lg md:grid-cols-2 lg:grid-cols-3">
            {items.map((c) => (
              <div
                key={c.id}
                className="relative flex flex-col gap-lg overflow-hidden rounded-xl border border-outline-variant bg-surface-container-lowest p-lg shadow-sm transition-shadow hover:shadow-md"
              >
                <div className="pointer-events-none absolute -right-10 -top-10 h-32 w-32 rounded-full bg-primary/5 blur-3xl" />
                <div className="relative z-10 flex items-start justify-between">
                  <div className="flex items-center gap-3">
                    <span className="grid h-12 w-12 place-items-center rounded-lg bg-primary-container text-on-primary-container">
                      <Icon name="category" filled />
                    </span>
                    <h3 className="text-title-lg text-on-surface">{c.name}</h3>
                  </div>
                  <div className="flex gap-1">
                    <button
                      type="button"
                      title="Edit"
                      onClick={() => setEditing(c)}
                      className="grid h-8 w-8 place-items-center rounded-full text-on-surface-variant hover:bg-primary-fixed hover:text-primary"
                    >
                      <Icon name="edit" size={18} />
                    </button>
                    <button
                      type="button"
                      title="Delete"
                      onClick={() => setDeleteTarget(c)}
                      className="grid h-8 w-8 place-items-center rounded-full text-on-surface-variant hover:bg-error-container hover:text-error"
                    >
                      <Icon name="delete" size={18} />
                    </button>
                  </div>
                </div>
                <div className="relative z-10 flex flex-col gap-1">
                  <span className="text-headline-lg font-semibold text-on-surface">
                    {c.doctorCount}
                  </span>
                  <span className="text-label-md uppercase tracking-wider text-on-surface-variant">
                    Assigned doctors · {c.tutorialCount} tutorials
                  </span>
                </div>
                <p className="relative z-10 text-label-md text-on-surface-variant">
                  Slug: <span className="font-mono">{c.slug}</span>
                </p>
              </div>
            ))}
          </div>
          {meta && meta.totalPages > 1 && (
            <div className="mt-lg overflow-hidden rounded-xl border border-outline-variant">
              <Pagination meta={meta} onPageChange={setPage} />
            </div>
          )}
        </>
      )}

      <CategoryFormModal
        open={editing !== undefined}
        category={editing || null}
        onClose={() => setEditing(undefined)}
        onSaved={refetch}
      />

      <ConfirmDialog
        open={!!deleteTarget}
        onClose={() => setDeleteTarget(null)}
        title="Delete this category?"
        message={`"${deleteTarget?.name}" will be permanently removed. This is blocked while doctors, tutorials or enquiries still use it.`}
        confirmLabel="Delete"
        danger
        onConfirm={async () => {
          await api.delete(`/categories/${deleteTarget.id}`);
          refetch();
        }}
      />
    </div>
  );
}
