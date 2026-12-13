# Step editor

**Purpose.** One editor for every kind of step, where it is safe to explore.

**Code.** `src/containers/Flow/NodeEditor/NodeEditor.tsx`. Every step's fields, help, checks and exits are
declared in `src/common/StepRegistry.ts`; the editor renders from that.

## Behaviour
- Opens as a floating window over the canvas. Drag by the title bar; resize from the corner. The canvas stays
  usable behind it.
- Edits a draft. The flow changes only on **Save step**. Closing with unsaved changes asks first.
- Required fields are marked. Save is disabled until they are filled, and the first one to fill is focused.
- Optional extras are collapsed under **More options (n)**.
- The variable a step saves is shown as a chip under the field that names it.
- "Change type" switches a step to a related type and keeps what still applies.
- A docs link sits at the bottom and in the header.
- **Ask AI** and **Write with AI** open the assistant side panel already on this step. When the panel opens,
  the editor moves left so it never covers it.
- Pickers for collections, contact fields and flow variables search existing names and can add a new one.
- Creating a saved interactive message, a template (in Notify Staff) or an AI assistant opens a small form
  inside the step, never a second window.

## Acceptance criteria
1. Nothing in the flow changes until Save step is pressed; Cancel or Escape leaves the flow as it was.
2. Save is disabled while any required field is empty or any step check fails, and the reason is visible.
3. With the assistant panel open, the editor and the panel never overlap at 1440 px wide.
4. At no point are two dialogs stacked.
5. Every step type opens in this editor with no type-specific window.

## Not in the prototype
- The docs link opens the docs home for every step. Per-step pages need mapping in `docsUrl`.
- Helper text was shortened by eye, not measured.
