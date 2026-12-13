# Variable picker ("Add saved info")

**Status:** interaction reference, with the logic layer ready to port. See "How the prototype implements it" at the end.

**Code:** `src/common/SavedInfo.ts` (logic, no React), `src/components/UI/SavedInfo/` (input, chip, picker),
`src/api/savedInfo.ts` (sample values). Tests: `npm test`.

The brief below is the product brief as supplied, unchanged.

---

## Implementation brief

Brief for the agent designing the rest of the Glific 2.0 flow editor. It describes one cross-cutting pattern: how users reference contact fields, flow results, webhook results and WhatsApp form results inside any node. Apply it to every text input in the editor that accepts expressions today.

Reference prototype (one "Send message" node only): https://claude.ai/artifact/CmiruRargNhonLZezEtqns

### 1. Problem and goal

Today users type expressions such as `@contact.fields.village`, `@results.grade.category` or `@results.session_details.mentor.name`. Most Glific users are non-technical NGO staff. They have to recall exact names, namespaces and suffixes, and a typo only shows up when a beneficiary receives the raw text on WhatsApp.

Goal: users never need to read or type expression syntax, and lose none of the current flexibility.

Core rule: **the stored value stays the existing expression string. The chip and picker are a presentation layer over it.** Existing flows must open, render and run unchanged. Do not change the expression engine or the flow JSON format.

### 2. Vocabulary (use these words in the UI)

| Concept | UI wording | Never show by default |
|---|---|---|
| The feature / button | "Add saved info" (with `@` prefix on the button) | "variable", "expression", "insert data" |
| Contact fields | "Contact profile" | `@contact.fields` |
| Flow results | "Answers in this flow" | `@results` |
| Webhook results | "From webhook: {node name}" | `@results.{name}.…` |
| WhatsApp form results | "From WhatsApp form: {form name}" | |
| Built-ins (date etc.) | "System" | |
| `.input` | "What they typed" | `.input` |
| `.category` | "Matched option" | `.category` |
| Fallback | "If it doesn't exist, send this instead" | "default", "null" |

Button label is still open; alternatives under consideration: "Use an answer or detail", "Add from contact or flow", "Fill in automatically", "Personalise". Keep the label in one constant so it can be swapped.

### 3. Components

#### 3.1 Chip
An inline, atomic token inside a text input that stands for one expression.

- Shows: source icon, human label, optional "(matched option)", optional `or "fallback"`, and a ▾ caret.
- Label is the name the user gave (e.g. "School name"), not the slug (`school_name`).
- Behaves as one character: one backspace deletes it, arrow keys step over it, it copies and pastes as a unit.
- Click opens the chip popover (3.3).
- States: normal, hover, broken (the referenced thing no longer exists: red outline plus a tooltip saying what is missing), may-be-empty (see 4.3).

#### 3.2 Picker (tray)
Opens when the user types `@` in a supported input, or presses the "Add saved info" button next to it. Anchored at the caret (or the button).

Step 1, list:
- Search box focused on open; filters by label and group name.
- Items grouped in this order: Contact profile, Answers in this flow, From webhook (one group per webhook node), From WhatsApp form (one per form), System.
- Each row: label on the left, a sample value on the right ("e.g. Asha Vidyalaya"), and a › affordance.
- Nested webhook data is shown as indented rows or an expandable tree ("Mentor → Name"), never as dotted paths.
- Items that exist in the flow but are not available at this node are shown greyed out with the reason ("Asked later in this flow"). Do not hide them.
- Keyboard: ↑/↓ move, Enter selects, Esc closes and returns focus to the input. If the user typed `@` and closes without choosing, the `@` stays as plain text.

Step 2, options (shown after selecting an item, inside the same tray):
- Title, where the value comes from, and an example value.
- "Which value to use": segmented control "What they typed" / "Matched option". Shown only for results that have both. **Default: "What they typed".**
- "If it doesn't exist, send this instead": free-text input, empty by default, placeholder "Leave blank to send nothing".
- Primary button "Insert". Enter inserts with the current settings, so the fast path is `@` → pick → Enter.
- "← All data" returns to step 1; Esc does the same.

On insert: replace the typed `@` (if any) with the chip, add a trailing space, and return the caret to the input after it.

#### 3.3 Chip popover
Opens on chip click. Same controls as picker step 2 so users can change settings later, plus:
- "Where it comes from" (node name, and lifetime: "kept for this conversation only" vs "saved on the contact's profile").
- "Stored as (advanced)": the raw expression, read-only.
- "Remove".

#### 3.4 Preview
Wherever the editor previews a message (node preview, simulator), resolve chips with sample values.

- "Preview as" switch with at least two sample contacts, one with missing data.
- An empty value with no fallback renders as a highlighted "(empty)" marker, with a warning line: "{Label} is empty for this contact. Click the chip to add a fallback."

#### 3.5 Advanced mode
A per-input toggle that shows the raw expression text for people who want to type functions (`@(…)`) or paste expressions. Switching back re-renders any recognised references as chips; unrecognised text stays as text.

### 4. Behaviour rules

#### 4.1 Where it applies
Every input that accepts expressions today: message text, template variables, webhook URL / headers / body, update-contact values, split conditions, labels, and any new node you design. Same picker and chip everywhere.

#### 4.2 Parsing existing flows
On load, scan text for known references and render them as chips. Anything that does not match a known reference is left as plain text and flagged as broken only if it starts with `@` and matches a known namespace.

#### 4.3 Availability
- An item is "available" at a node if the node that produces it is upstream on at least one path.
- If it is upstream on some paths but not all, the chip gets the may-be-empty state and the popover suggests a fallback.
- Contact profile and System items are always available.

#### 4.4 Sample values
- Contact profile: from a real or sample contact.
- Answers: from the last simulator run, else a typed example per result type.
- Webhook / WhatsApp form: from the most recent webhook log or test run. If none exists, offer "Run a test" and "Add expected fields by hand" in that group. Never show an empty group with no way forward.

#### 4.5 Renames and deletes
- Renaming a result, field or node updates chip labels everywhere. If the underlying expression key changes, update all references in the flow in the same action.
- Deleting something that is referenced warns with the list of nodes that use it; proceeding leaves broken chips, not silent text.

#### 4.6 Validation
On save and on publish, list broken chips and may-be-empty chips without fallbacks. Broken blocks publish; may-be-empty is a warning only.

#### 4.7 Fallback storage
The fallback has to be expressed in something the current engine evaluates (for example a default-value function around the expression). **Open question for engineering:** confirm the exact function available in Glific's expression engine before finalising; the prototype only stores it on the chip.

### 5. Visual and accessibility

- Glific brand: Heebo; Dark Green `#063F24` text, Primary Green `#119656` accents, Light Green Tint `#D1E5D2` chip fill, Off-White `#F9FAF6` surfaces.
- Chip must be distinguishable without colour (border plus icon plus caret).
- Picker is a listbox with options; full keyboard operation as described; focus returns to the input on close.
- All group labels and control labels go through the translation layer (Hindi first). Chip labels are user content and are not translated.

### 6. Out of scope

- Changing expression syntax, the flow JSON schema, or runtime evaluation.
- A flow-level "all data" side panel and natural-language insert ("add the student's school"). Design so both can be added later on top of the same picker data source.

### 7. Acceptance criteria

1. A user can build "Namaste {Name}, your session is on {Session date}" without typing or seeing any expression syntax.
2. An existing flow containing raw expressions opens with those rendered as chips and saves back byte-identical if untouched.
3. Typing `@`, choosing an answer, and pressing Enter inserts it as "What they typed" with no fallback.
4. Typed/matched and the fallback can each be set both before insert (tray) and after (chip popover).
5. An item asked later in the flow is visible but not selectable, with its reason.
6. Previewing as a contact with missing data shows the fallback, or a visible "(empty)" warning if none is set.
7. A webhook group with no sample data offers a test run or manual fields.
8. Advanced mode shows and accepts raw expressions and round-trips to chips.

### 8. Notes on the prototype

- All names, values and expression paths in it are made-up samples; confirm real paths against Glific's engine.
- It covers the message node only and does not implement parsing, availability calculation, rename handling or validation.

---

## How the prototype implements it

### Where the code is

| Part | File | Notes for porting |
|---|---|---|
| Parsing, writing, the list of saved info, availability, previews, rename and delete handling, checks | `src/common/SavedInfo.ts` | No React and no editor library. Port as it is; replace the catalogue's inputs with real data. Covered by `src/common/SavedInfo.test.ts`. |
| The input | `src/components/UI/SavedInfo/SavedInfoInput.tsx` | Built on Lexical, which glific-frontend already uses for its message editor. Value in and out is the plain expression string. |
| The chip inside the input | `SavedInfoNode.tsx` | A Lexical `DecoratorNode`, so one backspace deletes it and arrow keys step over it. |
| Chip look, also used read-only on the canvas | `SavedInfoChip.tsx`, `SavedInfoText.tsx` | |
| Picker tray (list, then options) | `SavedInfoPicker.tsx`, `SavedInfoOptions.tsx`, `Tray.tsx` | The options block is shared by the tray and the chip popover. |
| "Preview as" | `PreviewAs.tsx` | |
| Which step the inputs belong to | `SavedInfoScope` in `useSavedInfo.ts` | The step editor sets it once; inputs do not take a step id. |
| Button label | `ADD_SAVED_INFO_LABEL` in `src/common/constants.ts` | The one place to change the wording. |
| Sample contacts, webhook test run | `src/api/savedInfo.ts`, `src/fixtures/savedInfo.ts` | See `docs/integration-notes.md`. |

A flow-wide "all data" panel or a natural-language insert can call `buildCatalogue(flow, assets, samples)` without a
step id and get the same groups and items.

### Decisions taken where the brief left room

- **Fallback storage (4.7).** A fallback is written as `<%= @contact.fields.village || "your village" %>`. Glific's
  expression engine evaluates `<%= … %>` blocks, treats a missing value as nil, and its own source describes
  `@x || "default"` as the supported idiom (`lib/glific/flows/expression.ex`). Only this exact shape is read
  back as a chip with a fallback. Any other `<%= … %>` block is treated as code and left as text.
  **Still to confirm with engineering:** a value that exists but is an empty string is not nil, so `||` would not
  use the fallback for it. If empty strings should fall back too, the expression needs to change in one place,
  `toExpression` in `SavedInfo.ts`.
- **"What they typed"** is written as `@results.name`, the form existing flows use. `@results.name.input` is read
  as the same thing and is left untouched unless the user changes the chip.
- **What becomes a chip.** `@contact.name`, `@contact.phone`, `@contact.language`, `@contact.fields.*`,
  `@results.*`, and the three System values. Everything else (`@global.*`, `@child.*`, `@(…)` functions, an email
  address) stays as text and is never flagged.
- **Broken** means a contact field that does not exist, or an answer no step saves. A deeper part of a known
  result (`@results.session.mentor.name` with no sample response) is trusted, not flagged.
- **Asked later / on a different path.** Shown greyed out in the picker with the reason. A chip already pointing
  at such an item is shown like a may-be-empty chip and raises the same warning.
- **Going live.** A broken chip is a "Must fix" item and stops the flow going live. A chip that may be empty is only "Worth a look". See [publish-journey.md](publish-journey.md).
- **Empty values.** In previews an empty value shows "(empty)". When the simulator saves a value somewhere
  (a contact field, a flow variable) an empty one is saved as nothing, not as the word.
- **Webhook body.** Opens in the text view, because it is JSON; the chip view is one click away.
- **A step not connected to anything yet** offers everything without warnings, since its place in the flow is
  not known.

### Against the acceptance criteria

| # | Result | How it was checked |
|---|---|---|
| 1 | Met | In the browser: built a message with the toolbar button and with `@`, no syntax on screen. |
| 2 | Met | Unit tests: every sample text parses and writes back identically. `npm run check:flow-json` still passes. |
| 3 | Met | In the browser: `@`, search, Enter, Enter inserted `@results.consent`. |
| 4 | Met | In the browser: mode and fallback set in the tray and again in the chip popover; stored text updated. |
| 5 | Met | In the browser and in unit tests: greyed out with "Asked later in this flow". |
| 6 | Met | In the browser: step preview and simulator as the contact with missing details. |
| 7 | Met | In the browser: "Run a test" filled the group, including nested rows. "Add expected fields by hand" is covered by a unit test only. |
| 8 | Met | In the browser: typed an expression in the text view, switched back, got a chip. |

### Not done, or different from the brief

- **WhatsApp form results.** The prototype has no WhatsApp form step, so no such group appears. The catalogue has
  the kind (`whatsappForm`) and a marked place to add the groups.
- **Labels.** The prototype's answers and contact fields have only one name, the slug (`child_age_months`), so
  labels are made from it ("Child age months"). Real contact fields have a separate display name; use that.
- **Hindi.** Every label goes through `t()`, but the repo has no Hindi file yet.
- **Typing a whole expression by hand** in the chip view leaves it as text until the step is reopened, the text is
  pasted, or the view is switched. Typing `@` is the intended route.
- **Copy and paste.** A chip copies as its expression text and pasted text is read for references. This follows
  from the design but was not tried in the browser.
- **Keyboard.** Arrow keys over a chip and Enter on a selected chip rely on Lexical's handling and were not tried
  by hand. No screen-reader pass has been done.
- **Renames.** Only an answer's name can change in the prototype; it updates every reference and translation in
  the same undo step. Contact fields cannot be renamed here, and steps have no names.
- **Availability** looks at this flow only. It does not know about values saved by an earlier flow or a sub-flow.
- **Sample values** for contacts are two fictional contacts, not real ones.
