# Intune App Packager

The packaging test runs entirely in a browser. The design preview remains separate. Only the packaging test creates real `.intunewin` files.

## Local test

Open `docs/index.html` in a recent browser, or serve the `docs` folder from localhost. Use HTTPS when hosting the page. If a browser blocks local workers, use the localhost option.

```sh
python3 -m http.server 4174 --bind 127.0.0.1 --directory docs
```

Open [the standalone test](http://127.0.0.1:4174/). The existing project preview server also exposes [the packaging test](http://127.0.0.1:4173/#packager) alongside [the mockup](http://127.0.0.1:4173/).

1. Select **Use sample files** or choose your own files. Selecting a single source folder makes its contents the package root. Nested folders keep their relative paths. To combine multiple folders as siblings, drop them together.
2. Check the setup file and output name. For a prepared PSADT project, choose the folder containing `Invoke-AppDeployToolkit.exe`, the deployment script, module and payload. The launcher is selected automatically when present at the root.
3. Select **Create package**, then **Download .intunewin**. Package details shows the SHA-256 checksum of the download. Rebuilding the same inputs produces a different package because each build generates new keys and an IV.

No sign-in, Graph integration, telemetry, remote dependencies or uploads. Source files and generated packages remain local. The package includes its own content keys. Treat it as sensitive as the original installer and exclude credentials, private keys, logs and unrelated files. Reloading clears the current selection and result.

## GitHub Pages

The deployment folder is `docs/`. It contains a single static HTML page and `.nojekyll`. The page uses embedded assets and a local worker. No build step is needed on Pages.

1. Add the published files to a GitHub repository. Keep your own input folders and test packages outside the repository.
2. In **Settings → Pages**, choose **Deploy from a branch**, the branch containing the files and **/docs**.
3. Save, enable HTTPS and open the Pages URL. Test with the sample before using your own files.

Review the [GitHub Pages publishing instructions](https://docs.github.com/en/pages/getting-started-with-github-pages/configuring-a-publishing-source-for-your-github-pages-site) and [usage limits](https://docs.github.com/en/pages/getting-started-with-github-pages/github-pages-limits). Protect publishing access. A future change to a hosted page can change how it handles files. For sensitive workloads, use a reviewed offline copy.

## Compatibility test

The sample contains two short Windows command files and a text file. Inspect them under `example/source`. A separately generated, locally verified package is in `example/IntuneAppPackager-Test.intunewin`. The checksum in `example/SHA256SUMS` applies to that file only.

The next verification requires manual testing in an authorised Intune environment. The site never connects to it. Use a disposable Windows test device where the marker does not already exist. Keep the test assignment isolated.

| Intune field | Test value |
| --- | --- |
| App type | Windows app (Win32) |
| Install behaviour | System |
| Install command | `cmd.exe /d /c Install.cmd` |
| Uninstall command | `cmd.exe /d /c Uninstall.cmd` |
| Detection | File exists |
| Path | `%ProgramData%\IntuneAppPackager-PoC` |
| File | `installed-v1.txt` |

Check that Intune accepts the package, installs it and reports detection. Verify the marker matches `Files/marker.txt`. Then test uninstall and confirm detection stops matching. The uninstaller removes only the matching marker and leaves the folder. A pre-existing file with different contents causes a failure.

## Scope

- Input limit of 128 MiB and 4,000 files. The worker compresses in chunks. Web Crypto and final ZIP assembly still need whole buffers, so peak memory can be several times the input size. Empty folders, links and file permissions are not carried over.
- The packager writes a generic Win32 package. It does not read MSI product metadata, generate PSADT wrappers, detect silent switches, sign installers or run scripts. The setup file is a relative path. Use the actual setup command for the package you provide.
- The implementation follows the ProfileVersion1 format, using the 1.8.7.0 metadata layout for compatibility. It is independent of Microsoft's Windows executable. Passing the local checks does not establish Intune compatibility.
- The plaintext ZIP is compressed with fflate. Web Crypto generates independent 32-byte encryption and MAC keys, a 16-byte IV and a SHA-256 digest of the ZIP. The payload contains HMAC-SHA256 over IV plus AES-256-CBC ciphertext, followed by the IV and ciphertext. The outer ZIP stores that payload and Detection.xml.
- Format references include the [Microsoft Graph encryption metadata](https://learn.microsoft.com/en-us/graph/api/resources/intune-apps-fileencryptioninfo?view=graph-rest-1.0), [Microsoft Content Prep Tool](https://github.com/microsoft/Microsoft-Win32-Content-Prep-Tool) and [gotunewin format notes](https://github.com/jojonas/gotunewin/blob/main/doc/file_format.md).

## Development

Edit `packaging/shell.html`, `app.js`, `core.js` and `worker.js`. The build reads the existing Fluent icons from the mockup. It vendors fflate 0.8.3 and includes both MIT notices in the static page. Use recent Node.js (22 or newer) and Python 3. No npm install is required.

```sh
node packaging/build.mjs --preview
node --test tests/package.test.mjs
LARGE=1 node --test tests/package.test.mjs
```

Omit `--preview` to update only the static site. With that flag, the build also replaces the generated block at the end of the mockup for its local preview route. The tests check both ZIPs with Python's zipfile, parse the XML, verify the MAC and digest, and compare the recovered content against every original fixture using independent Node crypto APIs. The large test uses 128 MiB of random bytes and needs extra memory. Set `SAVE_SAMPLE=1` when running the tests to regenerate the example and checksum.
