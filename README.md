# Glific flow editor prototype

A throwaway prototype of a replacement for the Nyaruka flow editor: a node canvas with an AI assistant.

    npm install
    npm run dev      # http://localhost:5173

## Building a flow

- Click a step in the left palette (collapsible): it is added under the selected step and connected.
- Use the + under any step (one per unconnected path), or drag a palette step onto a step or the canvas.
- Clicking a step opens a wide editor over a dimmed canvas. Changes apply only on **Save step**;
  required fields are marked and the first one to fill is highlighted.
- The editor's right column shows what the contact sees, how to use the step's output later
  (click a variable to copy it), where each path goes, and scripted help.
- Connections: arrows show direction. Point at a step to highlight what leaves it (green) and what
  arrives (blue). Drag a dot to connect (drop anywhere on a step), drag an arrow's end to move it,
  use × on a highlighted line to remove it, or change targets under "Where each path goes".
- Trackpad: two fingers move the canvas; pinch or Cmd/Ctrl + scroll zooms.
- Copy puts steps on a clipboard that survives switching flows (`More` loads other flows); Paste adds them.

## Step editor

- One column, plus a WhatsApp preview for message steps only.
- "Ask AI" chips under the header (Use the output, Common mistakes, Show an example) and "Write with AI"
  open the assistant chat beside the editor, with the step type and ID as context.
- The variables a step saves are shown as click-to-copy chips under the relevant field, and on the node
  itself on the canvas.
- Send Message: reply by typing, buttons, list or **Share location**; media; or an approved template.
- Templates (`src/Templates.tsx`): browse with status filters (Approved, Pending, Rejected, Failed, Deleted),
  template library, create with category / header / body variables with example values / footer /
  quick replies or link and phone buttons, submit for approval, status timeline and rejection reason,
  edit and resubmit, add languages (each approved separately), delete. "Prototype only" buttons play
  WhatsApp's approve / reject decision.

## Changes in this round

- Canvas: every step shows its ID (click to copy); click a connection, or point at a step, to get a labelled Remove button
  (Delete also works); drag on empty canvas to select several steps (Space + drag moves the canvas); Revisions is in the toolbar.
- Step editor is a floating window: drag the title bar, resize from the corner, and the canvas stays usable behind it.
  "Ask AI" opens the assistant beside the flow, focused on the open step.
- One Translate button (header) covers progress per language, auto translate, review and CSV options.
- The assistant opens from the outer right rail; Issues is a header button.
- A message with buttons, a list, sheet options or a location request is a "Send Interactive Message" (`msgType` in `src/registry.ts`).
- Pickers for collections, contact fields and flow variables search existing names and can add a new one (`Combo` in `src/Form.tsx`).

## Things to verify

- WhatsApp sets the location-request button label itself in the Cloud API; the editable label here is exported but may be ignored.
- List limits used: body 4,096, button 20, 10 rows in total, 10 sections, row title 24, description 72, section title 24, header and footer 60.
- Options from a Google Sheet are exported as an interactive message with `@results.<name>.<column>` parameters plus a `sheet` block;
  the backend does not read the sheet inside this action today.
- "Also save the reply on the contact's profile" works in the preview but is not yet written into the exported flow JSON.

- Built-in function steps (Ask ChatGPT, AI Assistant, image reading, Bhashini, geolocation, certificate):
  names, parameters and outputs in `FUNCTIONS` (`src/registry.ts`) were written from memory of the Glific
  docs and need checking against the backend.
- The documentation link points to the docs home page, not per-step pages.
- WhatsApp limits used: 1,024 characters per message, 3 buttons of 20 characters, 10 list rows of 24;
  templates: 60-character header and footer, 25-character buttons, 3 quick replies, one link and one phone button.
- Template library entries and rejection reasons are illustrative, not WhatsApp's actual library or wording.
- Labels and the "Add Labels" step are removed, as requested.

## Where things are

- `src/registry.ts`: the 26 node definitions (fields, help text, exits, checks)
- `src/Form.tsx`: the step editor (composer, rules, sheets, output and help cards)
- `src/Canvas.tsx`: canvas, palette, connections, copy/paste
- `src/engine.ts`: simulator, validation, auto-layout, summary, export to Glific flow JSON
- `src/Assistant.tsx`: scripted scenarios
- `src/Surfaces.tsx`: issues, revisions, translation, dialogs

## Known gaps against the current editor

- One action per step (the current editor can stack several actions inside one node).
- Export to Glific JSON works. Import (More → Import flow from Glific…) reads a Glific export file; nodes with several actions become a chain of steps, and the import summary lists what was converted.
- Translations and the assistant use sample data.
- Node names follow the Glific design patterns ("Branch by…" instead of "Split by…"); search still finds the old wording.

## Round 7: team feedback

- Send Message asks one yes/no question, "Do you want to make it interactive?". Yes turns the step into Send Interactive Message, which holds buttons, list, Google Sheet options, location and saved interactive messages.
- A plain message can be media only (audio, sticker): the text is optional once media is attached.
- Optional extras sit in collapsed sections ("More options", "Header and footer"), helper text is shorter, and each step has a docs link.
- Ask AI has one home: the assistant panel on the side. The step's Ask AI and Write with AI buttons open it already on that step, and the step editor moves aside so it never covers the panel.
- "What comes next" notes left the editor. They show on the canvas under a saved, unconnected step and at the top of the step menu.
- Step menus are drawn over the page and resize to fit the screen.

To verify: the docs link opens the docs home for every step until per-step pages are mapped in `docsUrl` (registry.ts). Whether Glific sends text and audio/sticker together, or drops the text, is not checked.
