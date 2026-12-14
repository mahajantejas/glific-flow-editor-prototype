// The "Clinic finder (web)" sample flow: a small flow on the web channel, so the web test link can be seen.
// Everything here is fictional. Only the mock layer in src/api may import this file.
import { blankFlow, makeNode as mk, syncExits, type Flow, type FlowNode } from '../common/FlowModel';

const link = (a: FlowNode, exit: string, b: FlowNode) => { a.exits.find((e) => e.name === exit)!.to = b.id; };
const step = (id: string, type: string, x: number, y: number, config: Record<string, any>): FlowNode => { const n = mk(type, x, y, config); n.id = id; syncExits(n); return n; };

export function webClinicFlow(): Flow {
  const f = blankFlow('Clinic finder (web)', 'clinic');
  f.id = 'f-web-clinic';
  f.uuid = '9b7d2c44-1e0f-4f6a-8a51-6c2d9f3e7a21';
  f.channel = 'Web';
  f.description = 'Helps a visitor to the website find the nearest clinic and its opening hours.';
  const options = ['Find a clinic', 'Opening hours'];
  const hello = step('wc01', 'send_interactive_msg', 320, 40, { text: 'Hello! How can we help you today?', buttons: options });
  const choice = step('wc02', 'wait_for_response', 320, 240, { resultName: 'need', auto: 'wc01', rules: options.map((o, i) => ({ id: `wc02r${i}`, op: 'has_only_phrase', value: o, category: o })) });
  const find = step('wc03', 'send_msg', 100, 460, { text: 'Our clinics are in Rampur, Sitapur and Lakhanpur. The nearest one is usually within 5 km of the block office.' });
  const hours = step('wc04', 'send_msg', 440, 460, { text: 'All clinics are open Monday to Saturday, 9 am to 4 pm.' });
  const again = step('wc05', 'send_msg', 780, 240, { text: 'Sorry, I did not understand that. Please choose one of the two options.' });
  link(hello, 'Next', choice); link(choice, options[0], find); link(choice, options[1], hours); link(choice, 'Other', again); link(again, 'Next', choice);
  f.nodes = [hello, choice, find, hours, again];
  f.startId = hello.id;
  return f;
}
