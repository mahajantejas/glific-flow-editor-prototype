# HSM templates

**Purpose.** Find, create and follow a WhatsApp template through approval without leaving the flow.

**Code.** `src/containers/HSM/TemplateManager/TemplateManager.tsx`.

## Behaviour
- From Send Message → Template (HSM): pick an approved template in a search box in the step, or open
  "Create or manage templates". The workspace replaces the step editor while open; "Back to the step"
  returns to it.
- **Browse** with status filters: Approved, Pending, Rejected, Failed, Deleted. A small library of starting
  points.
- **Create**: category, language, optional header (text, image, video, document), body with numbered
  variables and an example value for each, optional footer, quick-reply buttons or link and phone buttons.
  Problems are listed as you type.
- **Submit** for approval. The detail view shows a timeline (submitted, decided), the status, and the reason
  for a rejection or failure in plain words with what to do next.
- **Edit and resubmit** a rejected template. **Add a language**, approved separately. **Delete**.
- Using a template in a step: fill each variable; the preview shows the result.

## Acceptance criteria
1. Only Approved templates can be used in a step; others can be opened and read.
2. A template whose body starts or ends with a variable, or whose variable numbers have gaps, cannot be
   submitted, and the reason is shown.
3. An added language must have the same number of variables as the original.
4. Returning from the workspace restores the step editor with its unsaved draft intact.
5. Limits: header and footer 60, button text 25, 3 quick replies, one link and one phone button.

## Not in the prototype
- "Approve it" / "Reject it" are demo buttons that play WhatsApp's decision.
- The library entries and rejection wording are illustrative, not WhatsApp's.
