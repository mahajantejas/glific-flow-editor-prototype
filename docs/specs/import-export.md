# Import and export

**Purpose.** Move flows between this editor and Glific.

**Code.** `src/services/GlificFlowJson.ts` (`fromGlific` reads, `toGlific` writes; `npm run check:flow-json` checks the round trip),
dialog in `src/containers/Flow/FlowPanels/FlowPanels.tsx`.

## Behaviour
- **Export** (More menu) downloads a file in Glific's export format: `{ "flows": [{ "definition", "keywords" }] }`.
- **Import** (More menu) reads a Glific export file. If the file holds several flows, choose one. Before
  anything replaces the canvas, a summary shows: how many Glific nodes became how many steps, how many
  nodes held several actions, a count per step type, languages loaded, and notes on anything converted or
  left out.
- A node holding several actions becomes a chain of single steps.
- Collections, fields, flows, templates and interactive messages named in the file are added to the pickers.

## Acceptance criteria
1. Importing a file exported by this editor gives exactly the same flow, and exporting it again gives the
   same file. A Glific file keeps its node, action, exit, category and case uuids through import and
   export, and actions with no matching step stay in the file even though they are not shown.
2. Every conversion or omission on import is listed in the summary; nothing is dropped silently.
3. Import replaces the canvas only after the user confirms.
4. A file with no flows is rejected with a plain message.
5. Expressions are carried through unchanged as Glific expression strings.

## Known differences from Glific flow JSON
Listed in the README under "Flow data", with the mapping.
