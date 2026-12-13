# Send Interactive Message

**Purpose.** A message the contact answers with a tap.

**Code.** `Composer` in `src/containers/Flow/NodeEditor/NodeEditor.tsx`; `replyMode`, `replyInfo`,
`listSections` in `src/common/StepRegistry.ts`; the follow-up step is created by `followUp` in
`src/store/FlowStore.ts`.

## Behaviour
- Two ways: **Write it here** or **Use a saved one** (pick, or create one inline).
- Reply kinds: **Buttons** (up to 3), **List** (sections and rows with optional descriptions), **Location**
  (asks the contact to share their location), and **Sheet** (options read from a Google Sheet when the flow
  runs).
- **Sheet is offered only in a step added as Send Interactive Message**, or one switched to it with "Change
  type". A Send Message that was made interactive does not offer it.
- Optional header and footer are collapsed under "Header and footer".
- **Automatic follow-up.** Saving a message with buttons or a list adds a "Wait for Response" step after it
  with one path per option, and keeps that step in line when options change. Sheet options have no
  pre-built paths, because the options are only known when the flow runs.
- "Make it a plain message instead" turns a saved-interactive step back into Send Message.

## Acceptance criteria
1. Limits are enforced while typing: 3 buttons of 20 characters; 10 list rows in total, row title 24,
   description 72, section title 24, list button 20; header and footer 60.
2. Saving buttons or a list creates, or updates, the following Wait for Response with matching paths.
3. Renaming a button keeps the connection that left the old name's path.
4. Sheet options are available in a step added as Send Interactive Message and absent in Send Message.
5. Creating a saved interactive message from the step never opens a second window.

## Verify
- WhatsApp sets the location button's label itself; the editable label may be ignored.
- List body limit used: 4,096.
- Sheet-driven options are exported with `@results.<name>.<column>` parameters plus a `sheet` block. The
  backend does not read a sheet inside this action today; this needs a backend design.
- A Send Message made interactive is titled "Send Interactive Message" but has no Sheet option, so two
  steps with the same title can differ.
