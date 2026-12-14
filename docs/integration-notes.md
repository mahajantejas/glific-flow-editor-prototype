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
| `getTemplates()` | 10 HSM templates in every status, one with a category WhatsApp changed, one with a form button | `GET /flow-editor/templates` for picking; the HSM screens' GraphQL (`sessionTemplates`) for status, category, languages and reasons |
| `getWhatsAppForms()` | 3 forms, one still a draft | The WhatsApp forms list; only published forms can go on a template button |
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
| `syncTemplates()` | The time it was called | The "Sync HSM" call that asks the provider for each template's latest status and category |
| `createAssistant(item)` | The item | The create-assistant mutation used by the Assistants screen |

❓ **Names, not ids.** The fixtures identify collections, flows, templates, sheets, topics and staff by name
only. Glific's flow JSON refers to them by uuid or database id (`groups[].uuid`, `flow.uuid`,
`templating.template.uuid`, `sheet_id`, interactive `id`). Each getter needs to return `{ id | uuid, name }`
and the converter needs to write the real id. See "Flow JSON" below.

❓ **Sheet columns.** The Google Sheet step and sheet-driven options show a sheet's tabs and column names.
`GET /flow-editor/sheets` returns sheets; does anything return tab and column names today?

❓ **Template decisions as events.** `templateDecided()` and `templateRecategorised()` in
`src/services/Journey.ts` are what the prototype calls when WhatsApp approves, rejects or re-categorises a
template or one of its languages. They update the template, write its history and raise the notification.
The backend needs to call the same on the provider's webhook. For a category change the screens need the
previous category as well as the new one (`categoryChange.from`), and for a rejection ideally which part
of the template the reason is about (`reasonPart`).

❓ **Template fields the screens now use.** Beyond name, body and status: `allowCategoryChange` (sent with
the submission), an example file for media headers (`header.sample`), an example for a link ending in
`{{1}}` (`button.sample`), form buttons (`kind: 'form'`, the form's name), copy-code buttons, and per
language the translated header, footer and button labels with their own status and reason. See
`Template` in `src/api/types.ts` and the open questions at the end of `docs/specs/templates.md`.

❓ **Template status detail.** The template screens show a status timeline, a rejection reason and
per-language approval. Which of these does the backend expose? The "Approve it" / "Reject it" buttons in the
prototype are demo controls that play WhatsApp's decision; they have no real equivalent.

❓ **Webhook functions.** Parameter names, defaults and outputs for the built-in function steps (Ask ChatGPT,
AI Assistant, image reading, Bhashini, geolocation, certificate) in `FUNCTIONS`
(`src/common/StepRegistry.ts`) were written from memory of the Glific docs and need checking against
`webhook.json` and the backend.

## Flows (`src/api/flows.ts`)

Flows cross this layer as **Glific flow files** (`GlificFlowFile` in `src/api/types.ts`): the export shape
`{ flows: [{ definition, keywords }] }`. `src/services/FlowSync.ts` is the only caller; it converts to and from
the editor's working model with `src/services/GlificFlowJson.ts`.

| Function | Returns today | Stands in for |
|---|---|---|
| `getFlow(id)` | One of three sample flows as a Glific flow file: Registration, a large survey, or empty | `GET /flow-editor/revisions/<uuid>` for the definition, plus the `flows(filter: { uuid })` query for name, keywords and flags |
| `saveFlow(file)` | `{ uuid }`. The file is kept in memory until the page reloads. Called about a second after every change | `POST /flow-editor/revisions/<uuid>` |

Not behind the api:

- **Revisions.** The revision list is this session's undo history. Real call: `GET /flow-editor/revisions/<uuid>`.
- **Export / import.** Done in the browser with the same converter. Real calls: `exportFlow(id)` and the
  `importFlow` mutation. The real export also lists `contact_field`, `collections` and
  `interactive_templates`; the prototype's export does not.
- **Edit lock.** No "someone else is editing" state. Real calls: `flowGet(id, isForced)` and `releaseFlow`.
- **Flow record fields.** Description and the flags (active, pinned, background, ignore keywords, skip
  validation) are fields on the flow record in Glific (`updateFlow`). Here they ride along under
  `_ui.editor` in the file.

❓ **Publish errors.** Glific's `publishFlow` mutation can return blocking errors with a `nodeUuid`. The Review panel shows the
editor's own checks and does not yet show what the backend returns. Step uuids are stable, so backend errors
can be pointed at the right step.

❓ **`_ui.editor`.** The editor stores its own notes in the definition under `_ui.editor` (each step's form
state, guarded by a fingerprint of the node). Is extra data under `_ui` acceptable to the backend, including
its size? If not, the converter has to rebuild every step from the Glific fields alone, and the gaps in the
README's "Flow data" table become visible to users.

❓ **Real ids.** See "Names, not ids" above. Until the getters return real ids, saved files refer to
collections, flows, templates and sheets by ids derived from their names.

❓ **Inline interactive messages, sheet-driven options, the intent Failure path.** See the README's
"Flow data" table. Each needs a decision before the converter can be called complete.

❓ **Unverified details in what the converter writes.** The result name and confidence argument for Branch by
Intent, the Success test after a Google Sheet step, the `_ui` config for a contact-field split, and the
attachment prefixes for "Upload Attachment" and "Expression" were inferred from sample flows, not confirmed.

❓ **Autosave cadence.** The prototype saves 800 ms after the last change. Is one revision per pause
acceptable for revision history?

❓ **Checks.** The readiness panel runs its own checks in the browser (`checkFlow` in `src/common/Publish.ts`).
The backend returns its own list on publish. Should the live checks call the backend, mirror its rules in
the browser, or both? The prototype's rules are the check codes in section 5 of `docs/specs/publish-journey.md`.

❓ **Preview.** The phone preview runs the flow in the browser (`stepSim` in `src/common/FlowEngine.ts`), with
a simplified reading of expressions. The current product runs the real engine through the simulator contact
(`draft:<keyword>`). The preview's design (skins, logs side panel, "Try a reply") is the reference; the engine
behind it should be the real one.

The full list of differences between the editor's working model and Glific flow JSON is in the "Flow data"
section of the README.

## Saved info (`src/api/savedInfo.ts`)

Sample values behind the "Add saved info" picker and the previews. The list of what exists (contact fields,
answers, webhook steps) is worked out in the browser from the flow and from `getContactFields`.

| Function | Returns today | Stands in for |
|---|---|---|
| `getSampleContacts()` | Two fictional contacts, one with details missing | The simulator contact plus one or two real or seeded contacts the user may preview as |
| `getLatestWebhookResponse(flowUuid, resultName)` | Always `null` (not called yet) | The most recent webhook log for that step (`webhookLogs` query) |
| `runWebhookTest({ url, method, body })` | A fixed sample response after 0.6 s | A backend call that runs the webhook once with sample data and returns the JSON |

❓ **Fallback.** A fallback is stored in the text as `<%= @contact.fields.village || "your village" %>`. The engine
evaluates this today for a missing value. Should a value that exists but is an empty string also fall back? `||`
alone will not do that.

❓ **Display names.** Chips should show the name the user gave ("School name"). Contact fields have a name and a
shortcode in Glific; the prototype's `getContactFields` returns shortcodes only, so labels are made from them.
Flow results have only their key. Should results get a display name?

❓ **Test runs.** Is there, or can there be, an endpoint that runs one webhook step outside a flow? If not, the
picker can only offer the last logged response and fields typed by hand.

❓ **Expected fields.** Fields typed by hand are kept on the webhook step under `_ui.editor`. Same question as
for `_ui.editor` in general.

❓ **Checks.** The backend's publish check should also reject a reference to a contact field or result that does
not exist, so the block does not depend on the browser.

## Publish journey (`src/api/publish.ts`)

Everything the publish journey needs from the backend comes through this one file, with sample data behind
it. Each function is marked `TODO(engineering)`.

| Function | What it stands in for |
|---|---|
| `getFlowRows`, `getLiveKeywords` | The flows list with each flow's live, test and draft summary, and which keywords already start a live flow |
| `publishTestVersion`, `setTestLink`, `testLinkFor` | Freezing the draft as a numbered test version, reachable by a test keyword (WhatsApp) or a web link, and switching that link on or off |
| `publishLiveVersion`, `shareLinkFor` | Making a numbered version live, and the link that starts it |
| `getPeopleInFlow` | How many people are in the live flow now, and at which step each is |
| `draftTestScenarios`, `runTestScenarios`, `suggestAfterTest` | The AI test: draft scenarios, run them in simulation, list suggestions |
| `estimateSend` | People and cost of sending the flow to a collection |

The rules themselves (`check`, `publishAsTest`, `publishAsLive`, `goBack` in `src/common/Publish.ts`) are
plain functions over one `FlowState` object and do not touch the interface. Versions and the draft live in
the store's `pub` slice and in the browser's local storage; in production they belong to the backend.

❓ **Open questions.** Two, both mocked:

1. **A test version on its test keyword while another version is live.** One flow needs two published
   definitions at once: the live one on its keywords and the frozen test one on `test_<keyword>` (or a web
   link), with a switch, and with its runs marked as tests.
2. **People mid-flow when a new version goes live.** The design moves them to the new version at their
   current step and stops the flow for anyone whose step was removed. The counts shown before confirming
   ("42 people…", "3 of them…") must come from the backend.

## AI (`src/api/ai.ts`)

All of these are scripted. None calls a model.

| Function | Returns today | Stands in for |
|---|---|---|
| `askFlowAssistant(text, { flow, lang })` | One of five scripted replies chosen by keywords in the request: build the next part (six steps as edit operations, plus a "needs you" list), check the flow (the Issues list), explain the flow (plain-words summary), translate (asks the editor to fill a language), or a fallback | A Glific AI call that receives the request and the flow, and returns text plus edit operations |
| `askStepAssistant(question, step, assets)` | An answer built from the step's own definition and what is filled in so far. `write: true` means "next, ask what the message should say" | A Glific AI call with the open step as context |
| `draftMessages(intent)` | Three wordings of a message built from the user's sentence | A Glific AI call for message drafting |
| `draftTemplates(intent)` | Three template wordings built from the user's sentence, each with numbered variables, an example value for each, and sometimes quick replies or a footer (`TemplateDraft`) | A Glific AI call for template drafting. The reply must already satisfy the checks in `common/Templates.ts` (no variable first or last, examples for every variable) |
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
