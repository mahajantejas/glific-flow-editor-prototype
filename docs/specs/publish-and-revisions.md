# Publishing, status, revisions and flow settings

**Code.** Header in `src/App.tsx`; dialogs in `src/containers/Flow/FlowPanels/FlowPanels.tsx`.

## Behaviour
- **Status** in the header: Draft (never published), Unpublished changes (with the time of the live
  version), or Published.
- **Publish** opens a confirmation. If there are errors or unreviewed AI changes it says "Before you
  publish" and lists them, with a way to open Issues. Otherwise "Ready to publish?".
- **Revisions** (canvas toolbar): each change with time and author; Restore brings one back as a new change.
- **Flow settings** (click the flow name): name, keywords, description, and the flags Ignore keywords,
  Is active, Is pinned, Run in the background, Skip validation. A keyword already used by another flow is
  flagged as you type.
- Typing in a field counts as one revision, not one per keystroke.

## Acceptance criteria
1. The status changes to Unpublished changes on the first edit after publishing.
2. Publish cannot be confirmed silently when errors exist: they are shown first.
3. Restoring a revision can itself be undone.
4. A duplicate keyword is flagged before the dialog is closed.

## Not in the prototype
- Saving and publishing go through the mock layer (`saveFlow`, `publishFlow`), which keeps nothing after a
  reload. Revisions are this session's history.
- Only "th", "help" and "stop" are treated as taken keywords (sample data).
