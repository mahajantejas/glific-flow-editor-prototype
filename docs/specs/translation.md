# Translation

**Purpose.** See what is translated, fill the gaps, and catch translations that have gone stale.

**Code.** `TranslateDialog` in `src/containers/Flow/FlowPanels/FlowPanels.tsx`; `translatables`, `staleKeys`
in `src/common/FlowEngine.ts`; `autoTranslate` in `src/containers/Flow/FlowAssistant/FlowAssistant.tsx`.

## Behaviour
- One **Translate** button in the header opens progress per language: how many of the flow's texts are
  done, with Auto translate for one language or all.
- Choosing a language in the language bar shows the canvas in that language; the step editor shows the
  default text beside the field for the translation.
- What can be translated: message text, the values rules match on, and path names.
- **Out of date.** A translation remembers the default text it was made from. If that text changes, the
  translation is flagged on the step and in the readiness panel, with "Translate again" or confirm-as-still-right.
- Missing translations for the language being viewed appear in the readiness panel with "Translate".

## Acceptance criteria
1. Progress counts match the number of translatable texts in the flow.
2. Changing a default text flags every translation made from the old text, and only those.
3. Auto translate fills only missing texts unless asked to redo stale ones.
4. Each auto-translate run is one undo step.

## Not in the prototype
- Translations are placeholders (`[Hindi] …`). CSV export and import of translations are mentioned in the
  dialog but not built.
- What publishing should do when translations are stale is an open design question (declined for now).
