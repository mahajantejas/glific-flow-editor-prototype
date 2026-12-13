# Integration notes

Everything the interface reads or writes goes through `src/api`. Today each function answers from sample data
in `src/fixtures`. This file says, function by function, what it returns today and which real Glific call it
stands in for. Endpoint names were read from `glific-frontend` (`src/components/floweditor/FlowEditor.helper.tsx`,
`src/graphql/`) and `glific` (`lib/glific_web/router.ex`, `lib/glific/flows/`) in December 2026.

**Open questions for engineering are marked ❓.**

## How the mock layer is shaped

- Every function returns a promise, so swapping in a network call does not change any caller.
- The interface keeps its own copy of the data in the store (`src/store/FlowStore.ts`). On a write it updates
  that copy first and then calls the api function, the way an optimistic update works. The mock write
  functions therefore only accept the value and return it; nothing is kept between page loads.
- AI functions pause for about half a second before answering, so the interface behaves as it will with a
  live model.

## Organisation data (`src/api/assets.ts`)

| Function | Returns today | Stands in for |
|---|---|---|
| `getCollections()` | 5 collection names | `GET /flow-editor/groups` |
| `getContactFields()` | 6 field keys | `GET /flow-editor/fields?scope=contact` |
| `getWaGroupFields()` | 7 field keys | `GET /flow-editor/fields?scope=wa_group` |
| `getTemplates()` | 8 HSM templates in every status | `GET /flow-editor/templates` for picking; the HSM screens' GraphQL (`sessionTemplates`) for status, languages and reasons |
| `getInteractiveTemplates()` | 3 saved interactive messages | `GET /flow-editor/interactive-templates` |
| `getSheets()` | 3 sheets with tabs and column names | `GET /flow-editor/sheets` |
| `getStaff()` | 3 staff names | `GET /flow-editor/users` |
| `getRecipients()` | staff and collections mixed | `GET /flow-editor/recipients` |
| `getTopics()` | 4 ticket topics | `GET /flow-editor/labels` (the current editor uses labels as topics) |
| `getClassifiers()` | 1 Dialogflow classifier | `GET /flow-editor/classifiers` |
| `getFlowNames()` | 6 flow names | `GET /flow-editor/flows` |
| `getLanguages()` | 7 language names | `GET /flow-editor/languages` |
| `getAssistants()` | 2 AI assistants with instructions, model, files | The AI assistants GraphQL used by the Assistants screen |
| `getWebhookFunctions()` | 7 function names | No endpoint today: the list lives in `glific/priv/data/flows/webhook.json` |
| `getAssets()` | All of the above in one object | Convenience only; calls each of the above |
| `createNamedAsset(kind, name)` | The name | `POST /flow-editor/groups`, `POST /flow-editor/fields` |
| `createInteractiveTemplate(item)` | The item | `createInteractiveTemplate` mutation |
| `saveTemplate(item)` | The item | `createSessionTemplate` / `updateSessionTemplate` mutations (submits to WhatsApp for approval) |
| `deleteTemplate(name)` | The name | `deleteSessionTemplate` mutation |
| `createAssistant(item)` | The item | The create-assistant mutation used by the Assistants screen |

❓ **Names, not ids.** The fixtures identify collections, flows, templates, sheets, topics and staff by name
only. Glific's flow JSON refers to them by uuid or database id (`groups[].uuid`, `flow.uuid`,
`templating.template.uuid`, `sheet_id`, interactive `id`). Each getter needs to return `{ id | uuid, name }`
and the converter needs to write the real id. See "Flow JSON" below.

❓ **Sheet columns.** The Google Sheet step and sheet-driven options show a sheet's tabs and column names.
`GET /flow-editor/sheets` returns sheets; does anything return tab and column names today?

❓ **Template status detail.** The template screens show a status timeline, a rejection reason and
per-language approval. Which of these does the backend expose? The "Approve it" / "Reject it" buttons in the
prototype are demo controls that play WhatsApp's decision; they have no real equivalent.

❓ **Webhook functions.** Parameter names, defaults and outputs for the built-in function steps (Ask ChatGPT,
AI Assistant, image reading, Bhashini, geolocation, certificate) in `FUNCTIONS`
(`src/common/StepRegistry.ts`) were written from memory of the Glific docs and need checking against
`webhook.json` and the backend.

## Flows (`src/api/flows.ts`)

| Function | Returns today | Stands in for |
|---|---|---|
| `getSampleFlow(id)` | One of three sample flows: Registration, a large survey, or empty | `GET /flow-editor/revisions/<uuid>` (load a flow's definition) plus the `flows(filter: { uuid })` query for name, keywords and settings |

Not yet behind the api, and to be added with the flow JSON work:

- **Save.** The flow lives only in the browser. Real call: `POST /flow-editor/revisions/<uuid>` on each change.
- **Publish.** The Publish button marks the flow as published in the browser. Real call: `publishFlow(uuid)`,
  which returns `errors { message category blocking nodeUuid }`.
- **Revisions.** The revision list is this session's undo history. Real call: `GET /flow-editor/revisions/<uuid>`.
- **Export / import.** Done in the browser by `src/services/GlificFlowJson.ts`. Real calls: `exportFlow(id)`
  and the `importFlow` mutation.
- **Edit lock.** The prototype has no "someone else is editing" state. Real calls: `flowGet(id, isForced)`
  and `releaseFlow`.

❓ **Checks.** The Issues panel runs its own checks in the browser (`validate` in `src/common/FlowEngine.ts`).
The backend returns its own list on publish. Should the live checks call the backend, mirror its rules in
the browser, or both? The prototype's rules are listed in `docs/specs/issues.md`.

❓ **Preview.** The phone preview runs the flow in the browser (`stepSim` in `src/common/FlowEngine.ts`), with
a simplified reading of expressions. The current product runs the real engine through the simulator contact
(`draft:<keyword>`). The preview's design (skins, logs side panel, "Try a reply") is the reference; the engine
behind it should be the real one.

## Flow JSON

See the "Flow data" section of the README for the list of differences between the prototype's working model
and Glific flow JSON, and the mapping.

## AI (`src/api/ai.ts`)

All of these are scripted. None calls a model.

| Function | Returns today | Stands in for |
|---|---|---|
| `askFlowAssistant(text, { flow, lang })` | One of five scripted replies chosen by keywords in the request: build the next part (six steps as edit operations, plus a "needs you" list), check the flow (the Issues list), explain the flow (plain-words summary), translate (asks the editor to fill a language), or a fallback | A Glific AI call that receives the request and the flow, and returns text plus edit operations |
| `askStepAssistant(question, step, assets)` | An answer built from the step's own definition and what is filled in so far. `write: true` means "next, ask what the message should say" | A Glific AI call with the open step as context |
| `draftMessages(intent)` | Three wordings of a message built from the user's sentence | A Glific AI call for message drafting |
| `translateTexts(texts, lang)` | Each text prefixed with `[Language]`, apart from a few Hindi words | The `AUTO_TRANSLATE_FLOW` mutation, or a per-text translation call |
| `suggestFix(issue, flow)` | For two kinds of issue, edit operations that repair it, with an explanation | A Glific AI call that proposes a repair for a validation issue |

**The contract worth keeping** is the shape of what comes back, defined in `src/api/types.ts`:

- `AssistantReply`: text, an optional card (drafts, review list, issues, explanation), and optional `ops`.
- `ops` are `AiOp` edit operations (`add`, `update`, `connect`, `remove`) from `src/common/FlowModel.ts`. The
  interface applies them as dashed, reviewable changes on the canvas. A live model must emit the same four
  operations.

❓ **Which model and where.** Is the flow assistant a backend endpoint (so the key stays server-side and the
flow is sent with each request) or something else? What does it get as context: the whole flow, the
organisation's assets, the open step?

❓ **Streaming.** The scripted replies arrive whole. If the live model streams, the chat needs a partial state.

❓ **Auto translate today** translates the whole flow on the backend. The design also translates one step,
and re-translates only texts whose source changed. Can the mutation take a list of texts or node uuids?

❓ **Scope of step answers.** The scripted step answers are built from the step registry (help text, required
fields, outputs). Should a live model get that registry as context, or should those stay as non-AI help?
