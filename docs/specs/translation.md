# Translation

**Purpose.** See what is translated, fill the gaps, and catch translations that have gone stale.

**Code.** `TranslateDialog` in `src/containers/Flow/FlowPanels/FlowPanels.tsx`; `LangBar` in `src/App.tsx`;
the marker on a step in `FlowCanvas.tsx`; `translatables`, `staleKeys`, `behindOf`, `langsStarted` in
`src/common/FlowEngine.ts`; `autoTranslate` in `src/containers/Flow/FlowAssistant/FlowAssistant.tsx`.

## Behaviour
- **Translate** sits in the language bar, next to the language tabs it acts on.
- The dialog opens on one recommendation: how many texts are not translated yet in the languages the flow
  already has, and one button that fills in all of them. Translations that exist are not touched. If some
  are out of date, a second line offers to translate those again.
- Below it, one line per language: progress and "Review on the flow", or "Not started" and "Auto-translate"
  for a language the flow is not in yet. The spreadsheet (CSV) options are folded away.
- **Behind the draft.** A language is behind when it has texts with no translation, or translations made
  from a default text that has since changed. Only languages the flow has been started in count.
  - Each language tab shows how many texts it is behind (nothing when it is up to date).
  - On the Default tab, a step shows the two-letter code of every language that is behind on that step
    (`HI` `MR`). On a language tab, a step shows what is behind in that language ("1 not translated").
    Clicking either opens the step's translation in that language.
- Choosing a language in the language bar shows the canvas in that language; the step editor shows the
  default text beside the field for the translation.
- What can be translated: message text, the values rules match on, and path names.
- **Out of date.** A translation remembers the default text it was made from. If that text changes, the
  translation is flagged on the step and in the readiness panel, with "Translate again" or confirm-as-still-right.
- Missing translations for the language being viewed appear in the readiness panel with "Translate".

## Acceptance criteria
1. Progress counts match the number of translatable texts in the flow, and the counts on the tabs, on the
   steps, in the dialog and in Review agree. (Buttons and list rows of an interactive message are
   translated with the interactive message in Glific, so none of the four counts them.)
2. Changing a default text flags every translation made from the old text, and only those.
3. Auto translate fills only missing texts unless asked to redo stale ones.
4. Each auto-translate run is one undo step.

## Not in the prototype
- Translations are placeholders (`[Hindi] …`). CSV export and import of translations are mentioned in the
  dialog but not built.
- What publishing should do when translations are stale is an open design question (declined for now).
