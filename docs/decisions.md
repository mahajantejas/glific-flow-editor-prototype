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
| 26 | A broken chip blocks publishing; other errors still allow "Publish anyway". | A broken reference is the one error where the contact is certain to see raw text. |
| 27 | New components follow glific-frontend's shape: a folder per feature, one component per file, named arrow-function exports, a `Props` interface. | New code should be the easiest code to port; older files were left as they are. |

## Declined for now

- A Claude-style collapsible left panel.
- A sketch of the publishing journey for changed translations.
