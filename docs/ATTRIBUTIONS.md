# Credits and licences

## Deployment toolkit

[PSAppDeployToolkit 4.1.8](https://github.com/PSAppDeployToolkit/PSAppDeployToolkit/releases/tag/4.1.8) provides the Windows launcher, deployment template, PowerShell module and PSADT logo. The module credits Sean Lillis, Dan Cunningham, Muhammad Mashwani, Mitch Richters and Dan Gough.

Copyright © 2025 PSAppDeployToolkit Team. The toolkit uses the GNU Lesser General Public License, version 3 or later. [Release source](https://github.com/PSAppDeployToolkit/PSAppDeployToolkit/tree/4.1.8) · [LGPLv3](../LICENSE) · [GPLv3](GPL-3.0.txt)

The About page uses the [light](https://psappdeploytoolkit.com/images/psadt-light-navheader.png) and [dark](https://psappdeploytoolkit.com/images/psadt-dark-navheader.png) wordmarks from the PSAppDeployToolkit website.

The wizard bundles the official v4 template. It generates a deployment script and configuration, adds the selected files and applies any branding. The signed module retains its original files and `COPYING.Lesser` notice.

## Libraries and artwork

| Component | Credit | Terms |
| --- | --- | --- |
| [fflate 0.8.3](https://github.com/101arrowz/fflate) | Copyright © 2026 Arjun Barrett | [MIT licence](../packaging/fflate-LICENSE.txt) |
| [Fluent UI System Icons](https://github.com/microsoft/fluentui-system-icons) | Copyright © 2020 Microsoft Corporation | [MIT licence](https://github.com/microsoft/fluentui-system-icons/blob/main/LICENSE) |
| [LinkedIn logo](https://github.com/simple-icons/simple-icons/blob/13.21.0/icons/linkedin.svg) | LinkedIn, via Simple Icons | [Brand guidelines](https://brand.linkedin.com/) |
| [GitHub logo](https://github.com/simple-icons/simple-icons/blob/13.21.0/icons/github.svg) | GitHub, via Simple Icons | [GitHub logos](https://github.com/logos) |
| [Microsoft Intune icon](https://commons.wikimedia.org/wiki/File:Microsoft-intune.svg) | Microsoft, via Wikimedia Commons | [File details and usage notices](https://commons.wikimedia.org/wiki/File:Microsoft-intune.svg#Licensing) |

The wizard includes the MIT notices for fflate and Fluent UI System Icons. The Microsoft Intune and PSADT logos identify which product each setting belongs to. Their respective owners retain their trademark rights.

## Technical and design references

- Microsoft’s [Win32 Content Prep Tool](https://github.com/microsoft/Microsoft-Win32-Content-Prep-Tool) and [Graph file encryption documentation](https://learn.microsoft.com/en-us/graph/api/resources/intune-apps-fileencryptioninfo?view=graph-rest-1.0), together with [gotunewin’s format notes](https://github.com/jojonas/gotunewin/blob/main/doc/file_format.md), informed the browser packager.
- Suggested arguments come from Microsoft’s [winget-pkgs](https://github.com/microsoft/winget-pkgs) manifests (MIT licence). The community [winget-pkgs-index](https://github.com/svrooij/winget-pkgs-index) supplies the package names. The tests include four manifests and a sample of the index.
- Lewis Barry’s [Intune detection script](https://github.com/Lewis-Barry/Scripts-Stuff/blob/main/PowerShell/Intune-GenericAppDetection.ps1) informed the registry and AppData checks.
- WANDR Studio’s [game menu design article](https://www.wandr.studio/blog/game-menu-design) inspired the step navigation and contextual guidance.
