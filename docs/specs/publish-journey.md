# Journey to live

**Purpose.** Take a flow from "finished building" to "live", and change a live flow without touching what
contacts are using. This replaces the old Issues panel, Preview button and the one-step dialog that made a
flow live.

This file has two parts: how the prototype implements the brief, then the brief itself, unchanged.

## How the prototype implements it

| Part | Where |
|---|---|
| Rules: checks, readiness, the eight pill states, versions, diff, scenarios | `src/common/Publish.ts` (pure, tested in `Publish.test.ts`) |
| Mocked backend and scripted AI | `src/api/publish.ts`, sample data in `src/fixtures/publish.ts` and `src/fixtures/enrolment.ts` |
| State: draft, live version, tries, settings | the `pub` slice of `src/store/FlowStore.ts` |
| What buttons do | `src/services/Journey.ts`; saving across reloads in `src/services/Persist.ts` |
| Pill, main button, bars, notifications | `src/containers/Flow/Publish/StatusBar.tsx` |
| Readiness panel | `src/containers/Flow/Publish/ReadinessPanel.tsx` |
| Try sheet | `src/containers/Flow/Publish/TrySheet.tsx`, chat in `src/components/simulator/Simulator.tsx` |
| Go-live and Share and start | `src/containers/Flow/Publish/GoLive.tsx` |
| Review and update, version history, turn off, delete, discard | `src/containers/Flow/Publish/UpdateSheet.tsx` |
| Flows list | `src/containers/FlowList/FlowList.tsx` |
| Prototype-only menu (start over, jump to a state, play the backend) | `src/containers/Flow/Publish/ProtoMenu.tsx` |

One readiness object is worked out per change (`currentReadiness` in `Journey.ts`) and every surface reads it
through `useJourney()`. Nothing else runs checks.

AI changes that are still waiting on the canvas (dashed steps) are ignored by the checks, the versions and
the diff until they are applied.

## Acceptance criteria, as checked in the browser

All 18 criteria in section 14 of the brief were walked through on the Enrolment sample and passed, with
these notes:

- 8: the sample set of scenarios has one that fails on purpose (an unexpected reply), so the line reads
  "3 of 4 scenarios pass".
- 17: the brief's own subtitle for the Try sheet contains "publishing". It was reworded to "No keyword, no
  going live, no copy of the flow. Nothing here reaches real contacts." so that criterion 17 holds.
- 18: dialogs trap focus, close on Esc and return focus to the button that opened them. Strings go through
  `t()`; only an English file exists, and the scripted AI review text is English sample data.

## Not in the prototype

- Paths are counted from the real flow (6 endings on the fixed sample), not the brief's sample figure of 11.
- A background re-run of scenarios updates their results but does not count as trying the draft again.
- "Show me" opens the step, not the exact field inside it.
- Other flows in the list are rows only, except Registration and the feedback survey. State of flows opened
  earlier is kept until the page is reloaded; only the open flow survives a reload.
- The QR code is a picture, not a working code. Nothing is sent to WhatsApp.
- The WhatsApp form check (`form_not_published`) is a stub: the prototype has no form step.
- Touch targets of 44px apply to the new journey controls; older toolbar buttons were left as they are.

## Open questions for engineering

Each is marked `TODO(engineering)` in the code.

| Question | Where |
|---|---|
| Can a draft run for specific numbers on WhatsApp while another version is live? | `src/api/publish.ts` |
| What happens to contacts mid-flow when a flow is made live again, and which of the two choices can the backend support? | `src/services/FlowSync.ts`, `UpdateSheet.tsx` |
| Can test runs be flagged out of results, exports and profile updates? | `src/api/publish.ts` |
| Does template status arrive as an event that can drive "Waiting for WhatsApp" and the checks on live flows? | `src/services/Journey.ts` |
| Does restoring an older version as live fit the current revision model? | `src/common/Publish.ts` |
| What causes the lost draft changes reported in research? | `src/services/Persist.ts` |

---

# The brief

## Publish journey: implementation spec for the flow editor prototype

Brief for the agent building the Glific 2.0 flow editor prototype (`github.com/mahajantejas/glific-flow-editor-prototype`). It describes the journey from "finished building" to "live", and the journey for changing a live flow. Build it into the existing prototype; do not create a separate app.

References:
- Click-through of the intended behaviour (one simplified screen): https://claude.ai/artifact/GmA4AN5Xa6S1sm8k5jg7Zs
- Design rationale, alternatives and problem statements: https://claude.ai/artifact/VvFJrNVBTuJF68DSxMctmy (tabs "Publish journey problems" and "Publish journey: proposed design")
- Variable picker brief (`claude/variable-picker-requirements.md`): its broken and may-be-empty chip states feed the checks in section 5.

Where the click-through and this spec disagree, this spec wins. The click-through is simplified: its canvas is six static cards and its numbers are invented.

## 1. Goal and core rules

Users today publish to test, test by hand on WhatsApp with dummy keywords, and copy flows to try variations. Publishing is one button with no checks, no impact view and no way back.

Goal: at every moment the user can see whether the flow is ready, and one button names the next step.

Rules that must hold everywhere:

1. **One readiness state.** Every check, test record and AI suggestion lives in one `readiness` object per flow version. The pill, the panel, the sheets and (later) AI agents all read from it. No surface computes its own.
2. **Only blockers stop going live.** Advisories and AI suggestions never block and never add to the count on the pill.
3. **A live flow is never edited directly.** Edits go to a draft. The live version is untouched until the user presses Update.
4. **No keyword is needed to try a draft.** Trying never attaches anything to the flow.
5. **AI never changes the flow without acceptance.** AI output is always a proposal with Apply and Discard.
6. **Effort scales with risk.** First launch gets the full go-live sheet. A change to a live flow gets the shorter update sheet.

## 2. Before you start

Inspect the existing prototype first and reuse what is there:

- The status pill (Draft / Published / Unpublished changes): extend it; do not add a second one.
- The issues panel: replace it with the readiness panel in section 5.
- Preview, logs, the scripted AI test and the QR "test on your phone": move them into the Try sheet in section 6.
- The Publish button: replace it with the main button in section 4.

Report anything in the existing code that conflicts with this spec before working around it.

This is a prototype. All backend behaviour is mocked: checks run on the in-memory flow, WhatsApp sends are simulated, AI output is scripted. Keep mocks behind one module (for example `mocks/publish.ts`) so engineering can replace them.

## 3. Data model (prototype state)

```ts
type FlowStatus = 'not_live' | 'waiting' | 'live' | 'off';

interface FlowState {
  status: FlowStatus;
  liveVersion: Version | null;     // what contacts get
  draft: Draft | null;             // null when live and unchanged
  versions: Version[];             // newest first
  settings: FlowSettings | null;   // null until first go-live
  keywords: string[];
  purpose: string;                 // one sentence; may be empty
  scenarios: Scenario[];           // saved with the flow
  activeContacts: number;          // mock
  usedBy: { keywords: number; scheduledSends: number; parentFlows: number }; // mock
}

interface Version { number: number; author: string; at: string; note: string; definition: FlowDefinition; evidence: Readiness; }
interface Draft { definition: FlowDefinition; savedAt: string; readiness: Readiness; }

interface Readiness {
  findings: Finding[];
  tried: TryRecord[];
  aiReview: { ranAt: string; passes: string[]; applied: number; setAside: number } | null;
  pathsTotal: number;
  pathsTried: number;
}

interface Finding {
  code: string;                    // stable, e.g. 'saved_info_missing'
  level: 'blocker' | 'advisory' | 'suggestion';
  stepIds: string[];               // one finding may cover many steps (grouped row)
  title: string;                   // what is wrong
  why: string;                     // what the recipient would experience
  fixLabel: string;                // label of the primary action
  setAside?: { note: string };     // advisory marked "This is intended"
  pass?: string;                   // suggestions only: which AI pass
}

interface TryRecord { kind: 'editor' | 'whatsapp' | 'invite' | 'scenarios'; who: string; at: string; language?: string; paths: number; notes?: { stepId: string; text: string }[]; }
interface Scenario { id: string; name: string; result: 'pass' | 'fail' | 'not_run'; failedStepId?: string; }
interface FlowSettings { onOtherKeyword: 'switch' | 'ignore'; runInBackground: boolean; }
```

A `TryRecord` belongs to the draft it was made on. Any edit to the draft after a record marks that record stale; stale records do not count as "tried".

## 4. Status pill and main button

One pill and one primary button in the editor top bar. Both are derived from `FlowState`; never set by hand.

| Condition | Pill text | Pill style | Main button | Button action |
| --- | --- | --- | --- | --- |
| `not_live`, blockers > 0 | Not live yet · N to fix | red tint | Fix N things ("Fix 1 thing" when N = 1) | Open and highlight the readiness panel |
| `not_live`, 0 blockers, no current TryRecord | Not live yet · ready to try | green tint | Try it | Open Try sheet |
| `not_live`, 0 blockers, tried | Not live yet · ready | green tint | Go live | Open go-live sheet |
| `waiting` | Waiting for WhatsApp | amber tint | See what's pending | Open readiness panel at "Depends on" |
| `live`, no draft | Live | solid green | Share | Open Share and start |
| `live`, draft exists, blockers > 0 | Live · changes not live yet · N to fix | amber tint | Fix N things | Open readiness panel |
| `live`, draft exists, 0 blockers | Live · changes not live yet | amber tint | Review and update | Open update sheet |
| `off` | Turned off | grey | Turn on | Confirm, then `live` |

Also in the top bar:

- A secondary **Try** button, always visible while a draft exists.
- Save indicator next to the pill: "Draft saved just now" or "Version 3".
- A blank flow (no steps) shows no pill count; the main button reads "Add your first step". Never show "No errors" with a go-live action enabled.

The pill is a button: clicking it opens the readiness panel.

Use the same pill text in the flows list, plus a "Last edited by {name}, {time}" column. Remove the two date columns as a status signal.

Vocabulary: use **Go live** (first launch) and **Update live flow** (changes). Do not use "Publish" anywhere in the UI. "Draft" is the word for the editable copy.

## 5. Readiness panel

Right-side panel. It replaces the issues panel. Sections in this order; a section with no rows is hidden.

1. **Header.** Title: "N to fix before going live", "Ready to try", "Ready", or "Live and healthy". Subtitle: "Checked as you build. Only 'Must fix' stops a flow going live."
2. **Must fix before going live** (blockers).
3. **Worth a look** (advisories), then a collapsed "Set aside (n)" list.
4. **Depends on.** Templates, WhatsApp forms, sheets, collections, webhooks and sub-flows the flow uses, each with a status chip. Webhook rows have "Test now".
5. **Tried so far.** One line per current TryRecord, plus "N of M paths tried". Empty state: "Nobody has tried this version yet."
6. **AI review.** Button "Ask AI to review", or the last review line and its suggestions.

### 5.1 Checks to implement

Run on the draft definition. A step being edited for the first time produces no findings until its editor closes.

| Code | Level | Trigger | Title template |
| --- | --- | --- | --- |
| `required_field_empty` | blocker | A closed step has an empty required field | "{Step} is missing {field}" |
| `saved_info_missing` | blocker | A chip references a field or result that does not exist | "{Label} was deleted from {source}" |
| `template_rejected` | blocker | Template status is rejected | "Template {name} was rejected by WhatsApp" |
| `form_not_published` | blocker | WhatsApp form is in draft | "WhatsApp form {name} is not published" |
| `sheet_no_access` | blocker | Sheet access revoked | "Glific can't open the sheet {name}" |
| `target_deleted` | blocker | Collection, staff contact or sub-flow no longer exists | "{Name} no longer exists" |
| `outside_24h_no_template` | blocker | A plain message follows a wait longer than 24 hours | "{Step} would be refused by WhatsApp" |
| `keyword_clash` | blocker | A keyword is used by another live flow | "The word '{kw}' already starts {flow}" |
| `reply_no_exit` | advisory | A reply option or category has no next step | "{n} replies have nowhere to go" |
| `saved_info_may_be_empty` | advisory | Chip in may-be-empty state with no fallback | "{Label} can be empty here" |
| `translation_missing` | advisory | A message lacks text for an enabled language | "{Language} is missing for {n} messages" |
| `template_pending` | advisory | Template status is pending | "Template {name} is waiting for WhatsApp" |
| `loop_limit` | advisory | A loop could exceed the repeat limit | "{Step} could repeat more than {limit} times" |

Every finding also carries a `why` sentence written from the recipient's side, for example "People would see a blank in the message."

### 5.2 Row behaviour

- **Grouping.** Findings with the same `code` collapse into one row with a count. Expanding shows one line per step.
- **Order.** Blockers first. Within a level, sort by severity: delivery failures (templates, 24-hour rule, webhooks, missing targets) above content problems.
- **Show me.** Clicking a row centres the canvas on the step, outlines it (red for blocker, amber for advisory) and opens its editor at the field. The panel stays open.
- **Resolution.** A row disappears as soon as its check passes. No manual "mark as done".
- **Fix all with AI.** Shown on grouped rows with two or more steps. It renders ghost steps on the canvas and a bar: "{n} changes proposed. Nothing has changed yet." with Apply all, Review one by one, Discard. Script this for `reply_no_exit` only.
- **This is intended.** Advisory rows only. Optional note. Moves the finding to "Set aside". It returns if the step changes.
- **After go-live.** Checks keep running on the live version. A new blocker on a live flow changes the pill to "Live · 1 problem" and raises an in-editor notification.

## 6. Try sheet

A dialog opened by "Try it" or "Try". Title "Try this draft". Subtitle "No keyword, no publishing, no copy of the flow. Nothing here reaches real contacts." Four option cards; the first is preselected.

### 6.1 Here in the editor

- Opens the existing preview against the draft.
- Each run starts with a clean sample contact. A "Preview as" switch offers at least two sample contacts, one with missing profile data.
- The current step is highlighted on the canvas as the conversation moves.
- Under each bot message, one quiet line explains the route: "Went to Other because 'yess' did not match Yes or No." Full logs sit behind "Show details".
- Webhook steps offer: use real call / pretend it worked / pretend it failed. Wait steps offer "Jump ahead {duration}".
- "Start again" resets the contact.
- On close, add or update a TryRecord of kind `editor` with the paths covered.

### 6.2 On my WhatsApp

- If the user profile has a number: one button "Send it to +91 •••• 4821". Otherwise a QR code and link carrying a one-time code such as "try 7K2M". Show "Expires in 24 hours. This is not a keyword."
- Simulate the phone in a small WhatsApp-style frame. The first message is: "You are trying a draft of {flow}. Only you can see this. Send STOP TEST to leave."
- The editor mirrors the run with the same step highlight and route lines.
- Trial accounts see "Try on the web" in place of this option. It opens the web channel preview. No paywall.
- Adds a TryRecord of kind `whatsapp`.

### 6.3 Invite others

- Pick staff from a list (mock three people) or "Copy link".
- Options with defaults: language (the tester's own), start as (sample contact), link valid 7 days, optional note.
- "Send invitations" adds a TryRecord of kind `invite` in a "waiting" state. After a mocked delay, fill it with paths and one note on a step.
- Notes appear as comment markers on the step and as a list in the panel, each with Resolve.
- "Ask them to try again" appears on the record once the draft changes.
- "Stop access" ends the links.

### 6.4 Run scenarios

- First open: show four AI-proposed scenarios in plain words, each editable and removable, plus "Add scenario".
- "Run all" sets each to pass or fail after a short delay. Script one failure while a `reply_no_exit` finding exists; all pass once it is fixed.
- A failed scenario has "Replay", which opens the editor preview at the failing step.
- Scenarios are saved on the flow. After any draft edit, re-run them in the background and update the panel line: "4 of 4 scenarios still pass".
- Adds or updates a TryRecord of kind `scenarios`.

## 7. AI review

Started from the panel. Never blocks.

- Six passes, all ticked by default: Does it do the job, Clear for the reader, Languages, WhatsApp rules and cost, Safe and respectful, Easy to maintain.
- If `purpose` is empty and "Does it do the job" is ticked, ask for one sentence first and save it.
- While running, show one row per pass with a spinner, then "Looks good" or "{n} suggestions". The editor stays usable.
- Results are findings with level `suggestion`, grouped by pass, at most five per pass with "Show more".
- Each suggestion has Show me, Apply (a ghost edit to accept or discard) and Not needed. "Not needed" is remembered until that step changes.
- Keep one summary line: "AI review: {date}, 6 passes, {a} applied, {b} set aside".
- Script two or three suggestions per pass for the sample flow.

## 8. Go-live sheet (first launch)

Opened by "Go live". If blockers exist, the main button is "Fix N things", so this sheet cannot open with blockers. One dialog, three parts, one scroll.

**Part 1, How people start this flow.** Three checkboxes, any combination:
- "They send a word": a keyword input. Check each keyword as typed. On a clash show inline: "'{kw}' already starts {flow} (live). Choose another word, or open that flow." Link "See all keywords" opens a list of every keyword and its flow.
- "We send it to them".
- "Another flow starts it".

A flow with no keyword is valid.

**Part 2, How it behaves.** Shown only when `settings` is null.
- "If someone types another keyword while in this flow": Switch to that flow / Ignore it and stay here.
- "Run quietly in the background": No / Yes.
- Helper: "Asked once. Change later from the flow menu."

**Part 3, Before you go live.** Read-only summary from `readiness`: checks, tried (who and paths), scenarios, AI review, languages. Each missing item has a link that does it now.

Buttons:
- Tried at least once: "Not yet" and **Go live**.
- Nothing tried: the summary card turns amber, and the buttons are "Not yet", "Try it first" and **Go live without trying**. That button asks for one more confirmation.
- Org setting "Require a test run before going live" (a toggle in prototype settings, default off): when on, the go-live button is disabled with the reason shown.
- A pending template: add the choice "Go live automatically when WhatsApp approves". Choosing it sets status `waiting`. Provide a prototype control to simulate approval (goes live, notification) and rejection (back to `not_live` with a `template_rejected` blocker, notification).

On confirm: create Version 1 with author, time and the readiness as evidence; clear the draft; set status `live`; switch the dialog to launch actions.

**Launch actions** (same dialog, title "{Flow} is live. What next?"): Copy link, Download QR code, Send to a collection (shows number of people and an estimated cost in rupees), Add to another flow, Done.

The same four actions live permanently under **Share and start** in the flow menu and behind the "Share" main button.

## 9. Changing a live flow

1. Opening a live flow shows the live version read-only with a green bar: "This flow is live. {n} people are in it now." and a **Make changes** button.
2. Make changes creates the draft (or reopens it). The bar turns amber: "You are editing a draft. The live flow is not affected." Add a Draft / Live switch to compare, and a "Discard draft" action that confirms with the number of changes lost.
3. Every edit autosaves and appends to the draft history. Undo history survives a reload (persist in local storage for the prototype).
4. Steps that differ from the live version get an amber outline and a "Changed" label.
5. Sections 5, 6 and 7 work on the draft exactly as for a new flow.
6. "Review and update" opens the update sheet.

### 9.1 Update sheet

One dialog, title "Review and update".

- **What changed.** Plain-language lines computed from the diff between draft and live: steps added, removed, reworded, keywords changed. Each line expands to before and after. (Script the wording; compute the list from the real diff.)
- **Who and what is affected.** "{n} people are in this flow now", "Used by {k} keywords, {s} scheduled sends, {p} parent flows", scenario status, and any change-specific warning (for example removing a keyword that is in use).
- **People in the middle of the flow.** Radio: "Let them finish the version they started" (default) / "Move them to the new version now".
- **What is this update for?** Optional text, prefilled from the change summary.
- Buttons: "Not yet" and **Update live flow**.

If only message wording changed and all scenarios pass, collapse the sheet to the change summary, the note field and the button.

On confirm: create the next version, clear the draft, notify other editors, and show a "Since updating" card in the panel for 24 hours (mock: started, completed, errors, compared with the previous version).

### 9.2 Going back

- After an update, the live bar and each row in version history offer "Go back to version {n}".
- It asks one question: "Make version {n} live now" or "Open version {n} as a draft".
- The replaced version stays in history, so going back can itself be reversed.

### 9.3 Turn off and delete

- "Turn off" in the flow menu lists what depends on the flow and how many people are mid-flow before confirming. Status becomes `off`.
- Delete runs the same dependency check. A live flow cannot be deleted in bulk.

## 10. Notifications

Show publish-related notifications inside the editor (a toast plus an entry in the notification list): template approved or rejected, flow went live automatically, a tester left a note, a new blocker on a live flow, another editor updated the live flow.

## 11. Copy and style

- Use the UI strings in this spec as written. Put every string through the existing translation layer (Hindi first). No "publish", "validate", "error count", "revision" or "environment" in the UI.
- Sentence case. No emoji.
- Follow the Glific design system: Heebo; text `#073f24`; brand green `#119656`; page `#f8faf5`; cards white with 12px radius; pill-shaped buttons. For white text on green use a shade that passes 4.5:1 contrast.
- State is never shown by colour alone: pair it with words and an outline.
- All dialogs trap focus, close on Esc and return focus to the control that opened them. Touch targets at least 44px.

## 12. Sample data for the prototype

Seed one flow, "Enrolment", so every state is reachable:

- Blockers: a deleted contact field used in a message; a rejected template after a 2-day wait; a keyword used by another live flow.
- Advisories: four replies with no next step (grouped); Marathi missing for two messages.
- One pending template available to swap in, to demonstrate `waiting`.
- Languages English and Hindi enabled; Marathi enabled but incomplete.
- Mock numbers: 42 people in the flow, 11 paths.
- A "Start over" control and a prototype-only menu to jump to each of the eight states in section 4.

## 13. Out of scope

- Real backend calls, real WhatsApp sends, real AI.
- Separate test and live environments, branching, traffic splits.
- Reusable sub-flow design and flow folders.
- Per-flow analytics beyond the mocked "Since going live / updating" card.
- Individual logins and permissions. Use one mock user name for "author".
- MCP or agent access. Keep `readiness` and the stage actions (check, try, request go-live, update, go back) as plain functions over `FlowState` so they can be exposed later.

## 14. Acceptance criteria

1. With the seeded flow, the pill reads "Not live yet · 3 to fix" and the main button reads "Fix 3 things". No go-live action is reachable.
2. Fixing a blocker removes its row and lowers the count with no manual dismissal. Advisories never change the count.
3. The four unanswered replies show as one row. "Fix all with AI" shows a proposal that changes nothing until Apply all.
4. With no blockers and nothing tried, the main button reads "Try it". After any one kind of trying it reads "Go live".
5. Editing the draft after trying returns the main button to "Try it".
6. A draft can be tried in the editor and on the simulated WhatsApp without adding a keyword to the flow.
7. Each route line in the preview names the reply and the rule that decided the path.
8. Saved scenarios re-run after an edit and the panel reports how many still pass.
9. Go-live with nothing tried needs a second confirmation. With the org setting on, it is blocked.
10. Going live with a pending template can be set to wait, and the simulated approval makes the flow live and notifies the user.
11. After go-live the dialog shows the four launch actions, and the same actions are reachable later from the flow menu.
12. A flow with no keyword can go live and its Share and start screen does not dead-end.
13. Editing a live flow never changes the live version until "Update live flow" is confirmed. The Draft / Live switch shows both.
14. The update sheet lists what changed, how many people are in the flow, and where the flow is used.
15. After an update, "Go back to version N" restores the previous version as live or as a draft, and the replaced version remains in history.
16. The flows list shows the same status words as the pill and who last edited.
17. The word "Publish" appears nowhere in the UI.
18. Every string goes through the translation layer; all dialogs work by keyboard.

## 15. Open questions (do not block the prototype)

Mock these and leave a `TODO(engineering)` at each:

- Whether a draft can run for specific numbers on WhatsApp while another version is live.
- What happens today to contacts mid-flow on republish, and which of the two options in 9.1 the backend can support.
- Whether test runs can be flagged out of results, exports and profile updates.
- Whether template status arrives as an event to drive `waiting` and live dependency checks.
- Whether restoring an older version as live fits the current revision model.
- The cause of lost draft changes reported in research. Autosave trust depends on it.
