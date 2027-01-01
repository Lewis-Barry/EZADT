# Local verification and agent guidance

- `node check.mjs` rebuilds the wizard, stages the site, type-checks selected JavaScript, runs the Node tests and runs all four Chromium suites. A failed required check exits nonzero and identifies the failing step. Missing tools include recovery instructions. PowerShell is optional locally and skipped tests remain visible.
- GitHub Pages shares the command, verifies the committed wizard and keeps the Windows PowerShell job and deployment dependencies. Changes to the command and type-check configuration trigger CI.
- Start with the shared packaging core and installer metadata worker. Type checking produces no files and adds no runtime dependencies.
- Wizard tests can independently delay a scan and a WinGet reply. Cover both completion orders, edits and clearing, switching away and back, navigation, cached results and Undo using local fixtures.
- Point agents to the existing preview and development instructions. Document module ownership, setup, checks, the timing fixture and how to preview the built site.
- Keep agreed requirements for multi-round work in a short feature spec. Check follow-up changes against open findings before an integrated review.
