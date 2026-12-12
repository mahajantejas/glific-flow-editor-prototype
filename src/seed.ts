import type { Flow, FlowNode } from './store/FlowStore';

export type Interactive = { name: string; kind: 'Quick reply' | 'List'; body: string; options: string[] };
export type TplStatus = 'Approved' | 'Pending' | 'Rejected' | 'Failed' | 'Deleted';
export type TplButton = { kind: 'quick' | 'url' | 'phone'; text: string; value?: string };
export type Template = {
  name: string;
  category: 'Utility' | 'Marketing' | 'Authentication';
  language: string;
  status: TplStatus;
  reason?: string; // why it was rejected or failed
  header?: { kind: 'Text' | 'Image' | 'Video' | 'Document'; text?: string };
  body: string;
  footer?: string;
  buttons: TplButton[];
  samples: string[]; // example value for each {{n}}
  langs: { lang: string; body: string; status: TplStatus; reason?: string }[]; // extra languages, each approved separately
  submittedAt?: number;
  decidedAt?: number;
};
export type AiAssistant = { id: string; name: string; instructions: string; model: string; files: string[] };
export type Assets = {
  assistants: AiAssistant[];
  collections: string[];
  staff: string[];
  recipients: string[];
  templates: Template[];
  interactives: Interactive[];
  contactFields: string[];
  waGroupFields: string[];
  flows: string[];
  sheets: { name: string; url: string; tabs: { name: string; columns: string[] }[] }[];
  classifiers: string[];
  topics: string[];
  functions: string[];
  languages: string[];
};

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
    { name: 'welcome_optin', category: 'Marketing', language: 'English', status: 'Approved', body: 'Namaste {{1}}! Would you like weekly nutrition tips for you and your baby?', footer: 'Reply STOP to opt out', buttons: [{ kind: 'quick', text: 'Yes' }, { kind: 'quick', text: 'No' }], samples: ['Asha'], langs: [{ lang: 'Hindi', body: 'नमस्ते {{1}}! क्या आप अपने और अपने बच्चे के लिए हर हफ्ते पोषण की सलाह चाहेंगी?', status: 'Approved' }], submittedAt: Date.now() - 86400000 * 20, decidedAt: Date.now() - 86400000 * 20 + 3600000 },
    { name: 'weekly_reminder', category: 'Utility', language: 'English', status: 'Approved', body: 'Hi {{1}}, your tip for week {{2}} is ready. Reply TIP to read it.', buttons: [], samples: ['Asha', '3'], langs: [{ lang: 'Hindi', body: 'नमस्ते {{1}}, हफ्ते {{2}} की सलाह तैयार है। पढ़ने के लिए TIP लिखें।', status: 'Approved' }, { lang: 'Marathi', body: 'नमस्कार {{1}}, आठवडा {{2}} चा सल्ला तयार आहे. वाचण्यासाठी TIP लिहा.', status: 'Pending' }], submittedAt: Date.now() - 86400000 * 12, decidedAt: Date.now() - 86400000 * 12 + 1800000 },
    { name: 'helpline_info', category: 'Utility', language: 'English', status: 'Approved', header: { kind: 'Text', text: 'We are here to help' }, body: 'Hi {{1}}, you asked to speak to someone. Our team is available 9am to 6pm.', buttons: [{ kind: 'phone', text: 'Call the helpline', value: '+91 98765 43210' }, { kind: 'url', text: 'Read the FAQ', value: 'https://example.org/faq' }], samples: ['Asha'], langs: [], submittedAt: Date.now() - 86400000 * 9, decidedAt: Date.now() - 86400000 * 9 + 2400000 },
    { name: 'staff_alert', category: 'Utility', language: 'English', status: 'Approved', body: 'A contact needs help: {{1}}', buttons: [], samples: ['Asha, Rampur village'], langs: [], submittedAt: Date.now() - 86400000 * 30, decidedAt: Date.now() - 86400000 * 30 + 900000 },
    { name: 'survey_invite', category: 'Marketing', language: 'English', status: 'Pending', body: 'Hi {{1}}, we would love your feedback on the tips so far. It takes 2 minutes.', buttons: [{ kind: 'quick', text: 'Start survey' }], samples: ['Asha'], langs: [], submittedAt: Date.now() - 3600000 * 5 },
    { name: 'camp_announcement', category: 'Marketing', language: 'English', status: 'Rejected', reason: 'The message ends with a variable. WhatsApp does not allow a variable at the very start or end of the body. Add text after {{2}} and submit again.', header: { kind: 'Image' }, body: 'A free health camp is coming to your village on {{1}} at {{2}}', buttons: [], samples: ['Friday 21 Nov', 'the Rampur school'], langs: [], submittedAt: Date.now() - 86400000 * 2, decidedAt: Date.now() - 86400000 * 2 + 7200000 },
    { name: 'login_code', category: 'Authentication', language: 'English', status: 'Failed', reason: 'The request did not reach WhatsApp (connection error with the provider). Nothing is wrong with the template. Submit it again.', body: '{{1}} is your verification code.', buttons: [], samples: ['482913'], langs: [], submittedAt: Date.now() - 3600000 * 30 },
    { name: 'old_welcome', category: 'Marketing', language: 'English', status: 'Deleted', body: 'Welcome to Poshan, {{1}}!', buttons: [], samples: ['Asha'], langs: [], submittedAt: Date.now() - 86400000 * 90, decidedAt: Date.now() - 86400000 * 5 },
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

type Mk = (type: string, x?: number, y?: number, config?: Record<string, any>) => FlowNode;
const link = (a: FlowNode, exit: string, b: FlowNode) => {
  const e = a.exits.find((e) => e.name === exit) || a.exits[0];
  e.to = b.id;
};
const rule = (op: string, value: string, category: string) => ({ id: Math.random().toString(16).slice(2, 6), op, value, category });
const blank = (name: string, keywords: string): Flow => ({
  id: 'f-' + Math.random().toString(16).slice(2, 8), name, keywords, description: '', channel: 'WhatsApp',
  settings: { active: true, pinned: false, ignoreKeywords: false, background: false, skipValidation: false },
  startId: null, nodes: [], stickies: [], i18n: {},
});

/** A small starter flow with a deliberate problem or two for the validator and assistant to find. */
export function sampleFlow(mk: Mk): Flow {
  const f = blank('Registration', 'join, start');
  const n1 = mk('send_msg', 320, 40, { text: 'Namaste! Welcome to the Poshan nutrition programme. Would you like weekly tips for you and your baby? Reply yes or no.' });
  const n2 = mk('wait_for_response', 320, 230, { rules: [rule('has_any_word', 'yes', 'Yes'), rule('has_any_word', 'no', 'No')], resultName: 'consent' });
  const n3 = mk('send_msg', 120, 440, { text: 'Wonderful. What is your name?' });
  const n4 = mk('wait_for_response', 120, 620, { rules: [], resultName: 'name' });
  const n5 = mk('set_contact_field', 120, 800, { field: 'Name', value: '@results.name' });
  const n6 = mk('add_contact_groups', 120, 960, { collections: ['New mothers'] });
  const n7 = mk('send_msg', 120, 1120, { text: 'Thank you @contact.name. You will get your first tip on Monday.' });
  const n8 = mk('send_msg', 560, 440, { text: 'No problem. Send JOIN any time if you change your mind.' });
  link(n1, 'Next', n2); link(n2, 'Yes', n3); link(n2, 'No', n8); link(n3, 'Next', n4); link(n4, 'Other', n5); link(n5, 'Next', n6); link(n6, 'Next', n7);
  f.nodes = [n1, n2, n3, n4, n5, n6, n7, n8];
  f.startId = n1.id;
  f.stickies = [{ id: 's1', x: 640, y: 60, title: 'Owner: Lata', body: 'Registration flow for the Poshan pilot. Ask before changing consent wording.', color: 'yellow' }];
  return f;
}

/** A long survey, to see how each direction copes with scale. */
export function bigFlow(mk: Mk): Flow {
  const f = blank('Feedback survey (large)', 'survey');
  let prev: FlowNode | null = null;
  const end = mk('send_msg', 320, 0, { text: 'Thank you for your time. Your answers help us improve.' });
  for (let i = 1; i <= 12; i++) {
    const y = (i - 1) * 560 + 40;
    const q = mk('send_msg', 320, y, { text: `Question ${i} of 12: how useful was tip ${i}? Reply 1 (not useful) to 5 (very useful).` });
    const w = mk('wait_for_response', 320, y + 180, { rules: [rule('has_number_between', '1', 'Low'), rule('has_number_between', '4', 'High')], resultName: `q${i}`, timeoutOn: true, timeout: '1 day' });
    w.config.rules[0].value2 = '3'; w.config.rules[1].value2 = '5';
    w.exits = []; const tmp = mk('wait_for_response', 0, 0, w.config); w.exits = tmp.exits;
    const low = mk('send_msg', 40, y + 380, { text: `Sorry tip ${i} did not help. We will pass this on.` });
    const retry = mk('send_msg', 640, y + 380, { text: 'Please reply with a number from 1 to 5.' });
    if (prev) link(prev, 'High', q);
    link(q, 'Next', w); link(w, 'Low', low); link(w, 'Other', retry); link(retry, 'Next', w); link(w, 'No Response', end);
    if (prev) { const lowPrev = f.nodes[f.nodes.length - 2]; link(lowPrev, 'Next', q); }
    f.nodes.push(q, w, low, retry);
    if (!f.startId) f.startId = q.id;
    prev = w;
  }
  end.y = 12 * 560 + 40;
  if (prev) { link(prev, 'High', end); link(f.nodes[f.nodes.length - 2], 'Next', end); }
  f.nodes.push(end);
  return f;
}

export const emptyFlow = () => blank('Untitled flow', '');
