// One declarative entry per node type. The editor renders every form from this file.

export type Rule = { id: string; op: string; value: string; value2?: string; category: string };
type C = Record<string, any>;

export type Field = {
  key: string;
  kind:
    | 'text' | 'expr' | 'textarea' | 'number' | 'select' | 'multi' | 'check' | 'rules' | 'kv' | 'table'
    | 'json' | 'info' | 'attachments' | 'buckets' | 'timeout' | 'dhm' | 'composer' | 'sheetTab' | 'sheetCells' | 'combo' | 'assistant';
  label?: string;
  help?: string;
  placeholder?: string;
  options?: string[];
  source?: string; // key in assets
  add?: boolean; // typing a name that does not exist offers to add it
  tab?: string;
  showIf?: (c: C) => boolean;
  columns?: { key: string; label: string; source?: string; add?: boolean }[];
  create?: 'interactive' | 'template';
  i18n?: boolean;
  rows?: number;
  req?: boolean | ((c: C) => boolean); // mandatory field
  adv?: boolean; // optional extra, kept in the collapsed “More options” section
};

export type Output = { vars: [string, string][]; example?: string; note?: string };

export type NodeDef = {
  type: string;
  glific: string;
  pick: string; // wording in the old editor, kept so search still finds it
  title: string;
  family: string;
  sub?: string;
  icon: string;
  color: string;
  about: string; // plain-language explanation
  tabs?: string[];
  fields: Field[];
  defaults?: C;
  exits: (c: C) => string[];
  summary: (c: C) => string;
  check?: (c: C) => string[];
  output?: (c: C, assets: any) => Output;
  onChange?: (c: C, patch: C) => C;
  fn?: string;
};

export const DOCS_URL = 'https://glific.github.io/docs/';

// Intent groups follow the Glific design patterns (Send / Wait / Branch / Act); "Split" is renamed "Branch".
export const FAMILIES: { id: string; label: string; color: string }[] = [
  { id: 'send', label: 'Send', color: '#119656' },
  { id: 'wait', label: 'Wait', color: '#d97706' },
  { id: 'branch', label: 'Branch', color: '#6d28d9' },
  { id: 'act', label: 'Act', color: '#0e7490' },
];

export const OPERATORS: { id: string; label: string; args: 0 | 1 | 2; group: string; plain: string; eg: string }[] = [
  { id: 'has_any_word', label: 'has any of the words', args: 1, group: 'Words', plain: 'contains at least one of these words', eg: 'Words “yes haan” match “Yes please” and “haan ji”.' },
  { id: 'has_multiple', label: 'has multiple values', args: 1, group: 'Words', plain: 'is made up only of these values (for multi-choice answers)', eg: 'Values “1 2 3” match “1, 3”.' },
  { id: 'has_all_words', label: 'has all of the words', args: 1, group: 'Words', plain: 'contains every one of these words', eg: 'Words “blood test” match “my blood test is due”.' },
  { id: 'has_phrase', label: 'has the phrase', args: 1, group: 'Words', plain: 'contains this exact phrase somewhere', eg: '“not well” matches “I am not well today”.' },
  { id: 'has_only_phrase', label: 'has only the phrase', args: 1, group: 'Words', plain: 'is exactly this and nothing else (used for buttons)', eg: '“Yes” matches “yes” but not “yes please”.' },
  { id: 'has_beginning', label: 'starts with', args: 1, group: 'Words', plain: 'starts with this text', eg: '“REG” matches “REG 1234”.' },
  { id: 'has_pattern', label: 'matches regex', args: 1, group: 'Words', plain: 'matches a pattern (advanced)', eg: '^[0-9]{6}$ matches a 6-digit PIN code.' },
  { id: 'has_number', label: 'has a number', args: 0, group: 'Numbers', plain: 'contains any number', eg: 'Matches “I have 2 children”.' },
  { id: 'has_number_between', label: 'has a number between', args: 2, group: 'Numbers', plain: 'contains a number in this range', eg: '1 to 5 matches “4”.' },
  { id: 'has_number_eq', label: 'has a number equal to', args: 1, group: 'Numbers', plain: 'contains exactly this number', eg: '3 matches “option 3”.' },
  { id: 'has_phone', label: 'has a phone number', args: 0, group: 'Contact details', plain: 'contains a phone number', eg: 'Matches “call me on 9876543210”.' },
  { id: 'has_email', label: 'has an email', args: 0, group: 'Contact details', plain: 'contains an email address', eg: 'Matches “asha@example.org”.' },
  { id: 'has_media', label: 'has media', args: 0, group: 'Media', plain: 'is any photo, audio, video or file', eg: '' },
  { id: 'has_audio', label: 'has audio', args: 0, group: 'Media', plain: 'is a voice note or audio', eg: '' },
  { id: 'has_image', label: 'has image', args: 0, group: 'Media', plain: 'is a photo', eg: '' },
  { id: 'has_video', label: 'has video', args: 0, group: 'Media', plain: 'is a video', eg: '' },
  { id: 'has_file', label: 'has file', args: 0, group: 'Media', plain: 'is a document', eg: '' },
  { id: 'has_location', label: 'has location', args: 0, group: 'Media', plain: 'is a shared location', eg: '' },
];

export const DURATIONS = [
  '1 minute', '2 minutes', '3 minutes', '4 minutes', '5 minutes', '10 minutes', '15 minutes',
  '1 hour', '2 hours', '3 hours', '6 hours', '12 hours', '18 hours', '1 day', '2 days', '3 days', '1 week', 'expression',
];
export const ATTACHMENT_TYPES = ['Image URL', 'Audio URL', 'Video URL', 'Sticker URL', 'PDF Document URL', 'Upload Attachment', 'Expression'];
// WhatsApp (Meta) limits for interactive messages: reply buttons and list messages.
export const LIMITS = { body: 1024, listBody: 4096, button: 20, buttons: 3, listRow: 24, listRows: 10, listTitle: 20, rowDesc: 72, sectionTitle: 24, sections: 10, footer: 60, header: 60, tplButton: 25, tplQuick: 3, tplCta: 2 };

/* ---------- messages: one shape for plain and interactive ---------- */
export type ReplyMode = 'none' | 'quick' | 'list' | 'sheet' | 'location';
export type ListSection = { title: string; rows: { title: string; desc: string }[] };
export const replyMode = (c: C): ReplyMode => (c.buttonKind === 'location' ? 'location' : c.buttonKind === 'sheet' ? 'sheet' : c.buttonKind === 'list' ? 'list' : (c.buttons || []).length ? 'quick' : 'none');
export const listSections = (c: C): ListSection[] => (c.sections?.length ? c.sections : [{ title: '', rows: ((c.buttons || []) as string[]).map((t) => ({ title: t, desc: '' })) }]);
/** A message with buttons, a list, a location request or a saved interactive message is an interactive message. */
export const isInteractive = (c: C) => !c.useTemplate && (!!c.useSaved || replyMode(c) !== 'none');
export const msgType = (c: C) => (isInteractive(c) ? 'send_interactive_msg' : 'send_msg');
/** A plain message that is only media (an audio note, a sticker…) needs no text. */
export const mediaOnly = (c: C) => !c.useTemplate && !c.useSaved && replyMode(c) === 'none' && ((c.attachments || []) as any[]).some((a) => a.url);
/** What the contact can tap, wherever the message comes from (own text, saved interactive message or template). */
export function replyInfo(c: C, assets: any): { mode: ReplyMode; options: string[] } {
  if (c.useTemplate) {
    const o = ((assets.templates.find((t: any) => t.name === c.template)?.buttons || []) as any[]).filter((b) => b.kind === 'quick').map((b) => b.text);
    return { mode: o.length ? 'quick' : 'none', options: o };
  }
  if (c.useSaved) {
    const im = assets.interactives.find((i: any) => i.name === c.interactive);
    return im ? { mode: im.kind === 'List' ? 'list' : 'quick', options: im.options } : { mode: 'none', options: [] };
  }
  const mode = replyMode(c);
  return { mode, options: mode === 'quick' ? ((c.buttons || []) as string[]).filter(Boolean) : mode === 'list' ? listSections(c).flatMap((s) => s.rows.map((r) => r.title)).filter(Boolean) : mode === 'location' ? ['Location'] : [] };
}

/** Built-in webhook functions, each also offered as its own step.
 *  Names, parameters and outputs are written from memory of the Glific docs and must be checked against the backend. */
export const FUNCTIONS: { fn: string; title: string; icon: string; color: string; about: string; params: { key: string; label: string; def: string; help?: string; opt?: boolean; pick?: 'assistant' }[]; outputs: [string, string][] }[] = [
  { fn: 'parse_via_chat_gpt', title: 'Ask ChatGPT', icon: 'Bot', color: '#0f766e', about: 'Sends a question to ChatGPT with your instructions and brings the answer back into the flow.',
    params: [{ key: 'question_text', label: 'Question', def: '@results.question' }, { key: 'prompt', label: 'Instructions for the AI', def: 'Answer in simple Hindi in under 60 words.' }, { key: 'gpt_model', label: 'Model', def: 'gpt-4o', opt: true }],
    outputs: [['parsed_msg', 'the answer text']] },
  { fn: 'filesearch-gpt', title: 'Ask AI Assistant (knowledge base)', icon: 'BookOpenText', color: '#0d9488', about: 'Asks one of your AI assistants, which answers from the documents you uploaded to it.',
    params: [{ key: 'question', label: 'Question', def: '@results.question' }, { key: 'assistant_id', label: 'Assistant', def: '', pick: 'assistant', help: 'Pick one of your assistants or create a new one here. Its ID is filled in for you.' }, { key: 'thread_id', label: 'Conversation thread', def: '@results.assistant.thread_id', opt: true, help: 'Pass the previous thread to let the assistant remember the conversation.' }],
    outputs: [['message', 'the assistant’s answer'], ['thread_id', 'pass this back in to continue the same conversation']] },
  { fn: 'parse_via_gpt_vision', title: 'Read an image with AI', icon: 'ScanEye', color: '#0891b2', about: 'Sends a photo from the contact to an AI model with your question about it, for example to read a form or check a photo.',
    params: [{ key: 'url', label: 'Image', def: '@results.photo.input' }, { key: 'prompt', label: 'What to look for', def: 'Is this a photo of a completed vaccination card? Reply yes or no.' }, { key: 'model', label: 'Model', def: 'gpt-4o', opt: true }],
    outputs: [['response', 'what the AI saw']] },
  { fn: 'speech_to_text_with_bhasini', title: 'Voice note to text', icon: 'AudioLines', color: '#7c3aed', about: 'Turns a voice note from the contact into text using Bhashini, in the contact’s language.',
    params: [{ key: 'speech', label: 'Voice note', def: '@results.voice.input' }, { key: 'contact', label: 'Contact', def: '@contact' }],
    outputs: [['asr_response_text', 'the transcribed text']] },
  { fn: 'nmt_tts_with_bhasini', title: 'Text to voice note', icon: 'Speech', color: '#9333ea', about: 'Translates text and turns it into a voice note you can send, using Bhashini.',
    params: [{ key: 'text', label: 'Text to speak', def: '@results.answer.parsed_msg' }, { key: 'source_language', label: 'From language', def: 'english' }, { key: 'target_language', label: 'To language', def: '@contact.language' }],
    outputs: [['media_url', 'link to the audio; use it as an Audio attachment'], ['translated_text', 'the translated text']] },
  { fn: 'geolocation', title: 'Find address from location', icon: 'MapPinned', color: '#b45309', about: 'Turns a location pin shared by the contact into a readable address.',
    params: [{ key: 'lat', label: 'Latitude', def: '@results.location.latitude' }, { key: 'long', label: 'Longitude', def: '@results.location.longitude' }],
    outputs: [['city', 'city or town'], ['state', 'state'], ['country', 'country'], ['address', 'full address']] },
  { fn: 'create_certificate', title: 'Generate a certificate', icon: 'Award', color: '#be185d', about: 'Fills in a certificate template with the contact’s details and gives back a link you can send.',
    params: [{ key: 'certificate_id', label: 'Certificate template', def: '1' }, { key: 'contact', label: 'Contact', def: '@contact' }, { key: 'replace_texts', label: 'Text to fill in', def: '{"{name}": "@contact.name"}', help: 'Placeholders in the template and what to put in them.' }],
    outputs: [['certificate_url', 'link to the PDF; use it as a PDF attachment']] },
];

const cats = (c: C) => {
  const out: string[] = [];
  for (const r of (c.rules || []) as Rule[]) if (r.category && !out.includes(r.category)) out.push(r.category);
  return out;
};
const routerExits = (c: C) => [...cats(c), 'Other', ...(c.timeoutOn ? ['No Response'] : [])];
const one = () => ['Next'];
const ok = () => ['Success', 'Failure'];
const clip = (s: any, n = 90) => {
  const t = String(s ?? '');
  return t.length > n ? t.slice(0, n) + '…' : t;
};
const list = (a: any) => ((a as string[]) || []).join(', ');
const need = (cond: any, msg: string) => (cond ? [] : [msg]);
const ruleCheck = (c: C) => ((c.rules || []) as Rule[]).some((r) => OPERATORS.find((o) => o.id === r.op)?.args && !String(r.value || '').trim()) ? ['A rule has no value.'] : [];

const HSM_HELP = 'Needed for a first message, or when the contact last wrote more than 24 hours ago.';
const rules = (label: string): Field => ({ key: 'rules', kind: 'rules', label });
const saveAs: Field = { key: 'resultName', kind: 'text', label: 'Save the answer as', };
const resultOut = (what: string) => (c: C): Output => {
  const n = c.resultName || 'result';
  const vars: [string, string][] = [[`@results.${n}`, what]];
  // the category only means something when rules name the paths
  if ((c.rules || []).length) vars.push([`@results.${n}.category`, 'which path it took, e.g. “Yes”']);
  if (c.saveToContact && c.contactField) vars.push([contactVar(c.contactField), 'saved on the contact, available in every flow']);
  return { vars, example: `Thanks! You said @results.${n}.` };
};
export const contactVar = (f: string) => (f === 'Name' ? '@contact.name' : f === 'Language' ? '@contact.language' : f === 'Channel' ? '@contact.channel' : `@contact.fields.${f}`);

const dup = (a: string[]) => a.some((x, i) => x && a.findIndex((y) => y.toLowerCase() === x.toLowerCase()) !== i);
const msgSummary = (c: C) => {
  if (c.useTemplate) return c.template ? `Template: ${c.template}` : 'No template chosen';
  if (c.useSaved) return c.interactive ? `Saved: ${c.interactive}` : 'No interactive message selected';
  const m = replyMode(c);
  const b = ((c.buttons || []) as string[]).filter(Boolean);
  const rows = listSections(c).flatMap((s) => s.rows).filter((r) => r.title).length;
  return (clip(c.text) || (mediaOnly(c) ? `📎 ${String(c.attachments[0].type).replace(' URL', '')} only` : 'Empty message')) + (m === 'location' ? '  [📍 asks for location]' : m === 'quick' && b.length ? `  [${b.join(' | ')}]` : m === 'list' ? `  [☰ ${rows} option${rows === 1 ? '' : 's'}]` : m === 'sheet' ? `  [options from ${c.sheet || 'a Google Sheet'}]` : '');
};
const msgCheck = (c: C) => {
  if (c.useTemplate) return need(c.template, 'Choose a template.');
  if (c.useSaved) return need(c.interactive, 'Pick or create an interactive message.');
  const m = replyMode(c);
  const max = m === 'list' ? LIMITS.listBody : LIMITS.body;
  const out = [...need(String(c.text || '').trim() || mediaOnly(c), m === 'none' ? 'Write the message or attach media.' : 'Write the message.'), ...need(String(c.text || '').length <= max, `Message is over ${max} characters.`)];
  if (m === 'quick' || m === 'list') out.push(...need(String(c.header || '').length <= LIMITS.header, `Header is over ${LIMITS.header} characters.`), ...need(String(c.footer || '').length <= LIMITS.footer, `Footer is over ${LIMITS.footer} characters.`));
  if (m === 'quick') {
    const b = ((c.buttons || []) as string[]).map((x) => x.trim()).filter(Boolean);
    out.push(...need(b.length, 'Add at least one button.'), ...need(!b.some((x) => x.length > LIMITS.button), `A button is over ${LIMITS.button} characters.`), ...need(!dup(b), 'Two buttons have the same text.'));
  }
  if (m === 'list') {
    const secs = listSections(c);
    const rows = secs.flatMap((s) => s.rows).filter((r) => r.title.trim() || r.desc.trim());
    out.push(
      ...need(String(c.listTitle || '').trim(), 'Add the text for the button that opens the list.'),
      ...need(String(c.listTitle || '').length <= LIMITS.listTitle, `The list button is over ${LIMITS.listTitle} characters.`),
      ...need(rows.length, 'Add at least one list option.'),
      ...need(rows.length <= LIMITS.listRows, `WhatsApp allows at most ${LIMITS.listRows} options across all sections.`),
      ...need(!rows.some((r) => !r.title.trim()), 'A list option has a description but no title.'),
      ...need(!rows.some((r) => r.title.length > LIMITS.listRow), `An option title is over ${LIMITS.listRow} characters.`),
      ...need(!rows.some((r) => r.desc.length > LIMITS.rowDesc), `An option description is over ${LIMITS.rowDesc} characters.`),
      ...need(!dup(rows.map((r) => r.title.trim())), 'Two list options have the same title.'),
      ...need(secs.length < 2 || !secs.some((s) => !s.title.trim()), 'Every section needs a title when there is more than one section.'),
      ...need(!secs.some((s) => s.title.length > LIMITS.sectionTitle), `A section title is over ${LIMITS.sectionTitle} characters.`),
    );
  }
  if (m === 'sheet') out.push(...need(c.sheet, 'Choose the Google Sheet the options come from.'), ...need(c.sheetRow, 'Say which row to read.'), ...need((c.sheetCols || []).length, 'Choose at least one column to show as an option.'));
  if (m === 'location') out.push(...need(String(c.locLabel ?? 'Send location').trim(), 'Add the text for the location button.'), ...need(String(c.locLabel || '').length <= LIMITS.button, `The location button is over ${LIMITS.button} characters.`));
  out.push(...need(!(c.attachments || []).some((a: any) => !a.url), 'An attachment has no link or file.'));
  return out;
};
const msgOutput = (c: C): Output => {
  if (c.useTemplate) return { vars: [], note: '' };
  if (c.useSaved) return { vars: [], note: 'The contact’s choice is saved by the “Wait for Response” step that follows.' };
  const m = replyMode(c);
  if (m === 'sheet') return { vars: [[`@results.${c.sheetResult || 'options'}`, 'the sheet row the options were read from']], note: 'A “Wait for Response” step is added after this to receive the choice.' };
  return { vars: [], note: m === 'location' ? 'A “Wait for Response” step is added after this to receive the location.' : m === 'none' ? 'To capture the reply, add a “Wait for Response” step after this.' : 'A “Wait for Response” step with one path per option is added after this.' };
};
const MSG_DEFAULTS = { text: '', buttons: [] as string[], buttonKind: 'quick', listTitle: 'Choose', header: '', footer: '', sections: [] as ListSection[], attachments: [], useTemplate: false, template: '', templateVars: [], useSaved: false, interactive: '', sheet: '', sheetTab: '', sheetRow: '', sheetCols: [] as string[], sheetShow: 'quick', sheetResult: 'options', locLabel: 'Send location' };
const RULES_ABOUT = ' Rules are checked from top to bottom and the first one that matches wins. Each rule sends the contact down a named path. Anything that matches no rule goes down “Other”.';

const defs: NodeDef[] = [
  /* ---------- Send ---------- */
  {
    type: 'send_msg', glific: 'send_msg', pick: 'Send the contact a message', title: 'Send Message', family: 'send', icon: 'MessageSquare', color: '#119656',
    about: 'Sends one WhatsApp message to the contact: text, media, or both. Make it interactive and it becomes a “Send Interactive Message” step. Use a template when the contact has not written in the last 24 hours.',
    fields: [{ key: 'text', kind: 'composer', label: 'Message', i18n: true, req: (c) => !mediaOnly(c) }],
    defaults: { ...MSG_DEFAULTS, simple: true }, // simple: started life as a plain message, so it never offers the Google Sheet options
    exits: one, summary: msgSummary, check: msgCheck, output: msgOutput,
  },
  {
    type: 'send_interactive_msg', glific: 'send_interactive_msg', pick: 'Send the contact an interactive message', title: 'Send Interactive Message', family: 'send', icon: 'ListChecks', color: '#0d9488',
    about: 'Sends a message the contact answers with a tap: up to 3 buttons, a list of up to 10 options, options read from a Google Sheet, or a request for their location. Write it here, or reuse one saved earlier.',
    fields: [{ key: 'text', kind: 'composer', label: 'Interactive message', i18n: true, req: true }],
    defaults: { ...MSG_DEFAULTS, buttons: [''] },
    exits: one, summary: msgSummary, check: msgCheck, output: msgOutput,
  },
  {
    type: 'send_broadcast', glific: 'send_broadcast', pick: 'Send a staff member a message', title: 'Notify Staff', family: 'send', icon: 'UserRoundCheck', color: '#65a30d',
    about: 'Sends a WhatsApp message to one or more staff members, for example to alert a field worker that a contact needs help. Staff usually need a template, because they may not have messaged the bot in the last 24 hours.',
    fields: [
      { key: 'contacts', kind: 'multi', source: 'staff', label: 'Who should get it', placeholder: 'Select staff members', req: true },
      { key: 'template', kind: 'select', source: 'templates', label: 'Template', create: 'template', req: (c) => !c.text, help: HSM_HELP },
      { key: 'text', kind: 'textarea', label: 'Message', i18n: true, req: (c) => !c.template, help: 'Only delivered if the staff member wrote to the bot in the last 24 hours.' },
      { key: 'attachments', kind: 'attachments', label: 'Attachments' },
    ],
    defaults: { contacts: [], text: '', attachments: [], template: '' },
    exits: one,
    summary: (c) => `To ${list(c.contacts) || 'nobody yet'}${c.template ? ` · ${c.template}` : ''}`,
    check: (c) => [...need(c.contacts?.length, 'Choose who should get it.'), ...need(c.template || c.text, 'Choose a template or write a message.')],
  },
  /* ---------- Wait ---------- */
  {
    type: 'wait_for_response', glific: 'wait_for_response', pick: 'Wait for the contact to respond', title: 'Wait for Response', family: 'wait', icon: 'MessageCircleQuestion', color: '#d97706',
    about: 'Pauses the flow until the contact replies, saves the reply, and decides where to go next based on what they said.' + RULES_ABOUT,
    fields: [
      { key: 'resultName', kind: 'text', label: 'Save the reply as', req: true, help: 'For example “consent” or “age”.' },
      { key: 'saveToContact', kind: 'check', label: 'Also save the reply on the contact’s profile' },
      { key: 'contactField', kind: 'combo', source: 'contactProps', add: true, label: 'Contact field to save it in', placeholder: 'Search contact fields, or type a new one', showIf: (c) => !!c.saveToContact, req: true },
      rules('Rules for the answer'),
      { key: 'timeout', kind: 'timeout', label: 'Move on if the contact does not reply' },
    ],
    defaults: { rules: [], resultName: 'result', saveToContact: false, contactField: '', timeoutOn: false, timeout: '5 minutes' },
    exits: routerExits,
    summary: (c) => `Save reply as ${c.resultName || 'result'}`,
    check: (c) => [...need(c.resultName, 'Name the reply.'), ...need(!c.saveToContact || c.contactField, 'Choose the contact field to save the reply in.'), ...ruleCheck(c)],
    output: resultOut('exactly what the contact typed'),
  },
  {
    type: 'wait_for_time', glific: 'wait_for_time', pick: 'Wait for time', title: 'Wait for Time', family: 'wait', icon: 'Clock', color: '#ca8a04',
    about: 'Pauses the flow for a fixed time, then carries on by itself. Useful to space out messages.',
    fields: [{ key: 'dhm', kind: 'dhm', label: 'How long to wait' }],
    defaults: { days: 0, hours: 0, minutes: 0 },
    exits: () => ['Completed'],
    summary: (c) => (+c.days || +c.hours || +c.minutes ? `${c.days || 0}d ${c.hours || 0}h ${c.minutes || 0}m` : 'No wait (0 minutes)'),
  },
  {
    type: 'wait_for_result', glific: 'wait_for_result', pick: 'Wait for result', title: 'Wait for Result', family: 'wait', icon: 'Hourglass', color: '#ea580c',
    about: 'Pauses the flow until another system sends an answer back (for example a slow AI call), or until the time below runs out. Put it right after the step that starts the slow work.',
    fields: [{ key: 'dhm', kind: 'dhm', label: 'Give up after', req: true }],
    defaults: { days: 0, hours: 0, minutes: 1 },
    exits: () => ['Completed'],
    summary: (c) => `Up to ${c.days || 0}d ${c.hours || 0}h ${c.minutes || 0}m`,
    output: () => ({ vars: [['@results.<name>', 'whatever the other system sent back, under the name it used']], note: 'The result name is chosen by the system that resumes the flow.' }),
  },
  /* ---------- Branch ---------- */
  {
    type: 'split_by_expression', glific: 'split_by_expression', pick: 'Split by a custom expression', title: 'Branch by Expression', family: 'branch', icon: 'Variable', color: '#6d28d9',
    about: 'Looks at any value (a variable or a small formula) and sends the contact down a different path depending on it. The contact is not asked anything.' + RULES_ABOUT,
    fields: [{ key: 'operand', kind: 'expr', label: 'Value to look at', req: true }, rules('Rules for the value'), { ...saveAs, label: 'Save the outcome as' }],
    defaults: { operand: '@input.text', rules: [] },
    exits: routerExits,
    summary: (c) => c.operand,
    check: (c) => [...need(c.operand, 'Choose the value to look at.'), ...ruleCheck(c)],
    output: (c) => (c.resultName ? resultOut('the value that was checked')(c) : { vars: [], note: 'Nothing is saved unless you name the outcome.' }),
  },
  {
    type: 'split_by_contact_field', glific: 'split_by_contact_field', pick: 'Split by a contact field', title: 'Branch by Contact Field', family: 'branch', icon: 'Contact', color: '#4f46e5',
    about: 'Checks something you already know about the contact (their language, village, age…) and sends them down a matching path.' + RULES_ABOUT,
    fields: [{ key: 'field', kind: 'select', source: 'contactProps', label: 'Contact field to check', req: true }, rules('Rules for the value'), { ...saveAs, label: 'Save the outcome as' }],
    defaults: { field: 'Name', rules: [] },
    exits: routerExits,
    summary: (c) => `Contact’s ${c.field}`,
    check: ruleCheck,
    output: (c) => (c.resultName ? resultOut('the field’s value')(c) : { vars: [], note: 'Nothing is saved unless you name the outcome.' }),
  },
  {
    type: 'split_by_run_result', glific: 'split_by_run_result', pick: 'Split by a result in the flow', title: 'Branch by Flow Result', family: 'branch', icon: 'GitBranch', color: '#2563eb',
    about: 'Looks at an answer saved earlier in this flow and sends the contact down a matching path.' + RULES_ABOUT,
    fields: [{ key: 'result', kind: 'select', source: 'results', label: 'Saved answer to check', req: true }, rules('Rules for the value'), { ...saveAs, label: 'Save the outcome as' }],
    defaults: { result: '', rules: [] },
    exits: routerExits,
    summary: (c) => (c.result ? `@results.${c.result}` : 'No result selected'),
    check: (c) => [...need(c.result, 'Choose the saved answer to check.'), ...ruleCheck(c)],
    output: (c) => (c.resultName ? resultOut('the value that was checked')(c) : { vars: [], note: 'Nothing is saved unless you name the outcome.' }),
  },
  {
    type: 'split_by_groups', glific: 'split_by_groups', pick: 'Split by collection Membership', title: 'Branch by Collection', family: 'branch', icon: 'Group', color: '#9333ea',
    about: 'Checks which collection the contact belongs to and gives each collection its own path. Contacts in none of them go down “Other”.',
    fields: [{ key: 'collections', kind: 'multi', source: 'collections', label: 'Collections to check', placeholder: 'Select collections', req: true }, { ...saveAs, label: 'Save the outcome as' }],
    defaults: { collections: [] },
    exits: (c) => [...(c.collections || []), 'Other'],
    summary: (c) => list(c.collections) || 'No collection',
    check: (c) => need(c.collections?.length, 'Select at least one collection.'),
  },
  {
    type: 'split_by_random', glific: 'split_by_random', pick: 'Split by random chance', title: 'Branch Randomly', family: 'branch', icon: 'Shuffle', color: '#c026d3',
    about: 'Splits contacts evenly and at random into groups. Useful for trying two versions of a message.',
    fields: [{ key: 'buckets', kind: 'buckets', label: 'Number of groups', req: true }, { ...saveAs, label: 'Save the group as' }],
    defaults: { buckets: ['Bucket 1', 'Bucket 2'] },
    exits: (c) => c.buckets || [],
    summary: (c) => `${(c.buckets || []).length} groups`,
    output: (c) => (c.resultName ? { vars: [[`@results.${c.resultName}.category`, 'the group the contact landed in']] } : { vars: [], note: 'Name the group to remember which one each contact got.' }),
  },
  {
    type: 'split_by_intent', glific: 'split_by_intent', pick: 'Split by intent', title: 'Branch by Intent', family: 'branch', icon: 'BrainCircuit', color: '#7c3aed',
    about: 'Sends the contact’s last reply to a classifier that works out what they meant (their “intent”), then branches on it.',
    fields: [
      { key: 'classifier', kind: 'select', source: 'classifiers', label: 'Classifier', req: true },
      { key: 'input', kind: 'expr', label: 'Text to classify', help: 'Usually the last reply, @input.text.' },
      rules('Rules for the intent'),
      { key: 'resultName', kind: 'text', label: 'Save the intent as' },
    ],
    defaults: { classifier: '', rules: [], resultName: 'intent', input: '@input.text' },
    exits: routerExits,
    summary: (c) => c.classifier || 'No classifier',
    check: (c) => need(c.classifier, 'Choose a classifier.'),
    output: resultOut('the text that was classified'),
  },
  /* ---------- Act: contact ---------- */
  {
    type: 'set_contact_field', glific: 'set_contact_field', pick: 'Update the contact', title: 'Update Contact', family: 'act', sub: 'Contact', icon: 'UserPen', color: '#0e7490',
    about: 'Saves something on the contact’s profile so it is remembered after this flow ends: their name, language, or any contact field.',
    fields: [
      { key: 'field', kind: 'combo', source: 'contactProps', add: true, label: 'What to update', placeholder: 'Search contact fields, or type a new one', req: true },
      { key: 'value', kind: 'expr', label: 'New name', showIf: (c) => c.field === 'Name', req: true },
      { key: 'value', kind: 'select', source: 'languages', label: 'Language', showIf: (c) => c.field === 'Language', req: true },
      { key: 'value', kind: 'select', options: ['WhatsApp', 'Web'], label: 'Channel', showIf: (c) => c.field === 'Channel', req: true },
      { key: 'value', kind: 'expr', label: 'New value', showIf: (c) => !['Name', 'Language', 'Channel'].includes(c.field), help: 'Leave empty to clear the field.' },
    ],
    defaults: { field: 'Name', value: '' },
    exits: one,
    summary: (c) => `${c.field} → ${c.value || '(empty)'}`,
    check: (c) => need(!['Name', 'Language', 'Channel'].includes(c.field) || c.value, 'Enter the new value.'),
    output: (c) => {
      const f = contactVar(c.field);
      return { vars: [[f, 'the saved value, available in every flow']], example: c.field === 'Name' ? 'Namaste @contact.name!' : `We noted: ${f}` };
    },
  },
  {
    type: 'set_contact_fields', glific: 'set_contact_fields', pick: 'Bulk update contact fields', title: 'Update Several Contact Fields', family: 'act', sub: 'Contact', icon: 'ClipboardPen', color: '#0284c7',
    about: 'Saves several things on the contact’s profile in one step.',
    fields: [{ key: 'rows', kind: 'table', label: 'Fields to update', req: true, columns: [{ key: 'field', label: 'Contact field', source: 'contactFields', add: true }, { key: 'value', label: 'New value' }], help: 'Leave a value empty to clear that field.' }],
    defaults: { rows: [{}] },
    exits: one,
    summary: (c) => (c.rows || []).filter((r: any) => r.field).map((r: any) => r.field).join(', ') || 'No fields',
    check: (c) => need((c.rows || []).some((r: any) => r.field), 'Choose at least one field.'),
    output: (c) => ({ vars: (c.rows || []).filter((r: any) => r.field).map((r: any) => [`@contact.fields.${r.field}`, 'available in every flow'] as [string, string]) }),
  },
  {
    type: 'add_contact_groups', glific: 'add_contact_groups', pick: 'Add the contact to a collection', title: 'Add to Collection', family: 'act', sub: 'Contact', icon: 'UserPlus', color: '#0891b2',
    about: 'Adds the contact to one or more collections, so you can message or report on them as a group later.',
    fields: [{ key: 'collections', kind: 'multi', source: 'collections', add: true, label: 'Collections', placeholder: 'Search collections, or type a new name', req: true }],
    defaults: { collections: [] },
    exits: one,
    summary: (c) => list(c.collections) || 'No collection',
    check: (c) => need(c.collections?.length, 'Choose a collection.'),
  },
  {
    type: 'remove_contact_groups', glific: 'remove_contact_groups', pick: 'Remove the contact from a collection', title: 'Remove from Collection', family: 'act', sub: 'Contact', icon: 'UserMinus', color: '#64748b',
    about: 'Takes the contact out of one or more collections, or out of all of them (for example when they opt out).',
    fields: [
      { key: 'all', kind: 'check', label: 'Remove from all collections' },
      { key: 'collections', kind: 'multi', source: 'collections', label: 'Collections', showIf: (c) => !c.all, req: true },
    ],
    defaults: { collections: [], all: false },
    exits: one,
    summary: (c) => (c.all ? 'All collections' : list(c.collections) || 'No collection'),
    check: (c) => need(c.all || c.collections?.length, 'Choose a collection.'),
  },
  {
    type: 'set_contact_profile', glific: 'set_contact_profile', pick: 'Manage profile', title: 'Manage Profile', family: 'act', sub: 'Contact', icon: 'Users', color: '#475569',
    about: 'Lets several people share one phone number, each with their own profile (for example a parent and two children). Create a profile, switch to one, or deactivate one.',
    fields: [
      { key: 'action', kind: 'select', options: ['Create Profile', 'Switch Profile', 'Deactivate Profile'], label: 'What to do', req: true },
      { key: 'name', kind: 'expr', label: 'Profile name', showIf: (c) => c.action !== 'Deactivate Profile', req: true },
      { key: 'ptype', kind: 'expr', label: 'Profile type', showIf: (c) => c.action === 'Create Profile', help: 'For example “student” or “parent”.' },
    ],
    defaults: { action: 'Create Profile', name: '', ptype: '' },
    exits: ok,
    summary: (c) => `${c.action}${c.name ? `: ${c.name}` : ''}`,
    check: (c) => need(c.action === 'Deactivate Profile' || c.name, 'Enter the profile name.'),
    output: () => ({ vars: [['@contact.active_profile_name', 'the profile now in use'], ['@contact.list_profiles', 'all profiles on this number']] }),
  },
  {
    type: 'set_wa_group_field', glific: 'set_wa_group_field', pick: 'Update the WhatsApp group', title: 'Update WhatsApp Group', family: 'act', sub: 'Contact', icon: 'MessagesSquare', color: '#0f766e',
    about: 'Saves a value on a WhatsApp group (not a single contact), for flows that run in groups.',
    fields: [{ key: 'field', kind: 'select', source: 'waGroupFields', label: 'Group field', req: true }, { key: 'value', kind: 'expr', label: 'New value' }],
    defaults: { field: '', value: '' },
    exits: one,
    summary: (c) => `${c.field || 'No field'} → ${c.value || '(empty)'}`,
    check: (c) => need(c.field, 'Choose a group field.'),
    output: (c) => ({ vars: [[`@wa_group.fields.${c.field || '<field>'}`, 'the saved group value']] }),
  },
  /* ---------- Act: track response ---------- */
  {
    type: 'set_run_result', glific: 'set_run_result', pick: 'Save a result for this flow', title: 'Save a Flow Variable', family: 'act', sub: 'Flow variables', icon: 'Save', color: '#be185d',
    about: 'Stores a value under a name for the rest of this flow (a “flow variable”). Unlike a contact field, it is forgotten when the flow ends.',
    fields: [
      { key: 'name', kind: 'combo', source: 'results', add: true, label: 'Variable name', req: true, placeholder: 'Search flow variables, or type a new one, e.g. score' },
      { key: 'value', kind: 'expr', label: 'Value', help: 'Leave empty to clear it.' },
      { key: 'category', kind: 'text', label: 'Category', help: 'A label for the value, e.g. “Young adult”.' },
    ],
    defaults: { name: '', value: '', category: '' },
    exits: one,
    summary: (c) => `${c.name || 'unnamed'} = ${c.value || '(empty)'}`,
    check: (c) => need(c.name, 'Name the variable.'),
    output: (c) => ({ vars: [[`@results.${c.name || '<name>'}`, 'the value'], [`@results.${c.name || '<name>'}.category`, 'its category']], example: `Your score is @results.${c.name || 'score'}.` }),
  },
  {
    type: 'set_run_results', glific: 'set_run_results', pick: 'Save multiple results', title: 'Save Several Flow Variables', family: 'act', sub: 'Flow variables', icon: 'SaveAll', color: '#9d174d',
    about: 'Stores several named values for the rest of this flow in one step.',
    fields: [{ key: 'rows', kind: 'table', label: 'Variables', req: true, columns: [{ key: 'name', label: 'Name', source: 'results', add: true }, { key: 'value', label: 'Value' }, { key: 'category', label: 'Category (optional)' }] }],
    defaults: { rows: [{}] },
    exits: one,
    summary: (c) => (c.rows || []).filter((r: any) => r.name).map((r: any) => r.name).join(', ') || 'No variables',
    check: (c) => need((c.rows || []).some((r: any) => r.name), 'Add at least one variable.'),
    output: (c) => ({ vars: (c.rows || []).filter((r: any) => r.name).map((r: any) => [`@results.${r.name}`, 'the value'] as [string, string]) }),
  },
  /* ---------- Act: integrations ---------- */
  {
    type: 'link_google_sheet', glific: 'link_google_sheet', pick: 'Link Google sheet', title: 'Google Sheet', family: 'act', sub: 'Integrations', icon: 'Sheet', color: '#15803d',
    about: 'Reads one row from a Google Sheet (for example today’s content) or writes a row to it (for example a new registration). The sheet must first be added under Google Sheets in Glific.',
    fields: [
      { key: 'action', kind: 'select', options: ['Read a row', 'Write a row'], label: 'What do you want to do?', req: true },
      { key: 'sheet', kind: 'select', source: 'sheets', label: 'Sheet', req: true },
      // reading
      { key: 'row', kind: 'expr', label: 'Find the row whose first column is', req: true, showIf: (c) => c.action === 'Read a row', placeholder: 'e.g. @results.week or 2026-11-19', help: 'Glific finds this value in the first column and reads that row.' },
      { key: 'resultName', kind: 'text', label: 'Save the row as', req: true, showIf: (c) => c.action === 'Read a row' },
      // writing
      { key: 'tab', kind: 'sheetTab', label: 'Tab (subsheet)', req: true, showIf: (c) => c.action === 'Write a row' },
      { key: 'mode', kind: 'select', options: ['Add a new row at the bottom', 'Overwrite starting at a cell'], label: 'Where to write', req: true, showIf: (c) => c.action === 'Write a row' },
      { key: 'cell', kind: 'text', label: 'Starting cell', placeholder: 'A2', req: true, showIf: (c) => c.action === 'Write a row' && c.mode === 'Overwrite starting at a cell' },
      { key: 'cells', kind: 'sheetCells', label: 'What to write in each column', req: true, showIf: (c) => c.action === 'Write a row' },
    ],
    defaults: { action: 'Read a row', sheet: '', row: '', resultName: 'sheet', tab: '', mode: 'Add a new row at the bottom', cell: 'A2', cells: {} },
    exits: ok,
    summary: (c) => `${c.action === 'Read a row' ? 'Read from' : 'Write to'} ${c.sheet || '(no sheet)'}`,
    check: (c) => [
      ...need(c.sheet, 'Choose a sheet.'),
      ...(c.action === 'Read a row' ? [...need(c.row, 'Say which row to read.'), ...need(c.resultName, 'Name the row.')] : [...need(c.tab, 'Choose the tab.'), ...need(Object.values(c.cells || {}).some(Boolean), 'Fill in at least one column.')]),
    ],
    output: (c, assets) => {
      if (c.action !== 'Read a row') return { vars: [], note: 'Writing does not save anything in the flow. Use the Success and Failure paths to react if the write did not work.' };
      const n = c.resultName || 'sheet';
      const cols: string[] = assets.sheets.find((s: any) => s.name === c.sheet)?.tabs[0].columns || ['column_title'];
      return { vars: cols.map((col) => [`@results.${n}.${col}`, `the “${col}” column of that row`] as [string, string]), example: `@results.${n}.${cols[1] || cols[0]}`, note: 'Column titles become variable names: lower case, spaces replaced by _.' };
    },
  },
  {
    type: 'call_webhook', glific: 'call_webhook', pick: 'Call a webhook', title: 'Call a Webhook', family: 'act', sub: 'Integrations', icon: 'Webhook', color: '#b45309',
    about: 'Calls another system over the internet and brings its answer back into the flow. Use GET to fetch something, POST to send something, or FUNCTION to run one of Glific’s built-in functions (each of those also has its own step).',
    fields: [
      { key: 'method', kind: 'select', options: ['POST', 'GET', 'FUNCTION'], label: 'Method', req: true },
      { key: 'url', kind: 'select', source: 'functions', label: 'Function', req: true, showIf: (c) => c.method === 'FUNCTION', help: 'Choosing a function fills in the body below with the values it needs.' },
      { key: 'url', kind: 'expr', label: 'URL', placeholder: 'https://', req: true, showIf: (c) => c.method !== 'FUNCTION' },
      { key: 'resultName', kind: 'text', label: 'Save the answer as', req: true },
      { key: 'body', kind: 'json', label: 'Body (what is sent)', showIf: (c) => c.method !== 'GET', help: '@contact and @results send everything known so far.' },
      { key: 'headers', kind: 'kv', label: 'Headers', help: 'For example an API key.' },
    ],
    defaults: { method: 'POST', url: '', resultName: 'webhook', headers: [{ k: 'Accept', v: 'application/json' }], body: '{\n  "contact": "@contact",\n  "results": "@results",\n  "custom_key": "custom_value"\n}' },
    exits: ok,
    summary: (c) => `${c.method} ${c.url || '(not set)'}`,
    onChange: (_c, patch) => {
      const f = FUNCTIONS.find((x) => x.fn === patch.url);
      return f ? { ...patch, body: JSON.stringify(Object.fromEntries(f.params.map((p) => [p.key, p.def])), null, 2) } : patch;
    },
    check: (c) => {
      const out = [...need(c.url, c.method === 'FUNCTION' ? 'Choose a function.' : 'Enter the URL.'), ...need(c.resultName, 'Name the answer.')];
      if (c.method !== 'GET') try { JSON.parse(c.body || '{}'); } catch { out.push('The body is not valid JSON (often a missing comma or quote).'); }
      return out;
    },
    output: (c) => {
      const n = c.resultName || 'webhook';
      const f = c.method === 'FUNCTION' && FUNCTIONS.find((x) => x.fn === c.url);
      return f
        ? { vars: f.outputs.map(([k, d]) => [`@results.${n}.${k}`, d] as [string, string]), example: `@results.${n}.${f.outputs[0][0]}` }
        : { vars: [[`@results.${n}.<key>`, 'any value in the JSON the other system sends back'], [`@results.${n}.category`, '“Success” or “Failure”']], example: `Stock left: @results.${n}.stock_level`, note: 'If the reply is { "product": "Solar kit", "stock_level": 32 } you get @results.' + n + '.product and @results.' + n + '.stock_level.' };
    },
  },
  ...FUNCTIONS.map((f): NodeDef => ({
    type: `fn_${f.fn}`, glific: 'call_webhook', fn: f.fn, pick: `Call a webhook function ${f.fn}`, title: f.title, family: 'act', sub: 'AI and built-in functions', icon: f.icon, color: f.color,
    about: f.about + ` (Built-in function “${f.fn}”.)`,
    fields: [
      ...f.params.map((p): Field => ({ key: `p_${p.key}`, kind: p.pick || 'expr', label: p.label, help: p.help, req: !p.opt })),
      { key: 'resultName', kind: 'text', label: 'Save the answer as', req: true },
    ],
    defaults: { ...Object.fromEntries(f.params.map((p) => [`p_${p.key}`, p.def])), resultName: f.fn.split(/[_-]/)[0] === 'parse' ? 'answer' : f.fn.split(/[_-]/)[0] },
    exits: ok,
    summary: (c) => clip(c[`p_${f.params[0].key}`], 60) || f.fn,
    check: (c) => [...f.params.filter((p) => !p.opt && !c[`p_${p.key}`]).map((p) => `${p.label} is missing.`), ...need(c.resultName, 'Name the answer.')],
    output: (c) => ({ vars: f.outputs.map(([k, d]) => [`@results.${c.resultName || 'result'}.${k}`, d] as [string, string]), example: `@results.${c.resultName || 'result'}.${f.outputs[0][0]}` }),
  })),
  {
    type: 'open_ticket', glific: 'open_ticket', pick: 'Open a ticket with a human agent', title: 'Open a Support Ticket', family: 'act', sub: 'Ask for help', icon: 'Ticket', color: '#dc2626',
    about: 'Hands the conversation to a person by opening a ticket your team can see and answer.',
    fields: [
      { key: 'topic', kind: 'select', source: 'topics', label: 'Topic', req: true },
      { key: 'assignee', kind: 'select', source: 'staff', label: 'Assign to' },
      { key: 'body', kind: 'textarea', label: 'What the team should know', help: '@results sends every answer collected so far.' },
    ],
    defaults: { topic: '', assignee: '', body: '@results' },
    exits: ok,
    summary: (c) => `${c.topic || 'No topic'}${c.assignee ? ` → ${c.assignee}` : ''}`,
    check: (c) => need(c.topic, 'Choose a topic.'),
  },
  /* ---------- Act: flow ---------- */
  {
    type: 'enter_flow', glific: 'enter_flow', pick: 'Enter another flow', title: 'Enter Another Flow', family: 'act', sub: 'Flow', icon: 'CornerDownRight', color: '#a21caf',
    about: 'Runs another flow for this contact, then comes back here when it finishes (“Complete”) or if it times out (“Expired”).',
    fields: [{ key: 'flow', kind: 'select', source: 'flows', label: 'Flow to run', req: true }],
    defaults: { flow: '' },
    exits: () => ['Complete', 'Expired'],
    summary: (c) => c.flow || 'No flow selected',
    check: (c) => need(c.flow, 'Choose a flow.'),
    output: () => ({ vars: [['@child.results.<name>', 'an answer saved inside the other flow']], note: 'Contact fields updated in the other flow are available as usual.' }),
  },
  {
    type: 'start_session', glific: 'start_session', pick: 'Start somebody else in a flow', title: 'Start Someone Else in a Flow', family: 'act', sub: 'Flow', icon: 'Send', color: '#86198f',
    about: 'Starts a flow for other people (staff or a collection) while this contact carries on here.',
    fields: [
      { key: 'recipients', kind: 'multi', source: 'recipients', label: 'Who should be started', req: true },
      { key: 'flow', kind: 'select', source: 'flows', label: 'Flow to start', req: true },
      { key: 'skip', kind: 'check', label: 'Skip people who are already in a flow' },
    ],
    defaults: { recipients: [], flow: '', skip: false },
    exits: one,
    summary: (c) => `${list(c.recipients) || 'Nobody'} → ${c.flow || 'no flow'}`,
    check: (c) => [...need(c.recipients?.length, 'Choose who to start.'), ...need(c.flow, 'Choose a flow.')],
  },
];

// optional extras that sit in the collapsed “More options” section of the step editor
const ADV: Record<string, string[]> = { wait_for_response: ['saveToContact', 'contactField'], split_by_intent: ['input', 'resultName'], set_run_result: ['category'], call_webhook: ['headers'], open_ticket: ['assignee'], start_session: ['skip'], send_broadcast: ['attachments'] };
for (const d of defs) for (const f of d.fields) if (ADV[d.type]?.includes(f.key) || (d.family === 'branch' && f.key === 'resultName')) f.adv = true;

export const DEFS: Record<string, NodeDef> = Object.fromEntries(defs.map((d) => [d.type, d]));
/** The steps people most often add next, offered at the top of the step menu and under a saved step. */
const NEXT_BY_FAMILY: Record<string, string[]> = { send: ['wait_for_response', 'send_msg', 'wait_for_time'], wait: ['split_by_run_result', 'send_msg', 'set_contact_field'], branch: ['send_msg', 'set_contact_field', 'enter_flow'], act: ['send_msg', 'wait_for_response'] };
const NEXT: Record<string, string[]> = { wait_for_response: ['send_msg', 'set_contact_field', 'split_by_run_result'], wait_for_time: ['send_msg', 'split_by_contact_field'], call_webhook: ['split_by_run_result', 'send_msg'], link_google_sheet: ['send_msg', 'split_by_run_result'], send_interactive_msg: ['wait_for_response'], set_contact_field: ['send_msg', 'add_contact_groups', 'enter_flow'] };
export const nextSteps = (type?: string | null): string[] => (type && defs.some((d) => d.type === type) ? NEXT[type] || NEXT_BY_FAMILY[defs.find((d) => d.type === type)!.family] || [] : []);
/** Documentation page for one step. Every step opens the docs home until the per-step pages are mapped here. */
export const docsUrl = (_type: string) => DOCS_URL;
export const DEF_LIST = defs;
export const nodeColor = (type: string) => DEFS[type]?.color || '#777';
export const isRouter = (type: string) => DEFS[type].fields.some((f) => f.kind === 'rules') || ['split_by_random', 'split_by_groups'].includes(type);
export const isReq = (f: Field, c: C) => (typeof f.req === 'function' ? f.req(c) : !!f.req);
export const titleCase = (s: string) => s.trim().replace(/\S+/g, (w) => w[0].toUpperCase() + w.slice(1).toLowerCase());
