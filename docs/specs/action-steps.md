# Action steps

**Purpose.** Everything a flow does besides messaging and branching.

**Code.** Declared in `src/common/StepRegistry.ts`, rendered by the shared step editor.

## Steps
| Step | What it does | Paths |
|---|---|---|
| Update Contact / Update Several Contact Fields | Set name, language or a custom field | Next |
| Add to Collection / Remove from Collection | Collection membership | Next |
| Manage Profile | Create, switch or deactivate a profile | Success, Failure |
| Update WhatsApp Group | Set a WhatsApp group field | Next |
| Save a Flow Variable / Save Several | Store a value for later steps | Next |
| Google Sheet | Read a row, or write a row | Success, Failure |
| Call a Webhook | HTTP call with headers and body | Success, Failure |
| Ask ChatGPT, Ask AI Assistant, Read an image with AI, Voice note to text, Text to voice note, Find address from location, Generate a certificate | Built-in functions, each with its own named fields | Success, Failure |
| Open a Support Ticket | Topic, note, optional assignee | Success, Failure |
| Enter Another Flow | Run a flow and come back | Complete, Expired |
| Start Someone Else in a Flow | Start a flow for staff or a collection | Next |
| Notify Staff | Message staff, plain or by template | Next |

## Behaviour
- Built-in function steps replace "webhook with method FUNCTION": each has labelled fields instead of a JSON
  body, and lists the variables it produces.
- **Ask AI Assistant**: pick an existing assistant from a list showing its instructions and files, or create
  one inline (name, instructions, model, files) and it is selected at once.
- **Google Sheet**: pick sheet and tab; for writing, one field per column, by column name.
- Each step shows what it saves and an example of using it later.

## Acceptance criteria
1. Every step with Success / Failure paths flags an unconnected Failure path in the readiness panel.
2. A function step exports as a `call_webhook` action with method `FUNCTION` and a JSON body built from its
   fields.
3. Creating an AI assistant inline selects it in the step without leaving the editor.
4. Google Sheet writing shows the sheet's real column names.

## Verify
- Function names, parameters and outputs in `FUNCTIONS` were written from memory of the Glific docs.
- Whether the backend can return a sheet's tab and column names.
- Labels and the "Add labels" step are intentionally absent.
