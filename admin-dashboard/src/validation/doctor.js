import { clean, intInRange, isPhone, isUrl, optionalEmail, strLen } from './rules.js';

// Mirrors backend/src/modules/doctors/doctors.validation.js
export function validateDoctor(values) {
  return clean({
    name: strLen(values.name, 2, 120, 'Name'),
    qualification: strLen(values.qualification, 2, 160, 'Qualification'),
    experienceYears: intInRange(values.experienceYears, 0, 80, 'Experience (years)'),
    about: values.about ? strLen(values.about, 0, 4000, 'About') : null,
    photoUrl: isUrl(values.photoUrl, 'Photo URL', 2000),
    phone: isPhone(values.phone, 'Phone'),
    email: optionalEmail(values.email, 'Email'),
    languages:
      Array.isArray(values.languages) && values.languages.length > 20
        ? 'At most 20 languages'
        : null,
  });
}
