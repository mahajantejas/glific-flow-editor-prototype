// What a WhatsApp (HSM) template may contain, and the checks run before it is submitted.
// No React and no store in here, so the rules can be tested and ported on their own.
import i18next from 'i18next';
import type { Template, TplButton, TplCategory, TplEvent, TplLang, TplPart, WaForm } from '../api/types';
import { LIMITS } from './StepRegistry';

export const CATEGORIES: TplCategory[] = ['Utility', 'Marketing', 'Authentication'];

export const varCount = (body: string) => Math.max(0, ...[...body.matchAll(/\{\{(\d+)\}\}/g)].map((m) => +m[1]));
export const fillVars = (body: string, vals: string[], fallback: string[]) => body.replace(/\{\{(\d+)\}\}/g, (_m, i) => vals[+i - 1] || fallback[+i - 1] || `{{${i}}}`);
const varSet = (body: string) => [...new Set([...body.matchAll(/\{\{(\d+)\}\}/g)].map((m) => +m[1]))].sort((a, b) => a - b).join(',');

/** WhatsApp fixes the wording of a one-time code message. Only the options around it can be chosen. */
export const AUTH_BODY = '{{1}} is your verification code.';
export const AUTH_SECURITY = ' For your security, do not share this code.';
export const authBody = (securityLine?: boolean) => AUTH_BODY + (securityLine ? AUTH_SECURITY : '');
export const authFooter = (minutes: number) => (minutes > 0 ? `This code expires in ${minutes} minutes.` : '');
export const authMinutes = (footer?: string) => +(/(\d+) minutes/.exec(footer || '')?.[1] || 0);

export const blankTemplate = (p: Partial<Template> = {}): Template => ({ name: '', category: 'Utility', language: 'English', status: 'Pending', body: '', buttons: [], samples: [], langs: [], allowCategoryChange: true, ...p });

/** The one kind of button a template has. WhatsApp forms and one-time codes cannot be mixed with the others. */
export type ButtonMode = 'none' | 'quick' | 'cta' | 'form' | 'copy';
export const buttonMode = (t: Pick<Template, 'buttons'>): ButtonMode => {
  const k = t.buttons[0]?.kind;
  return !k ? 'none' : k === 'quick' ? 'quick' : k === 'form' ? 'form' : k === 'copy' ? 'copy' : 'cta';
};
export const firstButtons = (mode: ButtonMode, forms: WaForm[] = []): TplButton[] =>
  mode === 'none' ? []
  : mode === 'quick' ? [{ kind: 'quick', text: '' }]
  : mode === 'cta' ? [{ kind: 'url', text: '', value: 'https://' }]
  : mode === 'form' ? [{ kind: 'form', text: '', value: forms.find((f) => f.status === 'Published')?.name || '' }]
  : [{ kind: 'copy', text: 'Copy code' }];

/** The kind of template, as people ask for it: "a quick reply template", "a form template". */
export type TplType = 'text' | 'media' | 'quick' | 'cta' | 'form' | 'code';
export const TYPE_LABEL: Record<TplType, string> = {
  text: i18next.t('Text only'), media: i18next.t('Image, video or document'), quick: i18next.t('Quick replies'), cta: i18next.t('Link or phone call'), form: i18next.t('WhatsApp form'), code: i18next.t('One-time code'),
};
export const typeOf = (t: Pick<Template, 'buttons' | 'header'>): TplType => {
  const m = buttonMode(t);
  return m === 'copy' ? 'code' : m !== 'none' ? m : t.header && t.header.kind !== 'Text' ? 'media' : 'text';
};
/** Short labels saying what is in a template, for a row in a list. */
export const kindsOf = (t: Pick<Template, 'header' | 'buttons' | 'body'>): string[] => {
  const n = varCount(t.body);
  return [
    t.header && t.header.kind !== 'Text' ? t.header.kind : '',
    t.buttons.some((b) => b.kind === 'quick') ? i18next.t('Quick replies') : '',
    t.buttons.some((b) => b.kind === 'url') ? i18next.t('Link') : '',
    t.buttons.some((b) => b.kind === 'phone') ? i18next.t('Phone') : '',
    t.buttons.some((b) => b.kind === 'form') ? i18next.t('WhatsApp form') : '',
    t.buttons.some((b) => b.kind === 'copy') ? i18next.t('Copy code') : '',
    n ? (n > 1 ? i18next.t('{{n}} variables', { n }) : i18next.t('{{n}} variable', { n })) : '',
  ].filter(Boolean);
};

export type TplProblem = { part: TplPart | 'name'; text: string };
/** Everything that would get the template refused, found before it is sent. */
export function problemsOf(t: Template, existing: string[], editing: boolean, forms: WaForm[] = []): TplProblem[] {
  const out: TplProblem[] = [];
  const add = (part: TplProblem['part'], text: string) => out.push({ part, text });
  const auth = t.category === 'Authentication';
  if (!/^[a-z0-9_]+$/.test(t.name)) add('name', i18next.t('Name: use lower-case letters, numbers and underscores only.'));
  else if (!editing && existing.includes(t.name)) add('name', i18next.t('Name: a template with this name already exists.'));
  if (!t.body.trim()) add('body', i18next.t('Body: write the message.'));
  if (t.body.length > LIMITS.body) add('body', i18next.t('Body: over {{max}} characters.', { max: LIMITS.body }));
  const n = varCount(t.body);
  for (let i = 1; i <= n; i++) if (!t.body.includes(`{{${i}}}`)) add('body', i18next.t('Variables must be numbered in order: {{variable}} is missing.', { variable: `{{${i}}}` }));
  if (!auth && (/^\s*\{\{\d+\}\}/.test(t.body) || /\{\{\d+\}\}\s*$/.test(t.body))) add('body', i18next.t('Body: a variable cannot be the very first or last thing in the message.'));
  for (let i = 0; i < n; i++) if (!t.samples[i]) add('samples', i18next.t('Give an example value for {{variable}}. WhatsApp reviewers need it.', { variable: `{{${i + 1}}}` }));
  if (t.header?.kind === 'Text' && !t.header.text) add('header', i18next.t('Title: write the title or remove it.'));
  if (t.header && t.header.kind !== 'Text' && !/^https:\/\/\S+\.\S+/.test(t.header.sample || '')) add('header', i18next.t('Attachment: add a link to an example {{kind}}. WhatsApp reviewers need to see one.', { kind: t.header.kind.toLowerCase() }));
  if ((t.footer || '').length > LIMITS.footer) add('footer', i18next.t('Footer: over {{max}} characters.', { max: LIMITS.footer }));
  for (const b of t.buttons) {
    if (!b.text) add('buttons', i18next.t('A button has no label.'));
    if (b.text.length > LIMITS.tplButton) add('buttons', i18next.t('Button “{{label}}”: over {{max}} characters.', { label: b.text, max: LIMITS.tplButton }));
    if (b.kind === 'url' && !/^https:\/\/\S+\.\S+/.test(b.value || '')) add('buttons', i18next.t('Button “{{label}}”: the link must start with https://', { label: b.text }));
    if (b.kind === 'url' && /\{\{/.test(b.value || '') && !/^[^{]+\{\{1\}\}$/.test(b.value || '')) add('buttons', i18next.t('Button “{{label}}”: a link can have one variable, {{variable}}, and only at the very end.', { label: b.text, variable: '{{1}}' }));
    if (b.kind === 'url' && /\{\{1\}\}$/.test(b.value || '') && !b.sample) add('buttons', i18next.t('Button “{{label}}”: give an example of what replaces {{variable}} in the link.', { label: b.text, variable: '{{1}}' }));
    if (b.kind === 'phone' && !/^\+\d[\d\s]{7,}$/.test(b.value || '')) add('buttons', i18next.t('Button “{{label}}”: enter the phone number with country code, e.g. +91 98765 43210.', { label: b.text }));
    if (b.kind === 'form') {
      const f = forms.find((x) => x.name === b.value);
      if (!f) add('buttons', i18next.t('Choose the WhatsApp form the button opens.'));
      else if (f.status !== 'Published') add('buttons', i18next.t('The form “{{name}}” is still a draft. Publish it first.', { name: f.name }));
    }
  }
  const labels = t.buttons.map((b) => b.text.trim().toLowerCase()).filter(Boolean);
  if (new Set(labels).size !== labels.length) add('buttons', i18next.t('Two buttons have the same label.'));
  const mode = buttonMode(t);
  const group = (b: TplButton) => (b.kind === 'url' || b.kind === 'phone' ? 'cta' : b.kind);
  if (new Set(t.buttons.map(group)).size > 1) add('buttons', i18next.t('Use one kind of button in a template.'));
  if (mode === 'cta' && (t.buttons.filter((b) => b.kind === 'url').length > 1 || t.buttons.filter((b) => b.kind === 'phone').length > 1)) add('buttons', i18next.t('One link and one phone number at most.'));
  if (auth && mode !== 'copy') add('buttons', i18next.t('A one-time code message has a “Copy code” button and no others.'));
  if (!auth && mode === 'copy') add('buttons', i18next.t('Only Authentication templates can have a “Copy code” button.'));
  if (auth && t.header) add('header', i18next.t('A one-time code message cannot have an attachment or a title.'));
  return out.filter((p, i) => out.findIndex((x) => x.text === p.text) === i);
}

const content = (t: Template) => JSON.stringify([t.category, t.header || null, t.body, t.footer || '', t.buttons, t.samples.slice(0, varCount(t.body)), !!t.securityLine]);
/** Whether anything WhatsApp reviews is different between the two. */
export const contentChanged = (a: Template, b: Template) => content(a) !== content(b);

/** The template as it reads in one of its extra languages. */
export const inLang = (t: Template, l?: TplLang): Template => (!l ? t : {
  ...t,
  body: l.body,
  header: t.header?.kind === 'Text' ? { ...t.header, text: l.header || t.header.text } : t.header,
  footer: t.footer ? l.footer || t.footer : t.footer,
  buttons: t.buttons.map((b, i) => ({ ...b, text: l.buttons?.[i] || b.text })),
});
/** A fresh translation of `t` to fill in. Authentication wording is WhatsApp's own in every language. */
export const blankLang = (t: Template, lang = ''): TplLang => ({ lang, body: t.category === 'Authentication' ? t.body : '', header: '', footer: '', buttons: t.buttons.map((b) => (t.category === 'Authentication' ? b.text : '')), status: 'Pending' });
/** Which parts of the original have wording to translate. */
export const partsToTranslate = (t: Template) => ({ header: t.header?.kind === 'Text', body: t.category !== 'Authentication', footer: !!t.footer && t.category !== 'Authentication', buttons: t.category === 'Authentication' ? [] : t.buttons });

export function langProblems(t: Template, l: TplLang): string[] {
  const out: string[] = [];
  const need = partsToTranslate(t);
  if (!l.lang) out.push(i18next.t('Choose the language.'));
  if (need.header && !(l.header || '').trim()) out.push(i18next.t('Translate the title.'));
  if ((l.header || '').length > LIMITS.header) out.push(i18next.t('Title: over {{max}} characters.', { max: LIMITS.header }));
  if (!l.body.trim()) out.push(i18next.t('Translate the body.'));
  else if (varSet(l.body) !== varSet(t.body)) out.push(varCount(t.body) ? i18next.t('Keep the same variables as the original: {{list}}', { list: Array.from({ length: varCount(t.body) }, (_, i) => `{{${i + 1}}}`).join(' ') }) : i18next.t('The original has no variables, so the translation cannot have any.'));
  if (l.body.length > LIMITS.body) out.push(i18next.t('Body: over {{max}} characters.', { max: LIMITS.body }));
  if (need.body && (/^\s*\{\{\d+\}\}/.test(l.body) || /\{\{\d+\}\}\s*$/.test(l.body))) out.push(i18next.t('Body: a variable cannot be the very first or last thing in the message.'));
  if (need.footer && !(l.footer || '').trim()) out.push(i18next.t('Translate the footer.'));
  if ((l.footer || '').length > LIMITS.footer) out.push(i18next.t('Footer: over {{max}} characters.', { max: LIMITS.footer }));
  need.buttons.forEach((b, i) => {
    const v = (l.buttons?.[i] || '').trim();
    if (!v) out.push(i18next.t('Translate the button “{{label}}”.', { label: b.text }));
    else if (v.length > LIMITS.tplButton) out.push(i18next.t('Button “{{label}}”: over {{max}} characters.', { label: v, max: LIMITS.tplButton }));
  });
  return out;
}

/** Why a template needs someone to look at it, or '' when it does not. */
export function attentionOf(t: Template): string {
  if (t.status === 'Deleted') return '';
  if (t.status === 'Rejected') return i18next.t('Rejected by WhatsApp');
  if (t.status === 'Failed') return i18next.t('Submission failed');
  if (t.categoryChange && !t.categoryChange.accepted) return i18next.t('Category changed to {{category}}', { category: t.category });
  const bad = t.langs.filter((l) => l.status === 'Rejected' || l.status === 'Failed');
  if (bad.length) return i18next.t('{{language}} was rejected', { language: bad.map((l) => l.lang).join(', ') });
  return '';
}

/** What happened to the template, oldest first. Older templates have no log, so one is made from their dates. */
export function historyOf(t: Template): TplEvent[] {
  if (t.history?.length) return t.history;
  const out: TplEvent[] = [];
  if (t.submittedAt) out.push({ at: t.submittedAt, text: i18next.t('Submitted to WhatsApp as {{category}}', { category: t.categoryChange?.from || t.category }) });
  if (t.status === 'Failed' && t.submittedAt) out.push({ at: t.submittedAt + 60000, text: i18next.t('Submission failed') });
  if (t.decidedAt && t.status !== 'Pending' && t.status !== 'Failed') out.push({ at: t.decidedAt, text: t.status === 'Approved' ? i18next.t('Approved by WhatsApp') : t.status === 'Rejected' ? i18next.t('Rejected by WhatsApp') : i18next.t('Deleted') });
  if (t.categoryChange) out.push({ at: t.categoryChange.at, text: i18next.t('WhatsApp changed the category from {{from}} to {{to}}', { from: t.categoryChange.from, to: t.category }) });
  return out.sort((a, b) => a.at - b.at);
}
export const logged = (t: Template, text: string): TplEvent[] => [...historyOf(t), { at: Date.now(), text }];

/** A free name for a copy: weekly_reminder → weekly_reminder_v2. */
export function copyName(name: string, existing: string[]): string {
  const base = name.replace(/_v\d+$/, '');
  for (let i = 2; ; i++) if (!existing.includes(`${base}_v${i}`)) return `${base}_v${i}`;
}
