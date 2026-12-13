# Issues (replaced)

The Issues button and panel are gone. Checks now feed the readiness panel, which sorts them into "Must fix
before going live" and "Worth a look". See [publish-journey.md](publish-journey.md), sections 4 and 5 of the
brief.

**Code.** `checkFlow` in `src/common/Publish.ts`; panel in `src/containers/Flow/Publish/ReadinessPanel.tsx`.
The saved-info checks in `src/common/SavedInfo.ts` are still used, through `checkFlow`.
