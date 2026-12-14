import '../i18n/config';
import { describe, expect, it } from 'vitest';
import type { Template, WaForm } from '../api/types';
import { attentionOf, authBody, blankLang, blankTemplate, buttonMode, contentChanged, copyName, firstButtons, historyOf, inLang, langProblems, problemsOf, typeOf } from './Templates';

const forms: WaForm[] = [{ name: 'Booking', status: 'Published', about: '' }, { name: 'Survey', status: 'Draft', about: '' }];
const good = (p: Partial<Template> = {}): Template => blankTemplate({ name: 'session_reminder', body: 'Hi {{1}}, your session is on {{2}}. See you there.', samples: ['Asha', 'Friday'], ...p });
const texts = (t: Template, editing = false) => problemsOf(t, ['taken'], editing, forms).map((p) => p.text);

describe('applying for a template', () => {
  it('passes a plain template with examples', () => expect(texts(good())).toEqual([]));
  it('refuses a name that is taken, unless it is the one being fixed', () => {
    expect(texts(good({ name: 'taken' }))).toHaveLength(1);
    expect(texts(good({ name: 'taken' }), true)).toEqual([]);
  });
  it('refuses a variable at the very start or end, a gap in the numbers and a missing example', () => {
    expect(texts(good({ body: 'Your session is on {{1}}', samples: ['Friday'] }))).toHaveLength(1);
    expect(texts(good({ body: 'Hi {{1}}, see you on {{3}} then.', samples: ['a', 'b', 'c'] }))).toHaveLength(1);
    expect(problemsOf(good({ samples: ['Asha'] }), [], false)[0].part).toBe('samples');
  });
  it('asks for an example file when the header is media', () => {
    expect(texts(good({ header: { kind: 'Image' } }))).toHaveLength(1);
    expect(texts(good({ header: { kind: 'Image', sample: 'https://example.org/a.jpg' } }))).toEqual([]);
  });
});

describe('every kind of template', () => {
  it('names the kind from its buttons and header', () => {
    expect(typeOf(good())).toBe('text');
    expect(typeOf(good({ header: { kind: 'Video' } }))).toBe('media');
    expect(typeOf(good({ buttons: firstButtons('quick') }))).toBe('quick');
    expect(typeOf(good({ buttons: firstButtons('cta') }))).toBe('cta');
    expect(typeOf(good({ buttons: firstButtons('form', forms) }))).toBe('form');
    expect(typeOf(good({ buttons: firstButtons('copy') }))).toBe('code');
  });
  it('quick replies need labels that differ', () => {
    expect(texts(good({ buttons: [{ kind: 'quick', text: 'Yes' }, { kind: 'quick', text: 'yes' }] }))).toHaveLength(1);
    expect(texts(good({ buttons: [{ kind: 'quick', text: 'Yes' }, { kind: 'quick', text: 'No' }] }))).toEqual([]);
  });
  it('a link may end in one variable and then needs an example; one link and one phone number at most', () => {
    const url = (value: string, sample?: string) => good({ buttons: [{ kind: 'url', text: 'Open', value, sample }] });
    expect(texts(url('https://example.org/faq'))).toEqual([]);
    expect(texts(url('http://example.org'))).toHaveLength(1);
    expect(texts(url('https://example.org/{{1}}'))).toHaveLength(1);
    expect(texts(url('https://example.org/{{1}}', 'abc'))).toEqual([]);
    expect(texts(url('https://example.org/{{1}}/x', 'abc'))).toHaveLength(1);
    expect(texts(good({ buttons: [{ kind: 'url', text: 'A', value: 'https://a.org' }, { kind: 'url', text: 'B', value: 'https://b.org' }] }))).toHaveLength(1);
    expect(texts(good({ buttons: [{ kind: 'url', text: 'A', value: 'https://a.org' }, { kind: 'phone', text: 'B', value: '+91 98765 43210' }] }))).toEqual([]);
  });
  it('a form button needs a published form', () => {
    expect(firstButtons('form', forms)[0].value).toBe('Booking');
    expect(texts(good({ buttons: [{ kind: 'form', text: 'Book', value: 'Booking' }] }))).toEqual([]);
    expect(texts(good({ buttons: [{ kind: 'form', text: 'Book', value: 'Survey' }] }))).toHaveLength(1);
    expect(texts(good({ buttons: [{ kind: 'form', text: 'Book', value: '' }] }))).toHaveLength(1);
  });
  it('kinds of button cannot be mixed', () => {
    const mixed = good({ buttons: [{ kind: 'quick', text: 'Yes' }, { kind: 'phone', text: 'Call', value: '+91 98765 43210' }] });
    expect(buttonMode(mixed)).toBe('quick');
    expect(texts(mixed)).toHaveLength(1);
  });
  it('a one-time code has fixed wording, may start with the code, and has only a copy button', () => {
    const code = good({ name: 'login_code', category: 'Authentication', body: authBody(true), samples: ['482913'], buttons: firstButtons('copy') });
    expect(texts(code)).toEqual([]);
    expect(texts({ ...code, buttons: [] })).toHaveLength(1);
    expect(texts(good({ buttons: firstButtons('copy') }))).toHaveLength(1);
  });
});

describe('after WhatsApp decides', () => {
  it('a rejected template must change before it is submitted again', () => {
    const t = good({ status: 'Rejected' });
    expect(contentChanged(t, structuredClone(t))).toBe(false);
    expect(contentChanged({ ...t, category: 'Marketing' }, t)).toBe(true);
    expect(contentChanged({ ...t, body: `${t.body} Thanks.` }, t)).toBe(true);
  });
  it('says what needs someone to look', () => {
    expect(attentionOf(good({ status: 'Approved' }))).toBe('');
    expect(attentionOf(good({ status: 'Rejected' }))).not.toBe('');
    expect(attentionOf(good({ status: 'Approved', category: 'Marketing', categoryChange: { from: 'Utility', at: 1 } }))).toContain('Marketing');
    expect(attentionOf(good({ status: 'Approved', category: 'Marketing', categoryChange: { from: 'Utility', at: 1, accepted: true } }))).toBe('');
    expect(attentionOf(good({ status: 'Approved', langs: [{ lang: 'Hindi', body: 'x', status: 'Rejected' }] }))).toContain('Hindi');
  });
  it('makes a history for a template that has no log', () => {
    const h = historyOf(good({ status: 'Approved', category: 'Marketing', submittedAt: 1, decidedAt: 2, categoryChange: { from: 'Utility', at: 3 } }));
    expect(h).toHaveLength(3);
    expect(h[0].text).toContain('Utility');
  });
  it('names a copy', () => expect(copyName('tip_v2', ['tip', 'tip_v2'])).toBe('tip_v3'));
});

describe('a language variant', () => {
  const t = good({ header: { kind: 'Text', text: 'Reminder' }, footer: 'Reply STOP to opt out', buttons: [{ kind: 'quick', text: 'Yes' }, { kind: 'url', text: 'Open', value: 'https://example.org' }] });
  it('needs every piece of wording, and the same variables', () => {
    expect(langProblems(t, blankLang(t))).toHaveLength(6);
    const hi = { ...blankLang(t, 'Hindi'), header: 'रिमाइंडर', body: 'नमस्ते {{1}}, आपका सत्र {{2}} को है। मिलते हैं।', footer: 'रोकने के लिए STOP लिखें', buttons: ['हाँ', 'खोलें'] };
    expect(langProblems(t, hi)).toEqual([]);
    expect(langProblems(t, { ...hi, body: 'नमस्ते {{1}}, आपका सत्र है।' })).toHaveLength(1);
    expect(langProblems(t, { ...hi, buttons: ['हाँ', ''] })).toHaveLength(1);
    const shown = inLang(t, hi);
    expect([shown.header?.text, shown.footer, shown.buttons[1].text, shown.buttons[1].value]).toEqual(['रिमाइंडर', 'रोकने के लिए STOP लिखें', 'खोलें', 'https://example.org']);
  });
  it('has nothing to translate for a one-time code', () => {
    const code = good({ category: 'Authentication', body: authBody(), samples: ['1'], buttons: firstButtons('copy') });
    expect(langProblems(code, blankLang(code, 'Hindi'))).toEqual([]);
  });
});
