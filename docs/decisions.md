# Design decisions

A short log of what was decided and why. Newest at the bottom. Add a line when a pull request settles a
design question.

| # | Decision | Why |
|---|---|---|
| 1 | One action per step. Glific lets one node hold several actions; here each step does one thing. | People in research read a stacked node as one step and missed the later actions. A chain of single steps is easier to read and to rearrange. |
| 2 | The step editor is a floating window over the canvas, and changes apply only on "Save step". | Keeps the flow visible while editing, and makes it safe to explore a step without changing the flow by accident. |
| 3 | Node names follow Glific's design patterns ("Branch by…" rather than "Split by…"); search still finds the old wording. | Plain words for new users without stranding existing ones. |
| 4 | Labels and the "Add labels" step are left out. | Requested: labels are being retired. |
| 5 | Every step shows its ID on the canvas, click to copy. | Support and teammates refer to steps by ID; it was hidden before. |
| 6 | Issues are checked as you build, not only on publish, and each issue jumps to its step. | Publishing was the first moment people learned a flow was broken. |
| 7 | A translation is flagged as out of date when the default-language text it was made from changes. | Changed source text silently left old translations live. (An earlier attempt at a different flagging was reverted; this is the version that stayed.) |
| 8 | The assistant proposes changes on the canvas, dashed, and the user keeps or discards each one. | The user stays in control; nothing an AI does is final until accepted. |
| 9 | Send Message asks one yes/no question: "Do you want to make it interactive?" | "How can the contact reply" read like a validation step (team feedback, round 7). |
| 10 | A message that becomes interactive is a "Send Interactive Message" step. | Matches what Glific sends and how the team already talks about it. |
| 11 | Google Sheet-driven options exist only in a step added as Send Interactive Message, not in Send Message. | Sheets plus interactive options in one node was too much (round 7 and the round after). |
| 12 | A plain message may be media only (audio, sticker, PDF). Text is required only when there is no media. | Media-only messages are common and were blocked. |
| 13 | Adding media is one dropdown and a link field, with a cross to remove. No pills. | The pill row took too many steps. |
| 14 | Optional fields sit in a collapsed "More options"; helper text was cut by roughly a quarter; each step links to the docs. | Less clutter in the editor. |
| 15 | There is one place to talk to AI: the side panel. No AI chat inside a step. | An in-step chat was built and rejected: two chat places were confusing. The step's AI buttons open the side panel already on that step. |
| 16 | "What comes next" hints show only on a saved, unconnected step on the canvas and at the top of the step menu. | Inside the editor they added noise before the step was even saved. |
| 17 | Step menus open where they fit on screen and follow their anchor. | The menu was being cut off at the bottom of the screen. |
| 18 | Clicking a connector shows only a remove button. Hovering only highlights. | The "From → To" label was too much information. |
| 19 | No window on top of a window. Creating an interactive message, template or AI assistant happens inline in the step; the full template workspace replaces the step while open. | Modal-on-modal was disorienting. |
| 20 | The repo keeps HeroUI and Tailwind rather than rewriting to MUI. | A rewrite would change how things look and behave, and this repo is a reference, not production code. Differences from glific-frontend are listed in the README. |
| 21 | All data access goes through `src/api`; AI answers come back as the same edit operations a live model would emit. | So engineering can connect the backend and Glific AI without touching the interface. |
| 22 | Flows are stored as Glific flow JSON. The one-action-per-step model lives only in the editor's memory, with a converter at the edge. | Keeps the design (decision 1) without inventing a second storage format, and keeps existing flows loadable. |
| 23 | Saved info is shown as chips over the stored expression string; nothing about the stored flow changes. | Existing flows open and run unchanged, and the backend needs no work for the picker itself. |
| 24 | A fallback is written into the text as `<%= @path \|\| "text" %>`. | It is the one form Glific's engine already evaluates, so the fallback works at run time and survives export. |
| 25 | The chip input is built on Lexical. | glific-frontend already uses it, and it gives one-key delete, undo and caret handling that a hand-made editable area gets wrong. |
| 26 | Only blockers stop a flow going live: a deleted field, collection or flow, a rejected template, a keyword another live flow uses, a sheet without access, an unfinished step. Everything else is advice. | People stop reading a list where everything is red. Replaces the earlier rule (a broken chip blocks, other errors allow going live anyway). |
| 27 | New components follow glific-frontend's shape: a folder per feature, one component per file, named arrow-function exports, a `Props` interface. | New code should be the easiest code to port; older files were left as they are. |
| 28 | One readiness object per flow version, worked out in one place and read by the pill, the panel and every sheet. | Two surfaces that count differently is how the old editor lost trust. |
| 29 | A live flow is only changed through a draft, and every go-live makes a numbered version that can be made live again. | An edit should never reach contacts by accident, and a bad update needs a way back. |
| 30 | An approved template is never edited in place. A change, including getting back to a cheaper category, is a new template that starts as a copy. | WhatsApp does not let an approved template change category, and the original keeps sending while the new one is reviewed. One rule for every provider. |
| 31 | A category WhatsApp changed is "Worth a look", not "Must fix", and stays flagged until the user says "keep it". | The message is still delivered; what changes is the price. People asked to know, not to be stopped. |
| 32 | A language variant is written on its own screen with every piece of wording beside the original. | A body-only box in a side panel left footers and buttons untranslated (team feedback on the HSM journeys). |
| 33 | A template has one kind of button, chosen by what the contact should be able to do. | Matches what Glific sends today and keeps the choice to one question. |
| 34 | AI proposals sit on the canvas as dashed steps and are ignored by checks, versions and the diff until applied. | The AI never changes the flow without acceptance. |
| 35 | Three states: Draft, Test version, Live. The draft always exists and is what the canvas shows; numbered versions are frozen copies. Replaces the status pill and its stages (and decision 28's readiness object). | A pill with eight states had to be learned. "What will my users get, what is my team trying, what am I editing" needs no explanation. |
| 36 | The action bar never changes: Preview draft, version summary, Publish, Review. | Buttons that change label with state were the main source of "where do I press". |
| 37 | Testing is optional. With no "Must fix", both publish buttons are enabled; nothing asks "are you sure" about not testing. | Blocking on tests taught people to click through. Only real errors stop publishing (decision 26). |
| 38 | One test version at a time, on a test keyword (`test_` + first keyword) with an on/off switch. Tester notes, one-time codes and invitations are removed. | One link to send, and it keeps working when the test version is replaced. |
| 39 | The AI test only lists suggestions, in the Glific AI panel. No apply buttons, no "Fix all with AI". | This iteration the AI never changes the flow. |
| 40 | Going back makes the earlier version live again under its own number. | "Version 3 is live" is easier to follow than a version 6 that is a copy of 3. |
| 41 | Removed with the old journey: turning a live flow off, going live automatically when a template is approved, discarding a draft. | Out of scope for this iteration; a person presses publish. |
| 42 | Review and Publish are two panels in the same place: Review holds checks and the AI test, Publish holds the publish buttons, the live version's share options and the test version's link. | With everything in one panel, pressing "Publish" landed in the middle of a long list and the publish options were hard to find. |
| 43 | Draft history is part of Version history (inside the Draft card), not a toolbar button. | Two histories in two places raised the question of which one to look in. |
| 44 | A new template starts in the library; writing from scratch and drafting with AI are the two ways out of it. The library filters by kind, use case and language. | Most templates people need already exist in a form WhatsApp approves. Starting from a blank form was the slow path (team feedback on the HSM journeys). |
| 45 | The application does not ask whether WhatsApp may change the category. It says that it can. | WhatsApp does this by default; a checkbox suggested a choice that is not really there. |
| 46 | Choices with a long explanation (category, kind of button) are one-line buttons with the explanation in a hover bubble. | The cards with full text pushed the message itself off the first screen. |
| 47 | WhatsApp's media header is called "Attachment". The text header is a "title line" offered only when there is no attachment. | That is what it is to the person receiving it. |
| 48 | The template's event history is not shown. Its three stages with times are. | The list made the template panel cluttered (team feedback). |
| 49 | "Behind the draft" is one number per language, shown on its tab, and one small marker per step. Only languages the flow has been started in count, and the count is the same one Review uses. | The minimum that shows where translation has fallen behind without opening anything. |
| 50 | Translate lives in the language bar, and its dialog leads with one action: auto-translate everything untranslated. | The button belongs with what it acts on; most people open the dialog for that one thing. |

## Declined for now

- A Claude-style collapsible left panel.
- A sketch of the publishing journey for changed translations.
