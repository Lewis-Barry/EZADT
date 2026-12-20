# Intune App Packager

Create a Win32 app package with PSAppDeployToolkit 4.1.8 in your browser. The site needs no tenant access, sign-in or upload service. A web worker builds the deployment and encrypts the package locally. Closing or reloading the tab clears the current files and settings.

## Local preview

Run `node preview.cjs` and open [the wizard](http://127.0.0.1:4173/). The server reads the built files in `docs/`. The original preview filename links to the compiled wizard for older local servers. On Windows, use `docs/index.html` or the server directly.

1. Drop files onto **Source files**. A single folder becomes the payload root. Nested paths stay intact under `Files\`. Drop multiple folders together to keep them as siblings.
2. Check the app name, version, architecture and install behaviour. The suggested package name is editable.
3. Choose a target in **Installation**. Check silent arguments and the removal method. Custom commands use cmd.exe in the payload folder. The before and after PowerShell editors insert your code into the deployment script.
4. Set a detection rule and choose any prompts or notifications. The default is silent deployment with Intune managing restarts.
5. Select **Package review** and **Create package**. Download the `.intunewin` and detection `.ps1`. Copy the install and uninstall commands into Intune. The optional ZIP contains the same source files as the package. You can inspect the generated deployment script on **Download**.

For a prepared PSADT folder or a package that needs no wrapper, use [the original packager](http://127.0.0.1:4173/packager.html). It packages the selected files as supplied.

## Windows test

Choose **Load sample files**, then **Review package** and **Create package**. The sample wraps the files in `example/source`. Test the new output on an isolated Windows device. Use a device without an existing marker. An earlier raw package was accepted by Intune. The wrapped package still needs Windows installation, detection and removal tests.

| Intune field | Sample value |
| --- | --- |
| App type | Windows app (Win32) |
| Install behaviour | System |
| Install command | `Invoke-AppDeployToolkit.exe -DeploymentType Install -DeployMode Silent` |
| Uninstall command | `Invoke-AppDeployToolkit.exe -DeploymentType Uninstall -DeployMode Silent` |
| Detection | Upload the downloaded detection script, run as 64-bit |
| Device restart behaviour | Determine behavior based on return codes |

Check that installation creates `%ProgramData%\IntuneAppPackager-PoC\installed-v1.txt` with the contents of `example/source/Files/marker.txt`. Detection should print `Detected` and return 0. Uninstall should remove the matching file and leave the folder. Detection should then return 1 with no output. The sample leaves a file with different contents alone and reports failure. The older `example/IntuneAppPackager-Test.intunewin` is a raw packaging fixture and uses different commands.

## Packaging limits

- Add up to 4,000 source files totalling 128 MiB. The toolkit has its own allowance. Peak memory can be several times the input size. Empty folders, links and file permissions are omitted.
- Check the app metadata, detection paths, installer arguments and process names yourself. The browser does not inspect MSI databases, sign your generated script or run Windows installers. Test custom code, user-context installs, exit codes, prompts and restart behaviour on Windows before assigning the app.
- Treat both downloads as sensitive. The Intune package includes its content keys. Keep credentials, private keys, logs and unrelated files out of the source folder.
- The site uses the ProfileVersion1 format with the 1.8.7.0 metadata layout. It runs independently of Microsoft's Content Prep Tool.
- The plaintext ZIP is compressed with fflate. Web Crypto generates independent 32-byte encryption and MAC keys, a 16-byte IV and a SHA-256 digest of the ZIP. The payload contains HMAC-SHA256 over IV plus AES-256-CBC ciphertext, followed by the IV and ciphertext. The outer ZIP stores that payload and Detection.xml.
- Format references include the [Microsoft Graph encryption metadata](https://learn.microsoft.com/en-us/graph/api/resources/intune-apps-fileencryptioninfo?view=graph-rest-1.0), [Microsoft Content Prep Tool](https://github.com/microsoft/Microsoft-Win32-Content-Prep-Tool) and [gotunewin format notes](https://github.com/jojonas/gotunewin/blob/main/doc/file_format.md).

## GitHub Pages

The deployment folder is `docs/`. It contains the wizard, the raw packager and `.nojekyll`. Both pages use embedded assets and local workers. No build step is needed on Pages.

1. Check the site's intended visibility before publishing. Keep input folders and test packages outside the repository.
2. In **Settings → Pages**, choose **Deploy from a branch**, the branch containing the files and **/docs**.
3. Save, enable HTTPS and open the Pages URL. Test with the sample before using your own files.

Review the [GitHub Pages publishing instructions](https://docs.github.com/en/pages/getting-started-with-github-pages/configuring-a-publishing-source-for-your-github-pages-site) and [usage limits](https://docs.github.com/en/pages/getting-started-with-github-pages/github-pages-limits). Protect publishing access. A future change to a hosted page can change how it handles files. For sensitive workloads, use a reviewed offline copy.

## Development

Edit `packaging/wizard.html` and `packaging/wizard.js` for the wizard. The PSADT generator lives in `packaging/psadt.js`. Both packagers use `core.js` and `worker.js`. The original raw packager uses `shell.html` and `app.js`. Use Node.js 22 or later and Python 3. No npm install is required.

```sh
node packaging/build.mjs
node --test tests/package.test.mjs
LARGE=1 node --test tests/package.test.mjs
```

Commit the updated static pages after building. Tests use the published worker, Python's zipfile and XML parser, and Node's crypto APIs to check package structure, metadata, integrity, file bytes and the source ZIP. They also check script generation, selected actions, detection, app settings and template rejection. The large test adds 128 MiB of random data.

## Bundled dependencies

The wizard includes the official [PSAppDeployToolkit 4.1.8 release](https://github.com/PSAppDeployToolkit/PSAppDeployToolkit/releases/tag/4.1.8). The [corresponding source](https://github.com/PSAppDeployToolkit/PSAppDeployToolkit/tree/4.1.8) is available from the PSADT project. The signed module and its `COPYING.Lesser` licence are preserved. The generator changes the editable front end, configuration and selected branding assets, removes the two empty placeholders and adds your payload.

The builder reuses the verified template in `docs/index.html` on a clean checkout. To rebuild without the generated page, download `PSAppDeployToolkit_Template_v4.zip` from the release above and save it as `packaging/PSAppDeployToolkit-4.1.8.zip`. Both the builder and the worker verify SHA-256 `50cb8d32973fc7648060a48cad63912ecb5caca5a70754f37e83aa06bd380283`. Review the script generator, parameter changes and licence notices when upgrading the toolkit.

The static pages also include fflate 0.8.3 and Microsoft Fluent UI System Icons with their MIT notices.
