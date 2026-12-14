# Preview

**Purpose.** Try a draft as a contact before it goes live. Opened by "Preview draft" in the action bar, which always runs the
draft, and by the test link, which runs the frozen test version; see [publish-journey.md](publish-journey.md).

**Code.** `src/components/simulator/Simulator.tsx`; the run logic is `stepSim` in `src/common/FlowEngine.ts`.

## Behaviour
- A phone opens beside the canvas and starts the flow. Type a reply or tap a button or list row.
- Two skins: WhatsApp and web.
- The step the contact is on is highlighted on the canvas as the conversation moves.
- **Logs** open as a side panel: one row per step run, with the path taken and the variables set.
- After each reply a quiet line says where it went and why, for example "Went to Other because 'yess' did
  not match Yes or No." "Show details" opens the logs.
- A timed wait pauses with "Jump ahead 2 days". A webhook step can run for real, pretend it worked or
  pretend it failed.
- "Start again" begins with a clean sample contact. Closing the chat records which endings were reached.
- If the draft changes while the chat is open, it says so and offers to start again.
- Media-only messages appear as media with no text.

## Acceptance criteria
1. The preview runs the flow as it is on the canvas now, including unsaved-to-server changes.
2. Each reply shows which path was taken in the logs.
3. A step with nowhere to go ends the conversation with a visible notice, not silently.
4. Buttons and list rows shown in the phone are the ones defined in the step.

## Not in the prototype
- It runs in the browser with a simplified reading of expressions; webhooks, sheets and AI steps return
  sample values. Production should run the real engine (see `docs/integration-notes.md`).
