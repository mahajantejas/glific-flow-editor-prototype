# Publish journey (v2): draft, test version, live

**Purpose.** Take a flow from "being built" to "live" with as few stops as possible, and change a live flow
without touching what end users get. This replaces the first publish journey (status pill, readiness panel,
Try sheet, go-live and update sheets), which is removed.

**Design source.** The tab "Publish journey v2: three states" in the Flow Editor Changes document, and the
implementation brief "Publish journey v2". Where the two differ on labels, the brief wins (section "Labels").

## The three states

| State | What it is | Who sees it |
|---|---|---|
| **Draft** | What is on the canvas. Saved as you work. Always exists. | Only the builder, through "Preview draft" |
| **Test version** | A frozen, numbered copy published for the team to try. Optional. At most one. | Anyone with the test link |
| **Live** | The numbered version end users get. | End users |

## Rules

1. "Preview draft" always runs the draft, errors included. It is never disabled.
2. Only "Must fix" findings stop publishing, on every route. "Worth a look" never does.
3. The live version is never edited. Editing changes the draft; publishing makes a new numbered version.
4. There is one test version at a time. Publishing a new one replaces it and keeps the same link.
5. The AI test is optional and never changes the flow. It lists suggestions; the builder edits.
6. A person presses publish. Nothing becomes live by itself.

## What is on screen

- **Action bar** (after the flow name): "Preview draft", the Version history button with a one-line summary
  ("Live v3 · Test v4 · Draft has 2 changes"; a new flow reads "Draft · not live yet"), "Publish", "Review".
  No status pill. The save state sits beside the flow name ("edited just now", "No changes since version 4").
- **Review panel** (right side, opened by "Review"). Two blocks, and a "Publish" button at the bottom that opens
  the Publish panel:
  - *Checks.* Run by themselves on every change. "Must fix" and "Worth a look". A row centres the canvas on
    the step and opens its editor. Rows of the same kind are one row with a count. "ignore this" on a Worth a
    look row moves it to a collapsed list; it comes back if its step changes. With no Must fix:
    "Checks passed · no known errors" and the time.
  - *AI test (optional).* "Let AI test this flow", available when checks pass. Opens Glific AI, which shows
    three steps (draft scenarios, run them in simulation, summary and suggestions). Review keeps one line:
    "AI test run today · 4 scenarios · 3 suggestions".
- **Publish panel** (right side, opened by "Publish"). Its own panel, so pressing "Publish" shows the publish
  options and nothing else. "Publish as test version" and "Publish as live version" are enabled as soon as
  there is no Must fix. With a Must fix both are disabled and a line reads "Fix 2 items before publishing"
  with "Show me", which opens Review at the step. Below the buttons: the live version with its share options,
  and the test version with its link.
- **Publish as test version.** A small confirmation with the next number and an optional note. Then a Test
  version block: an editable message for the team with the test link, "Copy message", a QR code, and a switch
  that turns the test link on or off.
- **Publish as live version.** One sheet. It publishes the test version if there is one and the draft has not
  changed since; otherwise the checked draft under the next number. The first time only, it asks for keywords
  (checked as typed) and how the flow behaves. If people are in the flow it says how many, and how many are at
  a step that was removed. Afterwards: "Version 4 is live. Share it with your users." with copy link, QR code
  and send to a collection. The same share actions stay in the Publish panel under "Live version", right
  below the publish buttons. A flow with more than one keyword asks which keyword the link and QR code use.
- **Version history** (a panel opened from the action bar). Live and Test version pinned, then Draft, then
  earlier versions newest first. The Draft card also lists every change made to the draft, with Restore;
  there is no separate draft history. View (read-only on the canvas, with "Back to draft"), Open as draft,
  Go back to this version, Share, Copy test link, Publish as live version.
- **Test keyword.** `test_` + the first keyword (no keyword: `test_` + the flow name in lower case with
  underscores). It is listed under "All keywords" marked "Test" and follows the test link switch.

## Where it lives

| Part | Where |
|---|---|
| Rules as plain functions over `FlowState`: `check`, `publishAsTest`, `publishAsLive`, `goBack`, `openAsDraft`, `livePlan`, `summaryLine`, `testKeywordOf`, `strandedBy` | `src/common/Publish.ts` (no React; tested in `Publish.test.ts`) |
| Everything a backend would do, each marked `TODO(engineering)` | `src/api/publish.ts`; sample data in `src/fixtures/publish.ts`, `enrolment.ts`, `webClinic.ts` |
| State: versions, test and live numbers, test link switch, settings, ignored findings, AI test record | the `pub` slice of `src/store/FlowStore.ts` |
| What buttons do | `src/services/Journey.ts`; kept across reloads by `src/services/Persist.ts` |
| Action bar, save state, viewing banner | `src/containers/Flow/Publish/ActionBar.tsx` |
| Review panel and Publish panel | `src/containers/Flow/Publish/ReviewPanel.tsx` |
| Publish, share, keyword and delete sheets | `src/containers/Flow/Publish/PublishSheets.tsx` |
| Version history | `src/containers/Flow/Publish/VersionHistory.tsx` |
| Preview (draft or test version) and its logs | `src/components/simulator/Simulator.tsx` |
| AI test card | `src/containers/Flow/FlowAssistant/FlowAssistant.tsx` |
| Flows list summary | `src/containers/FlowList/FlowList.tsx` |
| Prototype-only menu: start over, jump to a state | `src/containers/Flow/Publish/ProtoMenu.tsx` |

How the model works:

- The canvas always holds the draft. A numbered version is a frozen copy. `pub.base` is the version the draft
  was last published as or opened from; "2 changes" is the diff between that version and the draft.
- One set of findings is worked out per change (`currentFindings` in `Journey.ts`) and every surface reads
  it through `useJourney()`. A step being added produces no findings until its editor closes.
- Viewing a version puts it on the canvas read-only and sets the draft aside; "Back to draft" restores it.
- Going back to an earlier version makes that version live again under its own number.
- Translation checks count message text and reply words. Buttons and list rows of an interactive message are
  translated with the interactive message in Glific, not in the flow file, so they are not counted.

## Checks

| Code | Level |
|---|---|
| `required_field_empty`, `saved_info_missing`, `template_rejected`, `form_not_published`, `sheet_no_access`, `target_deleted`, `outside_24h_no_template`, `keyword_clash` | Must fix |
| `reply_no_exit`, `saved_info_may_be_empty`, `translation_missing`, `template_pending` | Worth a look |

The prototype also keeps a few advisory checks from before (`template_category_changed`, `loop_limit`,
`step_not_connected`, `reply_words_narrow`), all "Worth a look".

## Sample data

"Enrolment" (WhatsApp, keywords `enrol`, `dakhila`) starts as a draft with two Must fix items (a deleted
contact field in a message; a rejected template after the 2-day wait) and two Worth a look rows (four replies
with no next step; Marathi missing for two messages). 42 people are in the live flow, 3 of them at a step a
later draft removes. "Clinic finder (web)" is the web-channel sample. The Prototype menu jumps to: draft with
Must fix, checks passed, test version published, live, live with a changed draft, live with a newer test
version, and "Start over".

## Open for engineering

Both are mocked and marked `TODO(engineering)` in `src/api/publish.ts`:

1. **Running a test version on its test keyword while another version is live.** Today one flow has one
   published definition. The test link needs a second, frozen definition reachable by its own keyword (and by
   a web link for web flows), switchable on and off, whose runs are marked as tests.
2. **People in the middle of the flow when a new version goes live.** The design moves them to the new version
   at their current step, and stops the flow for anyone whose step was removed. The count of each has to come
   from the backend before the confirmation is shown.

## Not in this iteration

A real backend; AI that edits the flow (apply buttons, "Fix all with AI"); switching the sample contact in
Preview; AI recommendations for a live flow; collecting tester feedback; turning a live flow off and bulk
delete; MCP. The rule functions are kept free of the interface so an agent can call them later.
