# EZADT

## Preview and checks

For [preview](docs/README.md#github-pages), rebuild wizard edits with `node packaging/build.mjs`, restart `node preview.cjs` and open the printed URL. For [module ownership and verification](docs/README.md#development), see the development guide and run `node check.mjs`.

For multi-round work, use the GitHub issue as the spec. For work agreed in chat without an issue, record requirements in [docs/specs/](docs/specs/). Review follow-up commits against open findings, then review the complete change against the spec.

## UI copy

All UI text in this project must follow [ClearCopy](https://github.com/Lewis-Barry/ai-skills/blob/main/skills/clearcopy/SKILL.md). Read the linked rules before writing or changing interface text and run their final review on each affected screen. This applies to mockups and production UI, including navigation, controls, placeholders, tooltips, accessibility labels, errors, empty states and status messages.

Use short noun phrases for headings and verbs for actions. Explain what went wrong and how to recover. Empty states should say what belongs there and how to add it. Remove repeated instructions, filler and unnecessary labels. Avoid em and en dashes. Shorten copy before reducing type size.

## Agent skills

### Issue tracker

GitHub Issues in `Lewis-Barry/EZADT`, via the `gh` CLI. See `docs/agents/issue-tracker.md`.

### Triage labels

Default labels: `needs-triage`, `needs-info`, `ready-for-agent`, `ready-for-human`, `wontfix`. See `docs/agents/triage-labels.md`.

### Domain docs

Single-context: `GLOSSARY.md` and `docs/adr/` at the repo root. See `docs/agents/domain.md`.
