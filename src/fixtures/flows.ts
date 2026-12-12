// Sample flows. Only the mock layer in src/api may import this file.
import { blankFlow, makeNode as mk, type Flow, type FlowNode } from '../common/FlowModel';

const link = (a: FlowNode, exit: string, b: FlowNode) => {
  const e = a.exits.find((e) => e.name === exit) || a.exits[0];
  e.to = b.id;
};
const rule = (op: string, value: string, category: string) => ({ id: Math.random().toString(16).slice(2, 6), op, value, category });

/** A small starter flow with a deliberate problem or two for the validator and assistant to find. */
export function sampleFlow(): Flow {
  const f = blankFlow('Registration', 'join, start');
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
export function bigFlow(): Flow {
  const f = blankFlow('Feedback survey (large)', 'survey');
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

export const emptyFlow = () => blankFlow('Untitled flow', '');
