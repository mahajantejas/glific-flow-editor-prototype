# Send Message

**Purpose.** Send one WhatsApp message: text, media, or an approved template.

**Code.** `Composer` in `src/containers/Flow/NodeEditor/NodeEditor.tsx`; rules in `msgCheck`, `mediaOnly`,
`msgType` in `src/common/StepRegistry.ts`.

## Behaviour
- Two ways to write: **Write it here** or **Template (HSM)**.
- **Text.** WhatsApp formatting (bold, italic, strike), emoji, and `@` to insert a variable. A live preview
  shows what the contact sees. Character count against the 1,024 limit.
- **Media.** One row: a dropdown (No media, Image, Audio, Video, Sticker, PDF document, Upload a file, From a
  variable), a link field once a kind is chosen, and a cross to remove.
- **Media only.** With media attached, text is optional. The editor says "This goes out as <kind> only, with
  no text", and the canvas card shows "📎 Audio only" (or the kind).
- **Template.** Pick an approved template from a search box in the step and fill its variables. "Create or
  manage templates" opens the template workspace in place of the step (see `templates.md`).
- **"Do you want to make it interactive?"** No / Yes. Yes turns the step into Send Interactive Message with
  Buttons, List and Location (see `interactive-message.md`). No turns it back.

## Acceptance criteria
1. A step with neither text nor media cannot be saved; the message is "Write the message or attach media."
2. A step with media and no text can be saved and shows the "only" label on the canvas.
3. Choosing a media kind, entering a link, and removing it takes one control each.
4. Answering Yes offers Buttons, List and Location and does **not** offer Google Sheet options.
5. Only templates with status Approved can be chosen.
6. The preview matches the saved message, including formatting and media kind.

## Verify
- Whether Glific sends text together with an audio or sticker attachment, or drops the text.
- Outside the 24-hour window a plain message is not delivered; the editor says so in help but does not block.
