# Issues

**Purpose.** Find problems while building, not at publish time.

**Code.** `validate` in `src/common/FlowEngine.ts`; panel in `src/containers/Flow/FlowPanels/FlowPanels.tsx`.

## Behaviour
- The header's Issues button shows a count and opens a side panel. Each issue jumps to its step.
- Errors block a clean publish; warnings do not.
- Where a repair can be proposed, the issue has a button: Suggest a fix, Auto translate, Translate again.
  Proposed repairs go through the assistant's keep-or-discard review.

## Checks in the prototype
| Check | Level |
|---|---|
| The flow has no steps | Error |
| The flow does not start by sending a message | Warning |
| A step's own required fields or limits are not met | Error |
| A step is not connected to the flow | Warning |
| A branch path other than Other leads nowhere | Error |
| The Other path leads nowhere (fix offered) | Warning |
| A rule accepts only "yes" or only "no" (fix offered: common variants) | Warning |
| A rule has no value | Error |
| Texts not translated into the language being viewed (fix offered) | Warning |
| A translation is out of date (fix offered) | Warning |

## Acceptance criteria
1. The count in the header always equals the number of items in the panel.
2. Selecting an issue selects and centres its step.
3. Issues update as the flow changes, without a manual refresh.
4. A proposed fix never changes the flow without the user keeping it.

## Open question
Whether these checks should come from the backend, mirror it, or sit beside it. See
`docs/integration-notes.md`.
