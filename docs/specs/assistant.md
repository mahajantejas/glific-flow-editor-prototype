# AI assistant

**Purpose.** One place to ask AI to build, check, explain, translate, or help with a step.

**Code.** Panel in `src/containers/Flow/FlowAssistant/FlowAssistant.tsx`; answers from `src/api/ai.ts`.

## Behaviour
- A side panel on the right, opened from the right rail or from a step's Ask AI buttons. It is the only AI
  chat in the editor.
- **With no step open**, suggested prompts: Build the next part of this flow, Check this flow for problems,
  Explain this flow.
- **With a step open**, the panel says "Asking about <step> #<id>" and offers: Use the output, Common
  mistakes, Show an example, and (for message steps) Help me write it. Typed questions are about that step
  and what is filled in so far.
- **Help me write it** asks for one sentence about the message, then offers three wordings. Choosing one
  puts it into the open step's draft, where it can still be edited.
- **Drafting a template.** "Draft with AI" in the template application opens the panel beside the form
  (the form moves over; nothing sits on top of anything). The panel says it is drafting a new template,
  offers three example requests, and answers every description with three wordings. "Use this in the
  template" puts one into the form.
- **Changes are proposals.** Steps the assistant adds or changes are drawn dashed on the canvas. Each can be
  kept or discarded; a bar offers Keep all / Discard all. A "Needs you" list links to steps that want a
  decision.
- "Let AI test this flow" in the Review panel opens this panel with a test card: three steps, the scenarios and
  the suggestions. It never changes the flow.

## Acceptance criteria
1. No assistant change is final until the user keeps it; discarding restores exactly what was there.
2. With a step open, the panel always names the step it is answering about.
3. A chosen draft lands in the open step's unsaved draft, not directly in the flow.
4. The panel and the step editor never overlap.
5. Every assistant change is one undo step.

## Not in the prototype
- Everything is scripted (see `docs/integration-notes.md`). The label "scripted demo" in the panel header
  says so and should go when a model is connected.
