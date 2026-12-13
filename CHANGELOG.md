# Changelog

One entry per tagged version, describing what changed in the design. Newest first.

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
