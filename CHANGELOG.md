# Changelog

One entry per tagged version, describing what changed in the design. Newest first.

## Unreleased: HSM template and translation feedback

Waiting for review. Changes from the team's feedback on the HSM journeys, plus three on translation.

- **Templates: less on the screen.** The history list is gone from a template; its three stages and their
  times stay.
- **Template library.** Two more filters next to the kinds: use case and language, both showing everything
  to begin with. Choosing a language shows the ready-made templates in that language.
- **Applying starts in the library.** "New template" opens the library first, with "Write my own" and
  "Draft with AI" at the top. A ready-made template opens already filled in and can be submitted as it is.
- **The application form.** The "let WhatsApp change the category" checkbox is removed (it happens anyway,
  and the form says so in a line). Category and kind-of-button are small buttons whose explanations show
  on hover. "Header" is now "Attachment" (none, image, video, document), with a title line as the
  alternative. "Draft with AI" opens Glific AI beside the form: describe the message there, pick one of
  three drafts, and it lands in the form.
- **Translate** moved from the header into the language bar. Its dialog now leads with one recommended
  action, "Auto-translate everything untranslated", with per-language progress below and the spreadsheet
  options folded away.
- **Languages that are behind the draft.** Each language tab shows how many texts it is behind, and each
  step shows which languages are behind on it (`HI`, `MR`); clicking one opens that step's translation.

## Unreleased: HSM template journeys

Waiting for review. Becomes the next `v0.x-hsm-template-journeys` tag once merged.

- **Applying and knowing where it stands.** The application asks for the category in plain words and
  whether WhatsApp may change it instead of rejecting. After submitting, the template says what happens
  next, every decision arrives as a notification, and each template keeps a history. The list shows
  category and status on every row, filters by both, and has a "Needs you" filter.
- **Changing a template after the decision.** A rejected template opens for editing with WhatsApp's reason
  at the top and the part it is about flagged, straight from the step; it cannot go back unchanged. When
  WhatsApp approves a template in another category, the template says what that costs and offers to keep
  it or make a reworded version. Approved templates are changed by making a new one, never in place.
- **Languages.** Adding a language is its own screen with every piece of wording beside the original:
  header, body, footer and each button. Each language has its own status; a rejected one can be fixed and
  resubmitted, and any can be removed.
- **Every kind of template.** Text, media header (with an example file), quick replies, link and phone
  buttons (a link can differ per contact), WhatsApp form buttons, and one-time codes. The library has a
  starting point for each kind.
- Deleting a template now asks first. A template made from "New" in Send Message to Staff is a complete
  template (it used to break the template list).
- Saved prototype state from before this change is not loaded (the template data changed shape).

## Unreleased: journey to live

Waiting for review. This becomes `v0.4-publish-journey` once merged.

- The header now has one status pill and one main button that always says the next thing to do: fix what
  must be fixed, try the draft, go live, share, or review and update.
- A readiness panel replaces Issues. Only "Must fix" items stop a flow going live; "Worth a look" items and
  AI suggestions never do. Four replies with nowhere to go show as one row, with "Fix all with AI" proposing
  changes that do nothing until applied.
- "Try this draft" replaces Preview: in the editor, on a simulated WhatsApp with a one-time code, by inviting
  teammates, or with saved scenarios. No keyword is needed to try a draft.
- Going live is a sheet in three parts, asked in full the first time only. A flow waiting on a template can
  go live by itself when WhatsApp approves it. Afterwards: copy link, QR code, send to a collection, add to
  another flow.
- A live flow is never edited directly. "Make changes" starts a draft; "Review and update" shows what
  changed and who is affected; any earlier version can be made live again or opened as a draft.
- A flows list shows the same status words and who last edited each flow.
- The opening sample is now "Enrolment". A "Prototype" menu jumps to each state and plays the backend.
- The word "Publish" is no longer used. "Revisions" is now "Draft history".

## v0.3-variable-picker

- Contact details and answers now appear in a text as named chips ("Name", "Village") in place of
  `@contact.name`. Type `@`, or press "Add saved info", to pick one from a searchable list with an example
  value beside each.
- Each chip can be given a fallback ("If it doesn't exist, send this instead") and, for answers with rules, a
  choice between what the contact typed and the option it matched.
- The list greys out answers that are asked later in the flow, and warns when an answer may be missing
  because some paths skip the question.
- "Preview as" lets a message be previewed as a contact with details missing, so an empty value is seen
  before a real contact sees it.
- If a step is deleted or renamed, messages that use its answer are kept in step: renamed answers update
  everywhere, and a deleted one turns its chips red and stops the flow from being published.
- People who prefer the old way can switch any field to plain text with the code button.

## v0.2-structured

Nothing changed in the design. The app looks and behaves the same as v0.1-baseline.

What changed is how the project is organised, so that developers can pick it up:

- The files are arranged the way the Glific product's own code is arranged.
- Everything that will one day come from the Glific backend or Glific AI (collections, templates, sheets,
  the assistant's answers, translations) now comes through one clearly marked layer with sample data behind it.
- Every piece of text on screen is listed in one file, so wording can be changed and translated in one place.
- Flows are now loaded and saved in Glific's own flow file format, and a flow keeps its ids when saved.
  A few mistakes in exported files were fixed along the way (for example the language codes for Marathi,
  Punjabi, Bengali and Kannada).
- Documentation was added straight after this tag: what each screen is ready for, a spec per feature, notes
  for connecting the backend, a log of design decisions, and working rules.

## v0.1-baseline

The prototype exactly as it was last published to the artifact, now kept in a repository.

The design at this point, briefly:

- A canvas of steps, one action per step, with every step showing its ID.
- A floating step editor where changes apply only on "Save step", with optional fields tucked away.
- Send Message with one yes/no question for making it interactive, media-only messages, and a single
  dropdown for adding media. Google Sheet-driven options live only in Send Interactive Message.
- Templates browsed, created and followed through approval without leaving the flow.
- One AI assistant, in a side panel, that builds, checks, explains and translates, and shows every change
  on the canvas to keep or discard.
- A phone preview with WhatsApp and web skins and a logs side panel.
- Translation progress per language, with out-of-date translations flagged.
- Issues checked while building; import from and export to Glific flow files.
- Connectors that show only a remove button when clicked; no window ever opens on top of another window.
