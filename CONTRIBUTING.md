# How we work in this repo

This repo is the source of truth for the flow editor prototype. The review site the team looks at
(https://glific-flow-editor.netlify.app/) is only a build of it.

## The four rules

1. **`main` always holds the latest reviewed design.** Nothing lands on `main` without a review.
2. **Each design exploration gets its own branch**, named for what it explores (`explore/variable-picker`,
   `explore/connector-labels`), and is merged into `main` by pull request.
3. **Every reviewed iteration gets a tag and a CHANGELOG entry.** Tags continue the series
   `v0.3-<short-name>`, `v0.4-<short-name>`, and so on. The CHANGELOG entry describes what changed in the
   design, in words a non-developer can follow.
4. **The review site shows `main` and nothing else.** Netlify rebuilds it whenever `main` changes, so
   merging is publishing: tag straight after every merge so each tag marks what the team was shown. The
   Claude artifact copy is only ever published from a tag, with the tag in its version label.

## A normal round

```bash
git switch main && git pull
git switch -c explore/<short-name>
# ...change the design, run `npm run dev` to look at it...
npm run build            # must pass: this also type-checks
git push -u origin explore/<short-name>
```

Open a pull request into `main`. In the description say what changed in the design and what to look at.
After review and merge:

```bash
git switch main && git pull
# add the CHANGELOG entry, commit it
git tag -a v0.3-<short-name> -m "<one line on what this iteration is>"
git push origin main v0.3-<short-name>
```

Netlify updates the review site by itself within a few minutes of the push. Check it, then tell the team
which tag is live.

## What a pull request must keep true

- `npm run build` and `npm test` pass.
- Components do not import from `src/fixtures`. Anything that reads or writes data goes through `src/api`.
- New UI text is written as `t('The English sentence')` and `npm run extract-translations` has been run,
  so `src/i18n/en/en.json` lists it.
- If a screen or component changes status (see the status table in the README), the table is updated.
- If the change settles a design question, add a line to `docs/decisions.md`. If it adds or changes a
  function in `src/api`, update `docs/integration-notes.md`.
- No secrets, tokens or real contact data. Sample data stays obviously fictional.

## Commit messages

One line saying what changed, then a blank line and the why if it is not obvious. Keep design changes and
code-only changes (moves, renames, tidying) in separate commits so a reviewer can skip the second kind.
