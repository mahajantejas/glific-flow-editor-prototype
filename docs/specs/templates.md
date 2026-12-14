# HSM templates

**Purpose.** Apply for a WhatsApp template, follow it to a decision, deal with what WhatsApp decided, and
add its other languages, all without leaving the flow.

**Code.** `src/containers/HSM/TemplateManager/` (`TemplateManager` list and library, `TemplateWizard`
the application form, `TemplateDetail` status and next steps, `LanguageEditor` one more language,
`TplPreview`). The rules live in `src/common/Templates.ts` and are tested in `Templates.test.ts`.

## Where it starts
- Send Message → Template (HSM): pick a template in the search box, **Apply for a new template**, or
  **See all templates and their status**. The workspace replaces the step editor while open; "Back to the
  step" returns to it with the step's unsaved draft intact.
- **A new template starts in the library.** "Apply for a new template" and "New template" both open the
  library of ready-made templates, with **Write my own** and **Draft with AI** at the top for anything
  the library does not cover.

## The library
- Each card shows the template as the contact sees it, its category, use case, kind and the languages it
  is ready in. **Use this template** opens the application already filled in: it can be submitted as it
  is, or reworded first.
- Three filters, all showing everything by default: kind (chips), **use case** and **language**. Choosing
  a language shows the cards in that language and starts the application in it.
- A step that uses a template shows its category and status. A rejected or failed one has **Edit and
  resubmit** right there; a pending one has **See where it stands**; one whose category WhatsApp changed
  says so and links to the options.

## Choosing a template
- Every approved or pending row in the list has a **Use this** button; one click puts it in the message
  and returns to the step. The template the step already sends is marked "In this message".
- The detail panel keeps the template's name and **Use this template in the message** pinned at the top
  however far it is scrolled. A template that cannot be used says why in the same place.

## Journey 1: apply, then know the status and the category
- **Apply.** Name, language, category, attachment, body, footer, and "What can the contact do with it?"
  (see Kinds). Problems are listed as you type and the button stays off until they are gone.
- **Category** and the kind of button are small buttons on one line; what each means shows in a bubble on
  hover or keyboard focus. WhatsApp may move a template to another category instead of rejecting it. That
  is how WhatsApp works, so it is stated in one line and not asked.
- **Attachment** (None, Image, Video, Document) is WhatsApp's media header, named for what the contact
  gets. A short title line (WhatsApp's text header) can be added instead of an attachment.
- **Draft with AI** opens Glific AI beside the form. The user says what the template is for, gets three
  wordings with numbered variables and example values, and picks one; it lands in the form, still
  editable. One-time code messages are not drafted (WhatsApp writes them).
- **After submitting** the template opens on its status: what was submitted and as which category, that the
  decision arrives here and in notifications, and that it can already be placed in the flow. "Check with
  WhatsApp now" asks for the latest status.
- **The list** shows status and category on every row, filters by status and by category, searches, and
  has a "Needs you" filter for anything waiting on the user: rejected, failed, category changed, or a
  rejected language. Each such row says why in one line.
- **Every decision is a notification** (the bell), whether or not the workspace is open.
- The template shows its three stages (submitted, in review, decided) with their times. The longer log of
  every event is still kept on the template but no longer shown: it crowded the panel.

## Journey 2: change a template after WhatsApp's decision
- **Rejected.** "Edit and resubmit" (from the step or the template) opens the form with WhatsApp's reason
  pinned at the top and the part it is about flagged. The same name and language are kept, so flows keep
  pointing at it. It cannot be submitted again unchanged. When the reason is the category, one button
  switches it.
- **Failed** (the submission never reached WhatsApp): "Submit again", unchanged is fine.
- **Category changed** (approved, but as Marketing instead of Utility; or moved later). The template says
  what changed in practice (price, limits) and offers two ways forward: **Keep it as Marketing**, or
  **Make a Utility version**, which opens a new template pre-filled from this one with advice on wording.
  The original keeps sending until flows are switched to the new one.
- **Approved and you want different wording.** "Change it (as a new template)": same route, a copy under a
  new name (`name_v2`).
- **Delete** asks first, and says which flow would stop sending and that the name is blocked for 30 days.

## Journey 3: add a language
- From the template: "+ Add a language", or one tap on a language it is "Not yet in".
- The editor shows every piece of wording beside its original: title, body, footer, each button
  label. The variables can be dropped in with a tap. A list says what stays the same in every language
  (variables and examples, media, link, phone number, form, category).
- It cannot be submitted until everything is translated and the variables match the original's.
- Each language has its own status. A rejected one shows its reason and "Edit and resubmit"; any can be
  removed. Until a language is approved, contacts who chose it get the original.
- Languages can be added once the original is submitted (not while it is rejected or failed).

## Journey 4: kinds of template
| Kind | What is asked |
|---|---|
| Text only | Body, optional title line and footer |
| Image, video or document | An attachment, with a link to an example file for the reviewer |
| Quick replies | Up to 3 labels, all different. Each becomes a path in the flow |
| Link or phone call (call to action) | One website link and one phone number at most. A link may end in `{{1}}` and then needs an example |
| WhatsApp form | A published form to open, and the button label. Draft forms are listed but cannot be chosen |
| One-time code (Authentication) | WhatsApp's fixed wording, optional security line and expiry, a "Copy code" button, an example code |

One kind of button per template. The library has at least one starting point of every kind and can be
filtered by kind, use case and language.

## Acceptance criteria
1. Only Approved templates can be sent; others can be opened, read and placed in a step.
2. A template whose body starts or ends with a variable (one-time codes excepted), whose variable numbers
   have gaps, or that lacks an example value or example media, cannot be submitted, and the reason is shown.
3. A rejected template cannot be submitted again without a change. A failed one can.
4. An approved template's category is never edited in place; the route is a new template.
5. An added language must translate every piece of wording and use exactly the original's variables.
6. Returning from the workspace restores the step editor with its unsaved draft intact.
7. Limits: header and footer 60, button text 25, 3 quick replies, one link and one phone button.
8. A template whose category WhatsApp changed shows as "Worth a look" in the readiness panel until the
   user keeps the category. It never stops a flow going live.

## Not in the prototype
- The "Prototype only" buttons play WhatsApp's decision: approve, approve in another category, reject for
  wording or for category, move an approved template to Marketing, approve or reject a language.
- "Check with WhatsApp now" and "Check statuses" call `syncTemplates()`, which changes nothing here.
- The library entries (and which of them exist in Hindi), their use cases, rejection wording and the
  advice on Utility wording are illustrative.
- "Draft with AI" is scripted: `draftTemplates()` wraps the user's sentence in three fixed patterns.
- The forms list is three sample forms. Making and publishing a form is outside this prototype.

## To confirm with engineering
- ❓ Whether the provider lets a rejected template be edited in place under the same name (assumed yes).
- ❓ Whether an approved template's wording can be edited in place, and whether it keeps sending while
  the edit is in review. The prototype avoids the question by always making a new template.
- ❓ How a WhatsApp form's answers reach the flow. The prototype says "as a reply; add Wait for Response".
- ❓ The value for a link ending in `{{1}}` is not yet asked for in the step.
- ❓ Whether the provider reports a category change as an event, and with the previous category.
- Not covered: mixing quick replies with link/phone buttons, carousels, catalogue and limited-time-offer
  templates, location headers, templates paused or disabled by WhatsApp for low quality.
