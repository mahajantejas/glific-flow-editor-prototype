# Canvas

**Purpose.** See and arrange a whole flow, one action per step.

**Code.** `src/containers/Flow/FlowCanvas/FlowCanvas.tsx`, step menu in `src/components/UI/UI.tsx`.

## Behaviour
- Each step is a card: colour and icon by family, title, step ID (click to copy), a one-line summary of what
  it does, the variable it saves (click to copy), and one exit per path.
- The first step is marked "Flow start".
- **Adding steps.** From the palette on the left (click or drag), from "Add step" in the toolbar, from the +
  under any unconnected exit, or by dragging a connector onto empty canvas. All use the same searchable step
  menu, grouped by family. Search also finds the old "Split by…" names.
- **Step menu placement.** The menu is drawn over the page, opens upward when there is more room above,
  never extends past the screen, and stays attached to its anchor when the canvas moves.
- **What comes next.** A saved step with a single unconnected exit and no problems shows "Usually next: …"
  under it. The step menu shows "Usually next after <step>" at the top when opened from a step.
- **Connectors.** Arrows show direction. Hovering a step highlights what leaves it and what arrives.
  Hovering a connector only highlights it. Clicking a connector shows one remove button on the line;
  Delete or Backspace also removes it. Drag from an exit dot to connect; drop anywhere on a step.
- **Selection.** Drag on empty canvas selects several steps; Space + drag moves the canvas. A bar offers
  Copy and Delete for the selection. The clipboard survives loading another flow.
- **Toolbar.** Add step, Tidy (auto layout), Copy / Paste, Revisions, undo and redo.
- AI-proposed steps are drawn dashed with Keep / Discard on each.

## Acceptance criteria
1. A step can be added in each of the four ways and ends up connected to the step it was added from.
2. The step menu is fully visible at 1440×900 from any step, including one at the bottom edge.
3. Clicking a connector shows a remove button and nothing else; removing leaves both steps in place.
4. "Usually next" never shows on an unsaved step, a step with problems, or a step with more than one exit.
5. Copying steps keeps the connections between the copied steps and drops connections to steps outside.
6. Undo reverses any canvas action in one step.

## Not in the prototype
- Several actions inside one node (a deliberate design decision, see `docs/decisions.md` #1).
- Live activity counts on connectors. Collaborative editing or edit locks.
