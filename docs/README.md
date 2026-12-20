# Intune App Packager

[Open Intune App Packager](https://lewis-barry.github.io/PSADT-Web/) to create a Win32 app package with PSAppDeployToolkit 4.1.8. Your browser builds and encrypts the package without uploading your files or connecting to Intune. Closing or reloading the tab clears the current files and settings.

## Field help

Hover over a field icon or focus it with Tab. Select **View documentation** to open the relevant PSADT or Microsoft Learn section in a new tab. Press Escape to close the tip. Links follow the selected installation and removal methods. The live PSADT reference can use newer parameter names than the bundled 4.1.8 toolkit.

## Package configuration

1. Drop files onto **Source files**. A single folder becomes the payload root. Nested paths stay intact under `Files\`. Drop multiple folders together to keep them as siblings.
2. In **App information**, check the name, publisher and version. All three are required. For MSI targets, the wizard reads ProductName, Manufacturer and ProductVersion from the base installer on your device. Select the target if the folder contains multiple installers. Manual edits take priority. Check the architecture, install behaviour and suggested package name.
3. Choose a target in **Installation**. Check silent arguments and the removal method. Custom commands use cmd.exe in the payload folder. The before and after PowerShell editors insert your code into the deployment script.
4. Set a detection rule and choose any prompts or notifications. The default is silent deployment with Intune managing restarts.
5. Select **Package review** and **Create package**. Download the `.intunewin` and detection `.ps1`. Copy the install and uninstall commands into Intune. The optional ZIP contains the same source files as the package. You can inspect the generated deployment script on **Download**.
6. Select **Download settings (.txt)** to keep the commands, return codes, detection filename and SHA-256 checksum. This file is for your records. It cannot restore a session.

In **User experience**, turn on **Dialog branding** and select **Edit** to choose the PSADT logo for Fluent dialogs and the notification tray.

- **PSADT default** keeps the toolkit logo.
- **Upload company logo** accepts a PNG up to 2 MiB. You can upload a second PNG for dark Fluent dialogs.

Classic dialogs use a banner. The tray uses the main logo in both modes.

## Windows test

On an isolated Windows device, test installation with the settings from **Download**. Run the detection script under the same account. Check that it prints `Detected` and returns 0. After uninstalling, check that detection returns 1 with no output.

## Packaging limits

- Add up to 4,000 source files. The toolkit files do not count towards this limit. Available browser memory limits the package size. Peak memory can be several times the input size. Empty folders, links and file permissions are omitted.
- Check the app metadata, detection paths, installer arguments and process names yourself. The MSI reader skips transforms and patches. Enter missing details manually if the database or its text encoding is unsupported. The browser does not sign your generated script or run Windows installers. Test custom code, user-context installs, exit codes, prompts and restart behaviour on Windows before assigning the app.
- Treat both downloads as sensitive. The Intune package includes its content keys. Keep credentials, private keys, logs and unrelated files out of the source folder.
- The site uses the ProfileVersion1 format with the 1.8.7.0 metadata layout. It runs independently of Microsoft's Content Prep Tool.
- The plaintext ZIP is compressed with fflate. Web Crypto generates independent 32-byte encryption and MAC keys, a 16-byte IV and a SHA-256 digest of the ZIP. The payload contains HMAC-SHA256 over IV plus AES-256-CBC ciphertext, followed by the IV and ciphertext. The outer ZIP stores that payload and Detection.xml.
- Format references include the [Microsoft Graph encryption metadata](https://learn.microsoft.com/en-us/graph/api/resources/intune-apps-fileencryptioninfo?view=graph-rest-1.0), [Microsoft Content Prep Tool](https://github.com/microsoft/Microsoft-Win32-Content-Prep-Tool) and [gotunewin format notes](https://github.com/jojonas/gotunewin/blob/main/doc/file_format.md).

## GitHub Pages

Run `node preview.cjs` and open the URL it prints. The server uses port 4173 when available. The wizard includes its assets and workers. The project path matches GitHub Pages.

The [GitHub Pages workflow](../.github/workflows/pages.yml) rebuilds the wizard, checks it against Git and runs the packaging tests on pull requests and pushes to `main`. The workflow publishes only on a manual run from `main`. It stages the HTML file, credits, licences and `.nojekyll`. Keep installers and generated packages out of the repository.

1. Once the workflow is on `main`, open **Settings > Pages** and choose **GitHub Actions** as the source. A branch source has its own automatic publishing rules.
2. In **Actions > GitHub Pages**, select **Run workflow** on `main`.
3. Open the deployment URL. Build a test package and compare the package SHA-256 with the settings download.

## Development

Edit `packaging/wizard.html` and `packaging/wizard.js` for the wizard. The PSADT generator lives in `packaging/psadt.js`. The packaging logic lives in `core.js` and `worker.js`. The build and packaging tests require Node.js 22 or later and Python 3.

```sh
node packaging/build.mjs
node --test tests/package.test.mjs
LARGE=1 node --test tests/package.test.mjs
```

The optional Chromium test starts a local server, opens the wizard and checks the downloads. Run it from the repository root.

```sh
npm install --no-save --package-lock=false playwright
npx playwright install chromium
node tests/browser.mjs
```

Commit the updated static page after building. Tests use the published worker, Python's zipfile and XML parser, and Node's crypto APIs to check package structure, metadata, integrity, file bytes and the source ZIP. They also check script generation, selected actions, detection, app settings and template rejection. The large test adds 161 MiB of random data.

## Bundled dependencies

The wizard includes the official [PSAppDeployToolkit 4.1.8 release](https://github.com/PSAppDeployToolkit/PSAppDeployToolkit/releases/tag/4.1.8). The [corresponding source](https://github.com/PSAppDeployToolkit/PSAppDeployToolkit/tree/4.1.8) is available from the PSADT project. The signed module and its `COPYING.Lesser` licence are preserved. The generator changes the editable front end, configuration and selected branding assets, removes the two empty placeholders and adds your payload.

The builder reuses the verified template in `docs/index.html` on a clean checkout. To rebuild without the generated page, download `PSAppDeployToolkit_Template_v4.zip` from the release above and save it as `packaging/PSAppDeployToolkit-4.1.8.zip`. Both the builder and the worker verify SHA-256 `50cb8d32973fc7648060a48cad63912ecb5caca5a70754f37e83aa06bd380283`. Review the script generator, parameter changes and licence notices when upgrading the toolkit.

The static page also includes fflate 0.8.3 and Microsoft Fluent UI System Icons with their MIT notices.
