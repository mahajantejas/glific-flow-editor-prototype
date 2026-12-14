# Issues (replaced)

The Issues button and panel are gone. Checks now feed the Review panel, which sorts them into "Must fix" and
"Worth a look". See [publish-journey.md](publish-journey.md).

**Code.** `checkFlow` in `src/common/Publish.ts`; panel in `src/containers/Flow/Publish/ReviewPanel.tsx`.
The saved-info checks in `src/common/SavedInfo.ts` are still used, through `checkFlow`.
