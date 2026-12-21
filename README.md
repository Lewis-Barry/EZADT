<p>
  <a href="https://psappdeploytoolkit.com/"><img src="docs/assets/psadt.png" alt="PSAppDeployToolkit" height="64" align="middle"></a>
  &nbsp; + &nbsp;
  <a href="https://learn.microsoft.com/intune/"><img src="docs/assets/intune.svg" alt="Microsoft Intune" height="56" align="middle"></a>
</p>

# Intune App Packager

Build a Win32 app for Microsoft Intune without writing a PowerShell wrapper. Drop in an installer and its supporting files, then choose how to install, detect and remove the app.

The wizard bundles [PSAppDeployToolkit](https://psappdeploytoolkit.com/) and generates the `.intunewin` package, detection script and commands to paste into Intune.

**Your files stay on your device.** The wizard never connects to your Intune tenant.

**[Open Intune App Packager](https://lewis-barry.github.io/PSADT-Web/)**

## Your own app

Drop your folder into **Source files**. In **Package information**, check the required name, publisher and version. The wizard fills these in from the selected MSI when available. Choose whether the installer runs as System or as the signed-in user.

- **Installation.** Run an MSI, EXE, PowerShell script or batch file. Apply an MSI transform or patch, copy a file or supply your own command.
- **Additional actions.** Run PowerShell before an upgrade or copy a configuration file after installation.
- **Detection.** Match an MSI product or related releases, check a copied file’s contents or look for an installed app. For per-user apps, check the signed-in user’s registry or AppData folders.
- **User experience.** Keep installation silent or preview the progress window, notifications and prompts. Give users time to save their work before an app closes.

## Intune settings

Review the [detection and removal rules](docs/README.md#detection-and-removal) before building. With MSI upgrade code detection, removal can uninstall a newer release. Choose **MSI product code** to limit removal to one product.

| From the Download screen | Where to use it |
| --- | --- |
| `.intunewin` | Upload it as a **Windows app (Win32)**. |
| App information | Copy the name, description, publisher and version into the matching Intune fields. The description defaults to the app name. |
| Program | Copy both commands and the installation time. Check the uninstall option, install behavior, restart behavior and return codes. |
| Detection script (`.ps1`) | Under **Detection rules**, choose **Use a custom detection script** and upload the file. |
| PSADT source (`.zip`) | Keep an editable copy of the deployment script, toolkit and original files. |
| Intune settings (`.txt`) | Save the commands, detection filename, return codes and package checksum with your deployment records. |

The wizard accepts up to **4,000 files**. Test installation, detection and removal on a Windows device before assigning the app more widely.

[Technical guide](docs/README.md) · [Windows test](docs/README.md#windows-test)

## Credits and licence

The [PSAppDeployToolkit team](https://github.com/PSAppDeployToolkit/PSAppDeployToolkit) provides the Windows deployment engine. [fflate](https://github.com/101arrowz/fflate) handles ZIP compression. Microsoft provides the [Fluent UI System Icons](https://github.com/microsoft/fluentui-system-icons).

Intune App Packager is licensed under the [GNU Lesser General Public License, version 3 or later](LICENSE) (`LGPL-3.0-or-later`). See the [GPLv3 terms](docs/GPL-3.0.txt) and [third-party credits and licences](docs/ATTRIBUTIONS.md).
