# Glific flow editor prototype

A **reference prototype** of a redesigned flow editor for Glific. It is not production code and is not meant
to be shipped. It exists so that the design can be tried, reviewed and then rebuilt properly inside
[glific-frontend](https://github.com/glific/glific-frontend).

- Everything runs in the browser on sample data. Nothing is saved between page loads.
- The AI assistant is scripted. No model is called.
- This repo is the source of truth. The review site is a build of its `main` branch.

**Review link for the team: https://glific-flow-editor.netlify.app/**

The link is public: anyone who has it can open it. Keep the sample data fictional.

An older copy is also kept as a Claude artifact, shared inside the organisation only:
https://claude.ai/artifact/2gHUcaNMMiSYhoQDGwPtk6

## Run it

Needs Node 24 (see `.tool-versions`).

```bash
npm install
npm run dev
```

Then open http://localhost:5173.

| Command | What it does |
|---|---|
| `npm run dev` | Run locally with live reload |
| `npm run build` | Type-check and build into `dist/` |
| `npm run preview` | Serve the built `dist/` |
| `npm run lint` | Lint |
| `npm test` | Unit tests for the saved-info logic |
| `npm run extract-translations` | Regenerate `src/i18n/en/en.json` from the `t('…')` calls in the code |
| `npm run check:flow-json` | Check that flows survive a save and load as Glific flow JSON |

## Publishing a build to the review site

Netlify is connected to this repo and rebuilds the review site by itself whenever `main` changes (build
command `npm run build`, publish directory `dist`). There is nothing to upload.

So the review site always shows `main`. That is why nothing lands on `main` without a review (see
`CONTRIBUTING.md`): merging a pull request is what publishes it. Tag straight after the merge, so each tag
marks what the team was shown, and tell the team which tag is live.

Branches are not shown on the review link. To look at a branch before it is merged, run it locally with
`npm run dev`.

The build uses relative paths (`base: './'` in `vite.config.ts`) and needs no other settings on Netlify.

### The Claude artifact (optional)

To refresh the artifact copy as well, build from the same tag, then in a Claude session with this folder
open ask: "Publish dist/ to the Glific Flow Editor artifact, version label v0.3-<short-name>."

## Where things are

```
src/
  api/          The one place the editor talks to the outside world. Mock today.
  fixtures/     Sample data the mock answers from. Only src/api imports it.
  common/       StepRegistry (every step's fields, help, checks), FlowModel (types), FlowEngine (checks, preview, layout),
                SavedInfo (what a step can refer to), constants (wording still being decided)
  services/     GlificFlowJson (to and from Glific flow JSON), FlowSync (load, autosave, make live), Journey (what the journey-to-live buttons do), Persist (keeps the draft across reloads)
  store/        FlowStore: the editor's state, undo and draft history, and where the flow is on its way to live
  components/   UI primitives, the phone simulator
  containers/   Flow (canvas, step editor, assistant, panels), HSM (template manager)
  i18n/         UI copy: en/en.json, keyed by the English sentence
docs/
  specs/                One spec per feature, with acceptance criteria
  integration-notes.md  What each mock function returns and what real call it stands in for
  decisions.md          Design decisions and why
CHANGELOG.md            What changed in the design, per tagged version
CONTRIBUTING.md         Branches, reviews, tags, publishing
```

## Status of every screen and component

- **Ready to port**: the design is settled and the behaviour is specified; build it in glific-frontend from the spec.
- **Interaction reference only**: use it to see how it should feel; the logic behind it is simplified or faked.
- **Placeholder**: stands in for something not designed yet. Do not port.

| Screen or component | Code | Status | Notes |
|---|---|---|---|
| Canvas: step cards, connectors, selection, copy and paste | `containers/Flow/FlowCanvas` | Ready to port | [spec](docs/specs/canvas.md) |
| Step menu and palette, "Usually next" hints | `components/UI`, `FlowCanvas` | Ready to port | Hint lists in `StepRegistry` are a first guess |
| Step editor window (draft, Save step, More options) | `containers/Flow/NodeEditor` | Ready to port | [spec](docs/specs/step-editor.md) |
| Step registry (fields, help text, checks per step) | `common/StepRegistry.ts` | Ready to port | Function-step parameters need checking against the backend |
| Send Message composer, media, media-only | `NodeEditor` (`Composer`) | Ready to port | [spec](docs/specs/send-message.md) |
| Send Interactive Message: buttons, list, location | `NodeEditor` (`Composer`) | Ready to port | [spec](docs/specs/interactive-message.md) |
| Interactive options from a Google Sheet | `NodeEditor` (`Composer`) | Interaction reference only | Needs a backend design |
| Automatic "Wait for Response" after buttons or a list | `store/FlowStore.ts` (`followUp`) | Ready to port | |
| Rules editor and "Try a reply" | `NodeEditor` | Ready to port | [spec](docs/specs/wait-and-branch.md) |
| Action steps (contact, collection, sheet, webhook, ticket, flows) | `StepRegistry` | Ready to port | [spec](docs/specs/action-steps.md) |
| Built-in AI and function steps, AI assistant picker and inline create | `StepRegistry`, `NodeEditor` | Interaction reference only | Parameters written from memory of the docs |
| "Add saved info": chips, `@` picker, chip settings, fallback | `components/UI/SavedInfo` | Interaction reference only | Used by every input that takes an expression. [spec](docs/specs/variable-picker.md) |
| Saved-info logic: parsing, availability, checks, renames | `common/SavedInfo.ts` | Ready to port | No React in it; unit tested |
| "Preview as" a sample contact | `components/UI/SavedInfo/PreviewAs.tsx` | Interaction reference only | Two fictional contacts |
| Inline create: interactive message, template, assistant | `NodeEditor` (`Inline`) | Ready to port | No window on top of a window |
| Template manager: apply for every kind of template, follow status and category, fix a rejection, react to a category change, add languages | `containers/HSM/TemplateManager`, rules in `common/Templates.ts` | Ready to port | [spec](docs/specs/templates.md). The "Prototype only" decision buttons, the library and the forms list are demo only |
| AI assistant side panel, keep or discard changes | `containers/Flow/FlowAssistant`, `FlowCanvas` | Interaction reference only | Scripted. The reply shape in `src/api/types.ts` is the contract to keep. [spec](docs/specs/assistant.md) |
| Review panel and checks | `containers/Flow/Publish/ReviewPanel.tsx`, `common/Publish.ts` | Ready to port | Where the rules live (browser or backend) is an open question. [spec](docs/specs/publish-journey.md) |
| Translate dialog, language bar, out-of-date flags, "behind the draft" markers on tabs and steps | `FlowPanels`, `App.tsx`, `FlowCanvas` | Ready to port | Translations are placeholders; CSV not built. [spec](docs/specs/translation.md) |
| Action bar, Publish panel (test version, live version, share), version history | `containers/Flow/Publish`, `common/Publish.ts` | Ready to port | Draft, test version, live. Backend behind them is mocked in `api/publish.ts`. [spec](docs/specs/publish-journey.md) |
| AI test of a draft | `containers/Flow/FlowAssistant`, `services/Journey.ts` | Interaction reference only | Scripted: four scenarios, three suggestions; never changes the flow |
| Flows list | `containers/FlowList` | Interaction reference only | Rows are sample data |
| Changes to the draft (inside Version history) | `FlowPanels`, `Publish/VersionHistory.tsx` | Interaction reference only | Kept in the browser, not saved revisions |
| Flow settings | `FlowPanels` | Ready to port | Keyword clash check uses three sample words |
| Import and export dialogs | `FlowPanels`, `services/GlificFlowJson.ts` | Ready to port | [spec](docs/specs/import-export.md) |
| Glific flow JSON converter | `services/GlificFlowJson.ts` | Interaction reference only | See "Flow data" below for what it does not cover |
| Chat for trying a draft, skins, logs panel | `components/simulator` | Interaction reference only | Runs a simplified engine in the browser. [spec](docs/specs/preview.md) |
| Header | `App.tsx` | Ready to port | |
| Left navigation, wallet, organisation | `App.tsx` | Placeholder | Static, from a screenshot of the new home design |
| Right rail | `App.tsx` | Placeholder | Only the assistant button works |
| "Load sample" entries in the More menu | `App.tsx` | Placeholder | Demo controls |
| Docs link on each step | `StepRegistry` (`docsUrl`) | Placeholder | Always opens the docs home |

## Flow data

Flows are loaded and saved as **Glific flow JSON**, the same format Glific exports. The sample flows in
`src/fixtures/flows/` are real flow files. Expressions are stored as Glific expression strings
(`@contact.fields.village`, `@results.consent`) and are never rewritten.

Inside the editor a flow is held in a simpler working model (`src/common/FlowModel.ts`): **one action per
step**, where Glific allows several actions in one node. `src/services/GlificFlowJson.ts` converts in both
directions. `npm run check:flow-json` proves that a flow saved and loaded again is the same flow and that
saving twice gives the same file.

### What the converter guarantees

- A flow file written by this editor reloads exactly as it was.
- A Glific flow file keeps its node, action, exit, category and case uuids through a load and save. This was
  checked against the 38 sample flows in `glific/priv/data/flows`; one path is lost in one of them (below).
- New steps get ids worked out from the flow's uuid, so they do not change from one save to the next.
- Actions the editor has no step for (labels, anything unknown) are not shown but are kept in the file.
- The editor keeps its own notes under `_ui.editor` in the file (each step's form state, the flow's
  description and settings, which text each translation was made from). Glific ignores that key, and the
  editor ignores a step's notes if the node was changed elsewhere.

### Where the working model differs from Glific flow JSON

| Editor | Glific flow JSON | What happens |
|---|---|---|
| One action per step | Several actions per node | A stacked node loads as a chain of steps and saves as separate nodes. The first step keeps the node's uuid. **By design.** |
| Collections, flows, templates, sheets, topics, staff are known by name | Referred to by uuid or database id | Saved with an id derived from the name, not the real one. **Needs the real ids from the backend.** |
| A message with buttons or a list can be written inline | An interactive message points to a saved template by `id` | Saved as `send_interactive_msg` with the content and a made-up name, no `id`. **Needs a decision: save it as a template first, or let the backend accept inline content.** |
| Options from a Google Sheet | No such thing | Saved with an invented `sheet` block next to the real `params`. **Needs a backend design.** |
| Branch by Intent has rule paths and Other | Glific's intent node also has a Failure path | That path is dropped on load. **Add a Failure path to the step.** |
| "Also save the reply on the contact's profile" | A separate `set_contact_field` action | Works in the preview, not written to the file. |
| Timeout chosen from a fixed list | Any number of seconds | An imported value is kept exactly until the user changes it. |
| Name, Language, Channel are choices in "Update Contact" | `set_contact_name`, `set_contact_language`, `set_contact_channel` actions | Converted both ways. |
| Translations held by language name | Keyed by language code | Converted both ways for en, hi, mr, pa, bn, te, kn. Other codes in a file are not loaded. |
| A fallback for a missing value | No such field | Written into the text as `<%= @path \|\| "fallback" %>`, which Glific's engine evaluates. **Confirm how empty strings should behave.** |
| Fields a webhook is expected to return, typed by hand | No such field | Kept on the step under `_ui.editor`. |
| Templated messages: variables only | `templating.localization`, translated variables | Translated template variables are not carried. |
| Keywords, description, flags | Not in the definition (they are fields on the flow record) | Keywords travel in the export wrapper; the rest sits under `_ui.editor`. |
| Export wrapper has `flows` only | Also `contact_field`, `collections`, `interactive_templates` | Those lists are not written. |

## How this differs from glific-frontend

The folder layout, file naming, i18n approach and the api and mock split follow glific-frontend. These do not,
and were left as they are rather than rewritten:

| Here | glific-frontend | Why it was left |
|---|---|---|
| HeroUI v3 and Tailwind v4 | MUI v7 behind `components/UI` wrappers, CSS Modules, `--app-*` tokens | Rewriting would change how the prototype looks and behaves. Port the design, not the styling code. |
| One large file per feature (`NodeEditor.tsx` is about 1,000 lines), several components per file | A folder per component with `Foo.tsx`, `Foo.module.css`, `Foo.test.tsx` | Splitting is a rewrite with no design value in a reference. |
| Function declarations, some default exports, no `FooProps` interfaces | Arrow-function components, named export, `export interface FooProps` | As above. |
| Tests for the saved-info logic only | Vitest and Testing Library, coverage gate | A prototype. Vitest is set up; components have no tests. |
| zustand store | Apollo Client queries and mutations | There is no backend here. `src/api` is where Apollo calls will go. |
| `src/api` and `src/fixtures` | `src/graphql/queries`, `mutations` and `src/mocks` | Asked for in the handoff brief; one layer is easier to replace. |
| `t` imported from `i18next` everywhere; registry text is read once at load | Mostly `useTranslation()` | Simpler; switching language live would need the hook and a registry that re-reads. |
| Some strings are not in `en.json` | n/a | Strings that are also stored in flow data or compared in code (path names such as Other and No Response, template statuses, revision labels, operator group names) were left alone so behaviour could not change. |
| Relative imports | Absolute from `src` (`baseUrl`) | TypeScript 7 dropped `baseUrl`. |
| npm, Vite 8, TypeScript 7, oxlint, React 19.3 | yarn, Vite 7, TypeScript 5.9, ESLint (airbnb) and Prettier, React 19.2 | Tooling of the day the prototype was started. Code is not Prettier-formatted (long lines). |
| lucide-react icons | MUI icons and SVG assets | |
| Lexical 0.54 for the chip input | Lexical 0.39 for the message editor | Same library; newer version. The chip node uses only long-standing APIs. |
| Flow editor is native React on `@xyflow/react` | `@glific/flow-editor` bundle mounted into a div | This is the point of the prototype. |

## Things to verify before building

- WhatsApp sets the location-request button label itself; the editable label may be ignored.
- Limits used. Messages: 1,024 characters; 3 buttons of 20. Lists: body 4,096, button 20, 10 rows, row title
  24, description 72, section title 24, header and footer 60. Templates: header and footer 60, buttons 25,
  3 quick replies, one link and one phone button.
- Whether Glific sends text together with an audio or sticker attachment.
- Function-step names, parameters and outputs (`FUNCTIONS` in `StepRegistry.ts`).
- Template library entries and rejection wording are illustrative.
- Every open question for engineering is in `docs/integration-notes.md`.
