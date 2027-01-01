# Detection, installer suggestions and site publishing

## Active detection rule

Validation, replacement warnings, previews and generated scripts use the same method, fields and version comparison. An MSI patch requires its product code and minimum version. Clearing the patch restores the saved choice, including linked detection markers. Preserve the project format and compatibility described in [ADR 0001](../adr/0001-projects-store-screen-text.md).

## Installer suggestions

Local scans and WinGet lookups run independently. One module decides which results apply. Manual edits during a request, including clearing a field, take precedence over explicit WinGet suggestions, then automatic scan defaults. Respect the user's removal method. A verified uninstall key takes precedence over automatic Burn arguments in either completion order.

Keep each request tied to its original installer. Switching targets invalidates pending automatic changes, even after switching back. Cached suggestions remain available for manual use after navigation. Undo restores the previous arguments.

## Sitemap

Generate `/sitemap.xml` from staged HTML pages. Include every public page once, escape XML and keep homepage links curated. Preview and deployment use the same routes.

## Regression checks

Exercise patch selection, project reopening, installer replacement and patch removal. Check both suggestion completion orders, edits, Undo, navigation and target switches. Compare the sitemap with the published pages and test a guide URL containing an ampersand.
