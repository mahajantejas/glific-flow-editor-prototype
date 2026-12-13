# Preview

**Purpose.** Try the flow as a contact before publishing.

**Code.** `src/components/simulator/Simulator.tsx`; the run logic is `stepSim` in `src/common/FlowEngine.ts`.

## Behaviour
- A phone opens beside the canvas and starts the flow. Type a reply or tap a button or list row.
- Two skins: WhatsApp and web.
- The step the contact is on is highlighted on the canvas as the conversation moves.
- **Logs** open as a side panel: one row per step run, with the path taken and the variables set.
- Restart begins again. A wait with a timeout offers "skip the wait".
- Media-only messages appear as media with no text.

## Acceptance criteria
1. The preview runs the flow as it is on the canvas now, including unsaved-to-server changes.
2. Each reply shows which path was taken in the logs.
3. A step with nowhere to go ends the conversation with a visible notice, not silently.
4. Buttons and list rows shown in the phone are the ones defined in the step.

## Not in the prototype
- It runs in the browser with a simplified reading of expressions; webhooks, sheets and AI steps return
  sample values. Production should run the real engine (see `docs/integration-notes.md`).
