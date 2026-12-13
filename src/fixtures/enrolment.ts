// The "Enrolment" sample flow, seeded so every stage of the journey to live can be reached. Everything here is fictional.
// Only the mock layer in src/api may import this file.
import { translatables } from '../common/FlowEngine';
import { blankFlow, makeNode as mk, syncExits, type Flow, type FlowNode } from '../common/FlowModel';

export type EnrolmentVariant = 'seed' | 'ready' | 'pending';

const X = 320;
const row = (i: number) => 40 + i * 200;
const link = (a: FlowNode, exit: string, b: FlowNode) => { a.exits.find((e) => e.name === exit)!.to = b.id; };

function message(id: string, x: number, y: number, text: string, buttons?: string[]): FlowNode {
  const n = mk(buttons ? 'send_interactive_msg' : 'send_msg', x, y, { text, ...(buttons ? { buttons } : {}) });
  n.id = id;
  return n;
}
/** The "Wait for Response" step that follows a message with buttons: one path per button. */
function wait(id: string, y: number, resultName: string, options: string[], after?: FlowNode): FlowNode {
  const n = mk('wait_for_response', X, y, { resultName, rules: options.map((o, i) => ({ id: `${id}r${i}`, op: 'has_only_phrase', value: o, category: o })), ...(after ? { auto: after.id } : {}) });
  n.id = id;
  syncExits(n);
  return n;
}

const HINDI: Record<string, string> = {
  Yes: 'हाँ', No: 'नहीं', Morning: 'सुबह', Evening: 'शाम', Expecting: 'गर्भवती', '0 to 6 months': '0 से 6 महीने', '6 to 24 months': '6 से 24 महीने',
};
const MARATHI: Record<string, string> = {
  Yes: 'हो', No: 'नाही', Morning: 'सकाळ', Evening: 'संध्याकाळ', Expecting: 'गरोदर', '0 to 6 months': '0 ते 6 महिने', '6 to 24 months': '6 ते 24 महिने',
};

/**
 * seed: three things to fix (a deleted contact field, a rejected template after a two-day wait, a keyword another flow uses),
 * plus four replies that lead nowhere and Marathi missing for two messages.
 * ready: the three fixed. pending: as ready, but the template is still waiting for WhatsApp.
 */
export function enrolmentFlow(variant: EnrolmentVariant = 'seed'): Flow {
  const f = blankFlow('Enrolment', variant === 'seed' ? 'enrol, tips' : 'enrol');
  f.id = 'f-enrolment';
  f.uuid = '5c1f0e0a-7d1b-4c59-9a43-3f1f2a6b9e10';
  f.description = 'Signs a new mother up for weekly nutrition tips.';
  const hello = message('en01', X, row(0), 'Namaste @contact.name! Welcome to the weekly nutrition tips from Protsahan. Would you like to enrol?', ['Yes', 'No']);
  const consent = wait('en02', row(1), 'consent', ['Yes', 'No'], hello);
  const bye = message('en03', X + 340, row(2), 'No problem. Send ENROL any time if you change your mind.');
  const village = message('en04', X, row(2), variant === 'seed' ? 'Which village do you live in? Our records show your block as @contact.fields.block.' : 'Which village do you live in? Our records show @contact.fields.village.');
  const villageReply = wait('en05', row(3), 'village', []);
  const age = message('en06', X, row(4), 'How old is your baby?', ['0 to 6 months', '6 to 24 months', 'Expecting']);
  const ageReply = wait('en07', row(5), 'baby_age', ['0 to 6 months', '6 to 24 months', 'Expecting'], age);
  const time = message('en08', X, row(6), 'When should we send your tips?', ['Morning', 'Evening']);
  const timeReply = wait('en09', row(7), 'tip_time', ['Morning', 'Evening'], time);
  const join = mk('add_contact_groups', X, row(8), { collections: ['New mothers'] });
  join.id = 'en10';
  const thanks = message('en11', X, row(9), 'Thank you, @contact.name. You are enrolled. Your first tip arrives in two days.');
  const pause = mk('wait_for_time', X, row(10), { days: 2, hours: 0, minutes: 0 });
  pause.id = 'en12';
  const tip = mk('send_msg', X, row(11), variant === 'seed'
    ? { useTemplate: true, template: 'camp_announcement', templateVars: ['Friday 21 Nov', 'the Rampur school'] }
    : variant === 'pending' ? { useTemplate: true, template: 'survey_invite', templateVars: ['@contact.name'] }
    : { useTemplate: true, template: 'weekly_reminder', templateVars: ['@contact.name', '1'] });
  tip.id = 'en13';

  link(hello, 'Next', consent); link(consent, 'Yes', village); link(consent, 'No', bye); // "Other" leads nowhere
  link(village, 'Next', villageReply); link(villageReply, 'Other', age);
  link(age, 'Next', ageReply); link(ageReply, '0 to 6 months', time); link(ageReply, '6 to 24 months', time); // "Expecting" and "Other" lead nowhere
  link(time, 'Next', timeReply); link(timeReply, 'Morning', join); link(timeReply, 'Evening', join); // "Other" leads nowhere
  link(join, 'Next', thanks); link(thanks, 'Next', pause); link(pause, 'Completed', tip);
  f.nodes = [hello, consent, bye, village, villageReply, age, ageReply, time, timeReply, join, thanks, pause, tip];
  f.startId = hello.id;
  f.stickies = [{ id: 's1', x: X + 360, y: 40, title: 'Owner: Lata', body: 'Enrolment for the Poshan pilot. Ask before changing the consent wording.', color: 'yellow' }];

  // Hindi is complete. Marathi is switched on but two messages have no text yet.
  const skip = new Set([`${time.id}.text`, `${thanks.id}.text`]);
  f.i18n = { Hindi: {}, Marathi: {} };
  for (const n of f.nodes) for (const item of translatables(n)) {
    f.i18n.Hindi[item.key] = HINDI[item.source] || `[Hindi] ${item.source}`;
    if (!skip.has(item.key)) f.i18n.Marathi[item.key] = MARATHI[item.source] || `[Marathi] ${item.source}`;
  }
  return f;
}
