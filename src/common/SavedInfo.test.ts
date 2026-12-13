import '../i18n/config';
import { describe, expect, it } from 'vitest';
import { emptyAssets, type Assets } from '../api/types';
import { blankFlow, makeNode, type Flow, type FlowNode } from './FlowModel';
import { buildCatalogue, checkSavedInfo, makeReference, parseSavedInfo, referencesIn, renameResult, resolveReference, resolveText, sampleLookup, toExpression, toText, usersOf } from './SavedInfo';

const assets: Assets = { ...emptyAssets(), contactFields: ['village', 'age'] };
const link = (from: FlowNode, to: FlowNode, exit = 0) => { from.exits[exit].to = to.id; };

/** ask -> (Yes -> thanks, Other -> sorry) -> bye, with "bye" reachable down both paths. */
function sampleFlow(): { flow: Flow; ask: FlowNode; thanks: FlowNode; sorry: FlowNode; bye: FlowNode } {
  const flow = blankFlow('Test', 'test');
  const hello = makeNode('send_msg', 0, 0, { text: 'Namaste @contact.name from @contact.fields.village' });
  const ask = makeNode('wait_for_response', 0, 0, { resultName: 'consent', rules: [{ id: 'r1', op: 'has_any_word', value: 'yes', category: 'Yes' }] });
  const thanks = makeNode('send_msg', 0, 0, { text: 'You said @results.consent' });
  const detail = makeNode('wait_for_response', 0, 0, { resultName: 'time', rules: [] });
  const sorry = makeNode('send_msg', 0, 0, { text: 'No problem' });
  const bye = makeNode('send_msg', 0, 0, { text: 'Bye' });
  link(hello, ask); link(ask, thanks, 0); link(ask, sorry, 1); link(thanks, detail); link(detail, bye); link(sorry, bye);
  flow.nodes = [hello, ask, thanks, detail, sorry, bye];
  flow.startId = hello.id;
  return { flow, ask, thanks, sorry, bye };
}

describe('parsing', () => {
  const texts = [
    'Namaste @contact.name, your session is on @results.session_date.',
    'Plain text with an email me@results.org and a function @(default(x, "y"))',
    'You chose @results.grade.category and typed @results.grade.input',
    'Hello <%= @contact.fields.village || "your village" %>!',
    '<%= rem(@results.count * 2, 6) %> stays as text, so does @global.org and @contact',
    'Line one\n@contact.fields.age\nline three',
    '',
  ];
  it.each(texts)('gives back exactly the same text: %j', (text) => expect(toText(parseSavedInfo(text))).toBe(text));

  it('finds references and leaves everything else as text', () => {
    expect(referencesIn(texts[0]).map((r) => r.path)).toEqual(['contact.name', 'results.session_date']);
    expect(referencesIn(texts[1])).toEqual([]);
    expect(referencesIn(texts[4])).toEqual([]);
  });
  it('does not swallow the full stop after a reference', () => expect(parseSavedInfo('Hi @contact.name.')).toEqual([`Hi `, makeReference('contact.name'), '.']));
  it('reads "matched option" and "what they typed"', () => expect(referencesIn(texts[2]).map((r) => [r.path, r.mode])).toEqual([['results.grade', 'matched'], ['results.grade', 'typed']]));
  it('reads a fallback', () => expect(referencesIn(texts[3])[0]).toMatchObject({ path: 'contact.fields.village', fallback: 'your village' }));
});

describe('writing', () => {
  it('writes the plain Glific expression', () => {
    expect(toExpression({ path: 'results.grade', mode: 'typed', fallback: '' })).toBe('@results.grade');
    expect(toExpression({ path: 'results.grade', mode: 'matched', fallback: '' })).toBe('@results.grade.category');
  });
  it('writes a fallback the engine can evaluate, and reads it back', () => {
    const ref = makeReference('contact.fields.village', 'typed', 'say "hi" \\ bye');
    expect(ref.raw).toBe('<%= @contact.fields.village || "say \\"hi\\" \\\\ bye" %>');
    expect(referencesIn(ref.raw)[0]).toEqual(ref);
  });
});

describe('availability', () => {
  it('offers an earlier answer, greys out a later one, and warns when a path skips it', () => {
    const { flow, thanks, sorry, bye } = sampleFlow();
    const at = (node: FlowNode, path: string) => buildCatalogue(flow, assets, undefined, node.id).byPath.get(path)!.availability.state;
    expect(at(thanks, 'results.consent')).toBe('available');
    expect(at(thanks, 'results.time')).toBe('unavailable');
    expect(at(sorry, 'results.time')).toBe('unavailable');
    expect(at(bye, 'results.time')).toBe('maybeEmpty');
    expect(at(bye, 'results.consent')).toBe('available');
    expect(at(bye, 'contact.fields.village')).toBe('available');
  });
  it('gives the reason for something asked later', () => {
    const { flow, thanks } = sampleFlow();
    expect(buildCatalogue(flow, assets, undefined, thanks.id).byPath.get('results.time')!.availability.reason).toBe('Asked later in this flow');
  });
  it('only offers "matched option" for answers that have rules', () => {
    const { flow } = sampleFlow();
    const c = buildCatalogue(flow, assets);
    expect(c.byPath.get('results.consent')!.modes).toEqual(['typed', 'matched']);
    expect(c.byPath.get('results.time')!.modes).toEqual(['typed']);
  });
  it('never leaves a webhook group without a way forward', () => {
    const { flow, bye } = sampleFlow();
    const hook = makeNode('call_webhook', 0, 0, { url: 'https://example.org', resultName: 'session' });
    flow.nodes.push(hook);
    const group = () => buildCatalogue(flow, assets, { answers: {}, webhooks: {} }, bye.id).groups.find((g) => g.resultName === 'session')!;
    expect(group().needsSample).toBe(true);
    hook.config.expectedFields = ['mentor.name', 'date'];
    expect(group().items.map((i) => [i.path, i.label, i.selectable])).toEqual([['results.session.mentor', 'Mentor', false], ['results.session.mentor.name', 'Mentor → Name', true], ['results.session.date', 'Date', true]]);
  });
});

describe('checks, previews and upkeep', () => {
  it('flags a reference to something that no longer exists, and nothing else', () => {
    const { flow, bye } = sampleFlow();
    expect(checkSavedInfo(flow, assets)).toEqual([]);
    bye.config.text = 'Bye @results.gone and @contact.fields.shoe_size and @results.time';
    const problems = checkSavedInfo(flow, assets);
    expect(problems.map((p) => p.level)).toEqual(['error', 'error', 'warning']);
    bye.config.text = 'Bye <%= @results.time || "soon" %>';
    expect(checkSavedInfo(flow, assets)).toEqual([]);
  });
  it('resolves a deeper part of a known result without calling it broken', () => {
    const { flow } = sampleFlow();
    expect(resolveReference({ path: 'results.consent.extra.detail' }, buildCatalogue(flow, assets))).toMatchObject({ status: 'ok', label: 'Consent → Extra → Detail' });
  });
  it('fills a preview, uses the fallback, and marks what is empty', () => {
    const { flow } = sampleFlow();
    const contact = { id: 'm', name: 'Meena', note: '', phone: '', language: 'English', fields: { age: '31' } };
    const catalogue = buildCatalogue(flow, assets, { contact, answers: {}, webhooks: {} });
    const parts = resolveText('Hi @contact.name from <%= @contact.fields.village || "your village" %>, aged @contact.fields.age, @contact.fields.village', catalogue, sampleLookup(catalogue));
    expect(parts.map((p) => p.text).join('')).toBe('Hi Meena from your village, aged 31, ');
    expect(parts.filter((p) => p.empty).map((p) => p.label)).toEqual(['Village']);
  });
  it('lists the steps that use an answer, and renames it everywhere', () => {
    const { flow, ask, thanks } = sampleFlow();
    flow.i18n.Hindi = { [`${thanks.id}.text`]: 'आपने कहा @results.consent' };
    expect(usersOf(flow, ask.id, assets).map((u) => u.node.id)).toEqual([thanks.id]);
    expect(renameResult(flow, 'consent', 'agreed')).toBe(2);
    expect(thanks.config.text).toBe('You said @results.agreed');
    expect(flow.i18n.Hindi[`${thanks.id}.text`]).toBe('आपने कहा @results.agreed');
  });
  it('does not rename a longer name that starts the same way', () => {
    const { flow, thanks } = sampleFlow();
    thanks.config.text = '@results.consent_date and @results.consent.category';
    renameResult(flow, 'consent', 'ok');
    expect(thanks.config.text).toBe('@results.consent_date and @results.ok.category');
  });
});
