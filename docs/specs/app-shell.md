# App shell

**Purpose.** Place the flow editor inside the new Glific home design so it can be judged in context.

**Code.** `src/App.tsx`.

## Behaviour
- Left navigation with the product's sections; collapses to icons. Flows is the active section.
- Wallet balance and organisation are shown at the foot of the navigation.
- Header: back to flows, flow name (opens Flow settings), channel, the status pill, the Prototype menu, the More
  menu, Translate, Try and the one main button (see [publish-journey.md](publish-journey.md)). The back
  arrow opens the flows list.
- Language bar under the header: Default plus each organisation language. Choosing one shows the flow in
  that language.
- Right rail: opens the AI assistant.

## Acceptance criteria
1. The editor fills the space between the navigation and the right rail at 1280 px wide and above without
   horizontal scrolling.
2. Collapsing the navigation keeps every item reachable by icon with a tooltip.
3. Only one side panel (Assistant or the readiness panel) is open at a time; opening one closes the other.
4. The language bar lists exactly the organisation's languages.

## Not in the prototype
- Navigation items other than Flows do nothing. Wallet and organisation are static.
- The More menu's "Load sample" entries are demo controls.
