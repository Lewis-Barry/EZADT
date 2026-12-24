# EZADT rebuild plan

Keep the existing wizard, fonts, Microsoft Fluent icons, page layout, controls and keyboard navigation. The visual reference for the architecture changes is the restored standalone page at `f7ab28c`.

## Project and package boundaries

| Component | Responsibility |
| --- | --- |
| [Project state](../packaging/state/session.js) | Keep drafts, settings, edits and actions local to each project. [File changes](../packaging/state/files.js) preserve manual edits and track replacements. |
| [Source files](../packaging/engine/sources.ts) | Validate each batch before adding it. Track files by stable IDs. A replacement retains its ID and increments the project revision, even if the name and size stay the same. Removing a file releases its contents and breaks links to it. |
| [Project format](../packaging/project.js) | Validate and migrate saved settings before applying them. Save file references by path and resolve them on import. |
| [File analysis](../packaging/metadata.js) | Read MSI, EXE and PowerShell metadata, scan switches and hash copied files in workers. Read files offline. A scan or a WinGet request may send a package ID and version to GitHub, never file contents. |
| [Installer rules](../packaging/engine/installers/) | Resolve install and removal commands, validate dependencies and interpret installer scans and WinGet results without loading the wizard. |
| [Deployment rules](../packaging/engine/rules.js) | Combine installer rules with detection, deployment actions, return codes and prompts. Use the same rules for preview and packaging. |
| [Wizard](../packaging/ui/main.js) | Keep markup in [renderers](../packaging/ui/render/) and browser interactions in [controllers](../packaging/ui/controllers/). Opening a screen must leave the saved settings unchanged. |
| [Build snapshot](../packaging/engine/plan.ts) | Capture the settings and file handles once. Generate the worker request, detection script, Intune fields and settings report from that revision. Ignore replies for cancelled or superseded work. |
| [Packaging worker](../packaging/worker.js) | Use the verified PSAppDeployToolkit 4.1.8 template and the existing package format. Include editable settings only in the source ZIP. |

## Compatibility checks

- Preserve the [saved project format](adr/0001-projects-store-screen-text.md) and every [historical fixture](../tests/fixtures/projects/). Open files in a different order and check that nested actions still point to the correct paths.
- Replace `Old.msi` 2.1 with `New.msi` 3.0 and `config.ini` with `client.ini`. Keep the display name `Company Editor` and `ALLUSERS=1`. Check the new product code, copy action, detection and removal. A failed replacement must leave the original intact.
- Check EXE installer and uninstaller scans with GitHub unavailable. The scan must finish without an error. Delay a WinGet reply, then type or clear arguments. Keep the edit and show the suggestion separately. Discard replies for a different target.
- Check MSI transforms, patches, PowerShell hosts, batch files, custom commands, file copies, registry views, cleanup, user prompts and return codes. Changing a marker must never transfer permission to delete a different marker.
- Keep downloads available while navigating. Invalidate them when a build input changes. Preserve the unsaved-work warning and [packaging limits](README.md#packaging-limits). Warn if the source ZIP or its extracted project data reaches the 2 GiB import limit.

## Release checks

Run the [development tests](README.md#development), including Chromium and the large payload test. Compare a trusted release with the rebuilt page locally.

```sh
git show f7ab28c:docs/index.html > /tmp/ezadt-before.html
node tests/compare-wizard.mjs /tmp/ezadt-before.html
```

Compare desktop and narrow-screen screenshots, including populated forms. Exchange source ZIPs between builds. Compare the extracted files, wrapper, toolkit configuration, detection script and Intune settings for each saved project. The package checksum changes with the encryption keys. Verify each checksum against its own download.

Run the Windows PowerShell checks and [test installation, upgrades and removal](README.md#windows-test) on pilot devices before release. Keep the previous standalone page available for rollback. The [Pages workflow](../.github/workflows/pages.yml) checks that the committed page matches a clean build and requires both Linux and Windows jobs to pass before publishing from `main`.
