import { clean, isUrl, required, strLen } from './rules.js';

function blankResource() {
  return { title: '', youtubeUrl: '', pdfUrl: '' };
}

export function emptyTutorialForm() {
  return {
    title: '',
    categoryId: '',
    resources: [blankResource()],
  };
}

export function tutorialToForm(tutorial) {
  if (!tutorial) return emptyTutorialForm();
  const resources =
    Array.isArray(tutorial.resources) && tutorial.resources.length
      ? tutorial.resources.map((r) => ({
          title: r.title ?? '',
          youtubeUrl: r.youtubeUrl ?? '',
          pdfUrl: r.pdfUrl ?? '',
        }))
      : [
          {
            title: '',
            youtubeUrl: tutorial.youtubeUrl ?? '',
            pdfUrl: tutorial.pdfUrl ?? '',
          },
        ];
  return {
    title: tutorial.title ?? '',
    categoryId: tutorial.categoryId ?? tutorial.category?.id ?? '',
    resources,
  };
}

export { blankResource };

// Mirrors backend/src/modules/tutorials/tutorials.validation.js
export function validateTutorial(values) {
  const errors = {
    title: strLen(values.title, 2, 200, 'Title'),
    categoryId: required(values.categoryId, 'Category'),
  };

  const resources = values.resources?.length ? values.resources : [blankResource()];
  if (!resources.length) {
    errors.resources = 'Add at least one video or PDF';
  }

  resources.forEach((r, i) => {
    const yt = isUrl(r.youtubeUrl, 'YouTube URL', 2000);
    const pdf = isUrl(r.pdfUrl, 'PDF URL', 2000);
    if (yt) errors[`resources.${i}.youtubeUrl`] = yt;
    if (pdf) errors[`resources.${i}.pdfUrl`] = pdf;
    if (!yt && !pdf && !r.youtubeUrl && !r.pdfUrl) {
      errors[`resources.${i}.youtubeUrl`] = 'Provide a YouTube URL or a PDF URL';
    }
    if (r.title) {
      const titleErr = strLen(r.title, 0, 200, 'Lesson title');
      if (titleErr) errors[`resources.${i}.title`] = titleErr;
    }
  });

  return clean(errors);
}
