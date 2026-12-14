// Sample organisation data: what a real Glific account would return for collections, templates, sheets and so on.
// Only the mock layer in src/api may import this file.
import type { Assets } from '../api/types';

export const LANGS = ['English', 'Hindi', 'Marathi', 'Punjabi', 'Bengali', 'Telugu', 'Kannada'];

export const seedAssets = (): Assets => ({
  assistants: [
    { id: 'asst_Nq7poshanFAQ21', name: 'Poshan nutrition FAQ', instructions: 'Answer questions from mothers about feeding and nutrition in simple Hindi or English, using only the uploaded guides. If unsure, say so and suggest talking to an ASHA worker.', model: 'gpt-4o', files: ['Feeding guide 0-24 months.pdf', 'Poshan FAQ.docx'] },
    { id: 'asst_K2mfieldHandbk8', name: 'Field worker handbook', instructions: 'Help ASHA workers find the right procedure in the handbook. Quote the section name.', model: 'gpt-4o-mini', files: ['ASHA handbook 2026.pdf'] },
  ],
  collections: ['New mothers', 'ASHA workers', 'Pilot group', 'Opted out', 'Week 1 cohort'],
  staff: ['Lata (Programme lead)', 'Arman (Field coordinator)', 'Avantika (Support)'],
  recipients: ['Lata (Programme lead)', 'Arman (Field coordinator)', 'ASHA workers', 'Pilot group'],
  templates: [
    { name: 'welcome_optin', category: 'Marketing', language: 'English', status: 'Approved', body: 'Namaste {{1}}! Would you like weekly nutrition tips for you and your baby?', footer: 'Reply STOP to opt out', buttons: [{ kind: 'quick', text: 'Yes' }, { kind: 'quick', text: 'No' }], samples: ['Asha'], langs: [{ lang: 'Hindi', body: 'नमस्ते {{1}}! क्या आप अपने और अपने बच्चे के लिए हर हफ्ते पोषण की सलाह चाहेंगी?', footer: 'रोकने के लिए STOP लिखें', buttons: ['हाँ', 'नहीं'], status: 'Approved' }, { lang: 'Marathi', body: 'नमस्कार {{1}}! आमच्या नवीन ऑफर पाहा.', footer: 'थांबवण्यासाठी STOP लिहा', buttons: ['होय', 'नाही'], status: 'Rejected', reason: 'The Marathi text does not say the same thing as the English original. A translation must carry the same message.', submittedAt: Date.now() - 86400000 * 3, decidedAt: Date.now() - 86400000 * 3 + 5400000 }], submittedAt: Date.now() - 86400000 * 20, decidedAt: Date.now() - 86400000 * 20 + 3600000 },
    { name: 'weekly_reminder', category: 'Utility', language: 'English', status: 'Approved', body: 'Hi {{1}}, your tip for week {{2}} is ready. Reply TIP to read it.', buttons: [], samples: ['Asha', '3'], langs: [{ lang: 'Hindi', body: 'नमस्ते {{1}}, हफ्ते {{2}} की सलाह तैयार है। पढ़ने के लिए TIP लिखें।', status: 'Approved' }, { lang: 'Marathi', body: 'नमस्कार {{1}}, आठवडा {{2}} चा सल्ला तयार आहे. वाचण्यासाठी TIP लिहा.', status: 'Pending' }], submittedAt: Date.now() - 86400000 * 12, decidedAt: Date.now() - 86400000 * 12 + 1800000 },
    { name: 'helpline_info', category: 'Utility', language: 'English', status: 'Approved', header: { kind: 'Text', text: 'We are here to help' }, body: 'Hi {{1}}, you asked to speak to someone. Our team is available 9am to 6pm.', buttons: [{ kind: 'phone', text: 'Call the helpline', value: '+91 98765 43210' }, { kind: 'url', text: 'Read the FAQ', value: 'https://example.org/faq' }], samples: ['Asha'], langs: [], submittedAt: Date.now() - 86400000 * 9, decidedAt: Date.now() - 86400000 * 9 + 2400000 },
    { name: 'staff_alert', category: 'Utility', language: 'English', status: 'Approved', body: 'A contact needs help: {{1}}', buttons: [], samples: ['Asha, Rampur village'], langs: [], submittedAt: Date.now() - 86400000 * 30, decidedAt: Date.now() - 86400000 * 30 + 900000 },
    { name: 'monthly_checkin', category: 'Marketing', language: 'English', status: 'Approved', allowCategoryChange: true, categoryChange: { from: 'Utility', at: Date.now() - 86400000 * 4 + 2700000 }, body: 'Hi {{1}}, it has been a month since you joined. Would you like to hear about our new cooking classes for mothers?', buttons: [{ kind: 'quick', text: 'Tell me more' }, { kind: 'quick', text: 'Not now' }], samples: ['Asha'], langs: [], submittedAt: Date.now() - 86400000 * 4, decidedAt: Date.now() - 86400000 * 4 + 2700000 },
    { name: 'clinic_visit_form', category: 'Utility', language: 'English', status: 'Approved', body: 'Hi {{1}}, it is time for your baby’s growth check. Choose a day and time that suits you.', footer: 'Takes about one minute', buttons: [{ kind: 'form', text: 'Book a visit', value: 'Clinic visit booking' }], samples: ['Asha'], langs: [], submittedAt: Date.now() - 86400000 * 7, decidedAt: Date.now() - 86400000 * 7 + 1200000 },
    { name: 'survey_invite', category: 'Marketing', language: 'English', status: 'Pending', body: 'Hi {{1}}, we would love your feedback on the tips so far. It takes 2 minutes.', buttons: [{ kind: 'quick', text: 'Start survey' }], samples: ['Asha'], langs: [], submittedAt: Date.now() - 3600000 * 5 },
    { name: 'camp_announcement', category: 'Marketing', language: 'English', status: 'Rejected', reason: 'The message ends with a variable. WhatsApp does not allow a variable at the very start or end of the body. Add text after {{2}} and submit again.', reasonPart: 'body', header: { kind: 'Image', sample: 'https://example.org/media/health-camp.jpg' }, body: 'A free health camp is coming to your village on {{1}} at {{2}}', buttons: [], samples: ['Friday 21 Nov', 'the Rampur school'], langs: [], submittedAt: Date.now() - 86400000 * 2, decidedAt: Date.now() - 86400000 * 2 + 7200000 },
    { name: 'login_code', category: 'Authentication', language: 'English', status: 'Failed', reason: 'The request did not reach WhatsApp (connection error with the provider). Nothing is wrong with the template. Submit it again.', body: '{{1}} is your verification code.', buttons: [{ kind: 'copy', text: 'Copy code' }], samples: ['482913'], langs: [], submittedAt: Date.now() - 3600000 * 30 },
    { name: 'old_welcome', category: 'Marketing', language: 'English', status: 'Deleted', body: 'Welcome to Poshan, {{1}}!', buttons: [], samples: ['Asha'], langs: [], submittedAt: Date.now() - 86400000 * 90, decidedAt: Date.now() - 86400000 * 5 },
  ],
  forms: [
    { name: 'Clinic visit booking', status: 'Published', about: 'Day, time and reason for the visit' },
    { name: 'Baby growth check', status: 'Published', about: 'Weight, height and feeding questions' },
    { name: 'Programme feedback', status: 'Draft', about: 'Five questions about the programme so far' },
  ],
  interactives: [
    { name: 'Language choice', kind: 'Quick reply', body: 'Which language do you prefer?', options: ['English', 'Hindi', 'Marathi'] },
    { name: 'Yes / No', kind: 'Quick reply', body: 'Would you like to continue?', options: ['Yes', 'No'] },
    { name: 'Main menu', kind: 'List', body: 'What would you like to do?', options: ['Weekly tip', 'Ask a question', 'Talk to a person'] },
  ],
  contactFields: ['age', 'village', 'due_date', 'child_age_months', 'preferred_time', 'consent'],
  waGroupFields: ['ctr', 'sch_key', 'sch_days', 'message_key', 'message', 'group_start_date', 'wa_date'],
  flows: ['Registration', 'Weekly nutrition tip', 'Feedback survey', 'Help', 'Opt out', 'Language change'],
  sheets: [
    { name: 'Programme content', url: 'https://docs.google.com/spreadsheets/d/1AbC…/edit', tabs: [{ name: 'Tips', columns: ['week', 'tip_english', 'tip_hindi', 'tip_marathi', 'image_url'] }] },
    { name: 'Registrations 2026', url: 'https://docs.google.com/spreadsheets/d/1XyZ…/edit', tabs: [{ name: 'Sheet1', columns: ['date', 'name', 'phone', 'child_age_months', 'village'] }, { name: 'Opt outs', columns: ['date', 'phone', 'reason'] }] },
    { name: 'Village directory', url: 'https://docs.google.com/spreadsheets/d/1QrS…/edit', tabs: [{ name: 'Villages', columns: ['pin_code', 'village', 'block', 'asha_worker'] }] },
  ],
  classifiers: ['Dialogflow: nutrition-intents'],
  topics: ['General', 'Health question', 'Technical problem', 'Not Understood'],
  functions: ['parse_via_chat_gpt', 'filesearch-gpt', 'parse_via_gpt_vision', 'speech_to_text_with_bhasini', 'nmt_tts_with_bhasini', 'geolocation', 'create_certificate'],
  languages: LANGS,
});
