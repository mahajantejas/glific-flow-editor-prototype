# Draft history and flow settings

Going live, status and versions moved to [publish-journey.md](publish-journey.md).

**Code.** `src/containers/Flow/FlowPanels/FlowPanels.tsx`.

## Behaviour
- **Changes to this draft** (inside the Draft card of Version history; was the "Draft history" toolbar button): each change to the draft with time and author; Restore
  brings one back as a new change. Undo and this history survive a reload. Versions that went live are under
  More → Version history.
- **Flow settings** (click the flow name): name, keywords (checked against other live flows as you type),
  description, Is pinned, Skip validation. The two behaviour questions (another keyword, run in the
  background) are asked once on the go-live sheet and can be changed here afterwards. "Is active?" is gone:
  use Turn off in the flow menu. A live flow's settings can only be changed in a draft.

## Acceptance criteria
1. The status changes to Unpublished changes on the first edit after publishing.
2. Publish cannot be confirmed silently when errors exist: they are shown first.
3. Restoring a revision can itself be undone.
4. A duplicate keyword is flagged before the dialog is closed.

## Not in the prototype
- Saving and publishing go through the mock layer (`saveFlow`, and the publish functions in `src/api/publish.ts`), which keeps nothing after a
  reload. Revisions are this session's history.
- Only "th", "help" and "stop" are treated as taken keywords (sample data).
