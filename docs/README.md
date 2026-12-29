# EZADT

Easy App Deployment Toolkit

[Open EZADT](https://ezadt.app/) to create a Win32 app package with PSAppDeployToolkit 4.1.8. Your browser builds and encrypts the package without uploading your files or connecting to Intune. Closing or reloading the tab clears the current files and settings. The browser asks first until you download the package or its source ZIP.

## Field help

Hover over a field icon or focus it with Tab. Select **View documentation** to open the relevant PSADT or Microsoft Learn section in a new tab. Press Escape to close the tip. Links follow the selected installation and removal methods. The live PSADT reference can use newer parameter names than the bundled 4.1.8 toolkit.

## Suggested arguments

For an EXE installer, **Ask WinGet** beside **Installation arguments** looks up the app in [winget-pkgs](https://github.com/microsoft/winget-pkgs) and fills in the silent arguments WinGet uses. **Undo** restores your text. If you edit the field while the lookup runs, the suggested arguments appear below it. Your text stays in place. The lookup runs when you select the button or **Scan Local File**. It downloads a package index and one manifest from raw.githubusercontent.com. GitHub receives the package name. Your files stay in the browser.

In Uninstallation, **Installed app** runs the uninstaller the app registers in Windows. EZADT selects it for an EXE when **Ask WinGet** or **Scan Local File** finds an uninstall key and the app name or file name matches the package. The key identifies the app even when its installed name includes a version. EZADT keeps any method or argument you chose yourself, and you can select another method at any time. For a less certain match, **Use Installed app** applies the WinGet details. Some NSIS apps register an uninstaller without a silent option. EZADT adds `/S` for them. For other installer types, removal fails with an error in the log if the app registers no silent uninstaller. WinGet lists no uninstall arguments. EZADT warns when WinGet lists the installer as per-user and **Install behaviour** is System. Test suggested arguments on Windows before assigning the app.

## File scan

**Scan Local File** in **Installation** and **Uninstallation** reads an EXE or MSI in the browser. It never runs or uploads the installer. For an MSI, open the advanced settings first. Select a result to add it to the field and clear it to remove it.

- **Installer type.** EZADT recognises Inno Setup, NSIS and WiX Burn from the file structure. It fills an empty field with that type's standard silent arguments. Text you entered stays.
- **Arguments found in the file.** These are switches stored as readable text, with setup terms such as `--silent` first. Some can belong to bundled components. Compressed switches and most switches under five letters, such as `/S`, are missing from the list.
- **Features.** MSI features installed by default start selected. A change writes the full list to `ADDLOCAL`, because Windows Installer then installs only the features it names.
- **Properties.** The list covers public MSI properties and install folders. It leaves out properties that Windows Installer, WiX and Advanced Installer use internally.

In Uninstallation, the scan reads the file chosen as **Uninstaller**. Inno Setup and NSIS installers add a separate uninstaller to the app folder, and EZADT points to **Installed app** for them. WiX Burn installers get `/uninstall /quiet /norestart`. MSI files list properties only.

Each scan also looks up the app on WinGet and shows a notice when WinGet lists it as a user install and **Install behaviour** is System. GitHub receives the package name, as with **Ask WinGet**. A failed lookup shows nothing.

A listed argument can still be unsupported. Test it on Windows before assigning the app.

## Package configuration

1. Drop files onto **Source files**. A single folder becomes the payload root. Nested paths stay intact under `Files\`. Drop multiple folders together to keep them as siblings.
2. In **Package information**, check the required name, publisher and version. For MSI targets, the wizard reads those fields, the product and upgrade codes and the platform from the base installer. Manual edits take priority. Set device requirements separately in Intune.
3. Choose a target in **Installation**. For MSI files, enter properties such as `ALLUSERS=1`. PSADT adds quiet and restart suppression options. For EXE files, verify unattended operation before confirming the install and removal commands. Custom commands use cmd.exe in the payload folder. The before and after PowerShell editors insert your code into the deployment script.
4. Set a detection rule and choose any prompts or notifications. The default is silent deployment with Intune managing restarts.
5. Select **Package review** and **Create package**. Download the `.intunewin` and detection `.ps1`. Use **App information** and **Program** on the Download page to copy values into Intune. If you leave Description blank in Package information, the wizard uses the app name. Keep the PSADT source ZIP to reopen the project. You can inspect the generated deployment script on **Download**.
6. Select **Download settings (.txt)** to keep the commands, return codes, detection filename and SHA-256 checksum. This file is for your records. It cannot restore a session.

In **User experience**, turn on **Dialog branding** and select **Edit** to choose the PSADT logo for Fluent dialogs and the notification tray.

- **PSADT default** keeps the toolkit logo.
- **Upload company logo** accepts a PNG up to 2 MiB. You can upload a second PNG for dark Fluent dialogs.

Classic dialogs use a banner. The tray uses the main logo in both modes.

## Project files

Drop a trusted PSADT source ZIP into an empty **Source files** list or select **Open project**. EZADT reads the original files under `Files/` and the selected target’s settings from `ezadt.json`. It regenerates the script and toolkit from the bundled template. Edits made directly to the generated PowerShell wrapper or toolkit files are lost. Older ZIPs without saved settings recover the files only. Projects from earlier versions of EZADT open with defaults for newer settings. A project from a newer version needs the latest EZADT.

Select **Replace** beside any source file. EZADT keeps the folder, actions and manual overrides. A replacement must work with the selected action. For example, a batch action accepts either `.cmd` or `.bat`. To switch installer types, add the new file and change the target in **Installation**.

- MSI files supply app details, architecture and product and upgrade codes. Check transforms and patches against the new release.
- EXE files can supply a product name, publisher and version. Check these against the installed app. Some vendors describe the setup program instead.
- PowerShell scripts can supply a version and company name in a `PSScriptInfo` header.
- File copies refresh the linked detection and removal paths and recalculate the checksum, even when the name stays the same.
- Commands using `{file}`, selected uninstallers and file copy actions follow the replacement. Review any filenames written directly into scripts and commands.

**Package review** compares the original and current values. Check amber fields, especially when a file has no version information. Save a new source ZIP after rebuilding.

The project file is exclusive to the source ZIP. It can contain scripts, arguments, branding and saved options, including values in inactive fields. Protect it with the same care as the installer. Project import requires the ZIP and its extracted project data to each fit below 2 GiB. Settings can occupy up to 16 MiB. Browser memory may impose a smaller limit.

## Detection and removal

- **MSI releases.** The wizard defaults to **MSI product code** when the MSI provides one. Detection checks that code and the version rule. Removal targets that product code. If an older version with the same product code is installed, the package reinstalls it from the new MSI. Windows keeps the original transform during that update. To apply a different one, remove the app first. Select **MSI upgrade code** to include related releases when the MSI provides both codes. Detection and removal then look for one related product matching the publisher, version, account and registry view. Multiple matches stop removal. Use **Edition text** to require a fixed part of the installed name when editions share an upgrade code. A friendly app name can differ from the installed name. Switching targets resets the detection rule.
- **Patches.** Select an MSP alongside an MSI and enter the version that Windows will report after patching. A fresh installation applies both files. An existing product below the target version receives the patch. The wrapper checks the resulting version. Default removal uninstalls the product. A standalone MSP needs an installed base product, its product code, the patched version and a vendor-supported removal command. For patches that leave the version unchanged, use a custom command and a patch-specific detection script. Check any identity changes from transforms manually. Reselect any replaced MST or MSP.
- **Installed apps.** Match the app's key name under Uninstall in the registry, or the exact name and publisher, in the install account. A key name stays the same when the publisher or display name changes. Devices without the app are skipped. Removal stops on multiple matches and requires a quiet uninstaller for an EXE. Use **User** for HKCU or profile locations. A 32-bit PowerShell installation defaults to a 32-bit removal host and registry value check. You can override these separately.
- **Files and markers.** Copying a file links detection and removal to its destination. SHA-256 checks its contents. Choose **File exists** if the app changes the file. Accept a suggested registry value or shortcut only if the package owns it. That choice adds cleanup after removal. When the MSI product or installed app is known, the marker check also requires its registration.
- **Script length.** Intune limits the size of a detection script. Generated scripts use PowerShell aliases, inline values and no optional spaces to stay small. A custom script is exported as written.
- **Timing and results.** Enter process names from Task Manager without `.exe`. Leave enough time after the close countdown for all deployment actions. Review the retry limits before enabling postponement. Enter successful child codes in **Installation** and use the exported wrapper codes in Intune. Keep 0 as success and 1618 as retry.

Reviewing a finished build preserves the files and checksum. Changing package inputs requires a new build.

## Windows test

On an isolated Windows device, test installation with the settings from **Download**. Run the detection script under the same account. Check that it prints `Detected` and returns 0. After uninstalling, check that detection returns 1 with no output.

To record detection results, review the exported script and run this command in a 64-bit Windows PowerShell session under the intended account. The helper runs the script with your current permissions and reports the host, account, exit code, stdout and stderr.

```powershell
.\tests\Test-IntuneDetection.ps1 -Path .\Detect-Example.ps1
```

Repeat with a previous version and a newer release. Test any MST and MSP on both a clean device and one with the base MSI installed. Compare the PSADT log and launcher result with the Intune Management Extension logs on a pilot device.

## Packaging limits

- Add up to 4,000 source files. The toolkit files do not count towards this limit. Each file must be 4 GB or smaller, and the compressed files must fit within 2 GB. Available browser memory may impose a smaller limit. Peak memory can be several times the input size. Empty folders, links and file permissions are omitted.
- Check the app metadata, detection paths, installer arguments and process names yourself. The MSI reader skips transforms and patches. Enter missing details manually if the database or its text encoding is unsupported. The browser does not sign your generated script or run Windows installers. Test custom code, user-context installs, exit codes, prompts and restart behaviour on Windows before assigning the app.
- Treat both downloads as sensitive. The Intune package includes its content keys. Keep credentials, private keys, logs and unrelated files out of the source folder.
- The site uses the ProfileVersion1 format with the 1.8.7.0 metadata layout. It runs independently of Microsoft's Content Prep Tool.
- The plaintext ZIP is compressed with fflate. Web Crypto generates independent 32-byte encryption and MAC keys, a 16-byte IV and a SHA-256 digest of the ZIP. The payload contains HMAC-SHA256 over IV plus AES-256-CBC ciphertext, followed by the IV and ciphertext. The outer ZIP stores that payload and Detection.xml.
- Format references include the [Microsoft Graph encryption metadata](https://learn.microsoft.com/en-us/graph/api/resources/intune-apps-fileencryptioninfo?view=graph-rest-1.0), [Microsoft Content Prep Tool](https://github.com/microsoft/Microsoft-Win32-Content-Prep-Tool) and [gotunewin format notes](https://github.com/jojonas/gotunewin/blob/main/doc/file_format.md).

## GitHub Pages

Run `node preview.cjs` and open the local URL it prints. Restart the server after edits. The homepage is at `/`, the About page is at `/about/` and the standalone wizard is at `/packager/`. Each guide has a URL under `/guides/`. Open `/#home` to change the return preference or `/#guides` to see the guides.

Edit the homepage, About page and guides in `mockups/homepage/`. These files use local paths and `noindex` for direct file previews. Run `node packaging/site.cjs` to stage the public site in `_site/`. The build rewrites local links, replaces `noindex` with page metadata and includes the screenshots used by the guides. GitHub Pages serves `404.html` for missing URLs. Add each new guide to the homepage and [sitemap](sitemap.xml). Keep installers and generated packages out of the repository.

The [GitHub Pages workflow](../.github/workflows/pages.yml) rebuilds the wizard, checks it against Git, stages the site and runs the site, packaging, Chromium and Windows PowerShell tests. Only runs on `main` can deploy.

1. Once the workflow is on `main`, open **Settings > Pages** and choose **GitHub Actions** as the source. A branch source has its own automatic publishing rules.
2. Push to `main`. To publish without a new commit, open **Actions > GitHub Pages** and select **Run workflow** on `main`.
3. Open the deployment URL. Build a test package and compare the package SHA-256 with the settings download.

### Search and analytics

Matomo uses site 6 on `ezadt.app`. Local previews, saved copies and automatic homepage redirects skip tracking.

For an existing verified Search Console property, keep the current verification method. For HTML tag verification of `https://ezadt.app/`, set the GitHub Actions repository variable `GOOGLE_SITE_VERIFICATION` to the tag’s `content` value. The build adds the tag to the homepage. After deployment, verify ownership if needed, submit `https://ezadt.app/sitemap.xml` and inspect the homepage and Win32 guide in Search Console. Use the **Performance** report to compare queries and landing pages.

## Development

Edit `packaging/wizard.html` and `packaging/wizard.js` for the wizard. Shared detection and validation rules live in `packaging/lifecycle.js`. Project settings and file comparisons live in `packaging/project.js`. The file reader and file scan use `packaging/metadata.js` and `packaging/msi.js`. The scan results live in `packaging/scan.js`. The worker reads and writes project archives with `packaging/project-zip.js`. The PSADT generator lives in `packaging/psadt.js`. The packaging logic lives in `core.js` and `worker.js`. The build and packaging tests require Node.js 22 or later and Python 3.

```sh
node packaging/build.mjs
node --test tests/*.test.mjs
LARGE=1 node --test tests/package.test.mjs
```

The PowerShell test runs when `pwsh` is on PATH or `PWSH` points to a PowerShell executable. It parses the generated scripts, checks file detection and uses stand-ins for installation and removal. On Windows it also queries the Windows Installer COM API. It never runs an installer.

The Chromium tests start a local server and check the public pages, wizard and downloads. Run them from the repository root.

```sh
npm install --no-save --package-lock=false playwright
npx playwright install chromium
node tests/site-browser.mjs
node tests/browser.mjs
node tests/lifecycle-browser.mjs
node tests/scan-browser.mjs
```

Commit the updated static page after building. Tests use the published worker, Python's zipfile and XML parser, and Node's crypto APIs to check package structure, metadata, integrity, file bytes and the source ZIP. They also check script generation, selected actions, detection, app settings and template rejection. The large test adds 161 MiB of random data.

## Bundled dependencies

The wizard includes the official [PSAppDeployToolkit 4.1.8 release](https://github.com/PSAppDeployToolkit/PSAppDeployToolkit/releases/tag/4.1.8). The [corresponding source](https://github.com/PSAppDeployToolkit/PSAppDeployToolkit/tree/4.1.8) is available from the PSADT project. The signed module and its `COPYING.Lesser` licence are preserved. The generator changes the editable front end, configuration and selected branding assets, removes the two empty placeholders and adds your payload.

The builder reuses the verified template in `docs/index.html` on a clean checkout. To rebuild without the generated page, download `PSAppDeployToolkit_Template_v4.zip` from the release above and save it as `packaging/PSAppDeployToolkit-4.1.8.zip`. Both the builder and the worker verify SHA-256 `50cb8d32973fc7648060a48cad63912ecb5caca5a70754f37e83aa06bd380283`. Review the script generator, parameter changes and licence notices when upgrading the toolkit.

The static page also includes fflate 0.8.3 and Microsoft Fluent UI System Icons. See the [credits and licences](ATTRIBUTIONS.md).
