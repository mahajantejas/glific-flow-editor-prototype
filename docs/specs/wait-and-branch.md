# Wait for Response and Branch steps

**Purpose.** Decide which path a contact takes.

**Code.** Rules editor in `src/containers/Flow/NodeEditor/NodeEditor.tsx`; operators in `OPERATORS`,
matching in `matchRule` (`src/common/FlowEngine.ts`).

## Steps
Wait for Response, Wait for Time, Wait for Result, Branch by Expression, Branch by Contact Field, Branch by
Flow Result, Branch by Collection, Branch Randomly, Branch by Intent.

## Behaviour
- A rule is: a condition in plain words, a value, and the path (category) it leads to. Rules are checked top
  to bottom; anything unmatched goes to **Other**.
- Each distinct path name is one exit on the step. Renaming a path keeps its connection.
- **Try a reply**: type a sample reply and see which rule and path it would match.
- Wait for Response: name the result ("Save reply as"), optional timeout that adds a **No Response** path.
- "Also save the reply on the contact's profile" and the result name for branch steps are under More options.
- Wait for Time / Wait for Result: days, hours, minutes.
- Branch Randomly: a number of named buckets. Branch by Collection: one path per chosen collection.

## Acceptance criteria
1. Every rule has a value where its condition needs one; otherwise the step cannot be saved.
2. Adding, renaming or removing a path updates the exits on the canvas without dropping other connections.
3. Try a reply shows the same result the preview would give for that reply.
4. Turning a timeout on adds a No Response exit; turning it off removes it.

## Verify
- "Also save the reply on the contact's profile" works in the preview but is not written to the exported flow.
- The prototype offers only a fixed list of timeout durations; Glific stores any number of seconds.
