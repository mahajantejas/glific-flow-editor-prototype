# Variable picker

> **Brief to be added.** This file is a placeholder. The product brief for the variable picker has not been
> supplied yet; paste it here in place of this note.

## What the prototype does today (for reference, not the spec)

- Typing `@` in any field that accepts expressions opens a list of variables: contact fields, results saved
  by earlier steps, and built-ins.
- Choosing one inserts the existing Glific expression string (`@contact.fields.village`, `@results.consent`).
- Steps that save something show the variable they produce as a chip, on the canvas and in the editor;
  clicking the chip copies it.

Code: `Expr` and `VarChip` in `src/containers/Flow/NodeEditor/NodeEditor.tsx`.
