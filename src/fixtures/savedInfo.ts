// Sample values for the "Add saved info" picker and the previews. Everything here is fictional.
// Only the mock layer in src/api may import this file.
import type { SampleContact } from '../api/types';

export const sampleContacts = (): SampleContact[] => [
  { id: 'asha', name: 'Asha Devi', note: 'Profile filled in', phone: '+91 98765 43210', language: 'Hindi', fields: { age: '27', village: 'Rampur', due_date: '14 Feb 2027', child_age_months: '8', preferred_time: 'Evening', consent: 'Yes' } },
  { id: 'meena', name: 'Meena', note: 'Some details missing', phone: '+91 91234 56780', language: 'English', fields: { age: '31', consent: 'Yes' } },
];

/** What a webhook test run returns when nothing better is known: a small, nested, believable response. */
export const sampleWebhookResponse = (): Record<string, unknown> => ({
  status: 'confirmed',
  session_date: '18 Dec 2026',
  mentor: { name: 'Sunita Rao', phone: '+91 90000 12345' },
  school_name: 'Asha Vidyalaya',
});
