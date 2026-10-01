/** Metadata for the admin inbox (bell icon), distinct from farmer broadcasts. */

export const ALERT_TYPES = [
  'CONSULTATION',
  'FARMER_REGISTERED',
  'ENQUIRY_UPDATED',
  'LEARNING_UPLOADED',
  'FARMER_ISSUE',
  'SYSTEM',
  'WHATSAPP_HANDOFF',
];

export const ALERT_META = {
  CONSULTATION: {
    icon: 'medical_services',
    label: 'Consultation',
    tone: 'bg-primary-fixed text-on-primary-fixed-variant',
  },
  FARMER_REGISTERED: {
    icon: 'person_apron',
    label: 'New farmer',
    tone: 'bg-tertiary-fixed text-on-tertiary-fixed-variant',
  },
  ENQUIRY_UPDATED: {
    icon: 'mail',
    label: 'Enquiry',
    tone: 'bg-primary-fixed text-on-primary-fixed-variant',
  },
  LEARNING_UPLOADED: {
    icon: 'school',
    label: 'Learning',
    tone: 'bg-secondary-container text-on-secondary-container',
  },
  FARMER_ISSUE: {
    icon: 'report',
    label: 'Reported issue',
    tone: 'bg-error-container text-on-error-container',
  },
  SYSTEM: {
    icon: 'campaign',
    label: 'System alert',
    tone: 'bg-error-container text-on-error-container',
  },
  WHATSAPP_HANDOFF: {
    icon: 'support_agent',
    label: 'WhatsApp handoff',
    tone: 'bg-error-container text-on-error-container',
  },
};
