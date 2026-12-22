using namespace System.Management.Automation.Language
# Only synthetic test cases from package.test.mjs. No toolkit or Windows installer needed.
$ErrorActionPreference = 'Stop'
$cases = [Console]::In.ReadToEnd() | ConvertFrom-Json
foreach ($source in $cases.scripts) {
    $errors = $null
    $null = [System.Management.Automation.Language.Parser]::ParseInput($source, [ref]$null, [ref]$errors)
    if ($errors) { throw ($errors | Out-String) }
}

# The stand-ins below accept any parameter. Check every toolkit call against the
# bundled module, so a toolkit upgrade that renames one fails here and not on a device.
$known = @{}
$module = [Parser]::ParseInput($cases.module, [ref]$null, [ref]$null)
foreach ($function in $module.FindAll({ param($node) $node -is [FunctionDefinitionAst] }, $true)) {
    $names = @('ErrorAction')
    foreach ($parameter in $function.Body.ParamBlock.Parameters) {
        $names += $parameter.Name.VariablePath.UserPath
        $names += $parameter.Attributes | Where-Object { $_.TypeName.Name -eq 'Alias' } | ForEach-Object { $_.PositionalArguments.Value }
    }
    # Dynamic parameters such as -Title are declared as quoted names.
    $names += [regex]::Matches([string]$function.Body.DynamicParamBlock, "'(\w+)'") | ForEach-Object { $_.Groups[1].Value }
    $known[$function.Name] = $names
}
foreach ($source in $cases.scripts) {
    $parsed = [Parser]::ParseInput($source, [ref]$null, [ref]$null)
    foreach ($command in $parsed.FindAll({ param($node) $node -is [CommandAst] }, $true)) {
        $name = $command.GetCommandName()
        if ($name -notlike '*-ADT*') { continue }
        if (!$known.ContainsKey($name)) { throw "The bundled toolkit has no $name command" }
        foreach ($parameter in $command.CommandElements | Where-Object { $_ -is [CommandParameterAst] }) {
            if ($parameter.ParameterName -notin $known[$name]) { throw "$name has no -$($parameter.ParameterName) parameter in the bundled toolkit" }
        }
    }
}

# System.Version ranks 1.2.3 below 1.2.3.0. The generated comparison must not.
$installed = '1.2.3'
if (!(& ([scriptblock]::Create($cases.version)))) { throw 'Missed an equal version with fewer parts' }

if ($env:OS -eq 'Windows_NT') {
    # Exercise the read-only RelatedProducts COM API before using test doubles.
    & ([scriptblock]::Create($cases.family))
}

function Get-ItemProperty($LiteralPath) {
    if ($script:version -and (!$script:matchPath -or $LiteralPath -like $script:matchPath)) {
        [pscustomobject]@{ DisplayVersion = $script:version; Publisher = $script:publisher; DisplayName = $script:displayName }
    }
}
function Start-ADTMsiProcess($Action) {
    $script:operation = $Action
    if (!$script:failedPatch) { $script:version = '2.2' }
}
$adtSession = @{ DirFiles = $PSScriptRoot }
$install = [scriptblock]::Create($cases.patch)
foreach ($case in @(@('', 'Install'), @('2.1','Patch'), @('2.2',''), @('3.0',''))) {
    $script:version = $case[0]
    $script:operation = ''
    & $install
    if ($script:operation -ne $case[1]) { throw "Wrong patch operation for $($case[0])" }
}
$install = [scriptblock]::Create($cases.update)
foreach ($case in @(@('', 'Install'), @('2.0','Repair'), @('2.1','Install'), @('3.0','Install'))) {
    $script:version = $case[0]
    $script:operation = ''
    & $install
    if ($script:operation -ne $case[1]) { throw "Wrong MSI update operation for $($case[0])" }
}
$install = [scriptblock]::Create($cases.patch)
$script:failedPatch = $true
$script:version = '2.1'
try {
    & $install
    throw 'A patch that did not change the installed version was accepted'
} catch {
    if ($_.Exception.Message -notlike '*did not register*') { throw }
}

# An indexed property emulates the Windows Installer COM collection.
Add-Type -TypeDefinition @'
using System.Collections.Generic;
public class InstallerFixture {
    [System.Runtime.CompilerServices.IndexerName("RelatedProducts")]
    public List<string> this[string code] {
        get { return new List<string> { "{23170F69-40C1-2702-2606-000001000000}" }; }
    }
}
'@
function New-Object($ComObject) { [InstallerFixture]::new() }
$family = [scriptblock]::Create($cases.family + ' ; $matchedProducts')
$script:matchPath = '*2606-000001000000}'
$script:publisher = 'Contoso'
$script:displayName = 'Editor 26.06 (Pro)'
$script:version = '26.06'
$codes = @(& $family)
if ($codes.Count -ne 1 -or $codes[0] -notlike $script:matchPath) { throw 'Missed newer product' }
$script:version = '1.9'
if (@(& $family).Count) { throw 'Accepted older product' }
$script:version = '26.06'
$script:publisher = 'Different'
if (@(& $family).Count) { throw 'Accepted another publisher' }
$script:publisher = 'Contoso'
$script:displayName = 'Editor 26.06 Pro'
if (@(& $family).Count) { throw 'Accepted a different edition' }

function Get-ADTApplication {
    foreach ($vendor in $script:vendors) {
      [pscustomobject]@{
        Publisher = $vendor
        PSPath = 'Microsoft.PowerShell.Core\Registry::HKEY_LOCAL_MACHINE\Software\Editor'
        WindowsInstaller = $false
        QuietUninstallStringFilePath = $script:uninstaller
        UninstallStringFilePath = $script:loudUninstaller
      }
    }
}
function Uninstall-ADTApplication($InstalledApplication, $AdditionalArgumentList) {
    $script:added = $AdditionalArgumentList
    [pscustomobject]@{ ExitCode = $script:childCode }
}
$adtSession | Add-Member ScriptMethod SetExitCode { param($code) $script:sessionCode = $code }
$adtSession | Add-Member ScriptMethod GetExitCode { $script:sessionCode }
$adtSession.AppSuccessExitCodes = @(0,42)
$adtSession.AppRebootExitCodes = @(3010,1641)
$remove = [scriptblock]::Create($cases.remove)
$script:sessionCode = -1
$script:vendors = @()
& $remove
$script:vendors = @('Different')
& $remove
if ($script:sessionCode -ne -1) { throw 'Uninstalled an absent or unrelated app' }
$script:vendors = @('Contoso','Contoso')
try {
    & $remove
    throw 'Accepted ambiguous matches'
} catch {
    if ($_.Exception.Message -notlike '*Multiple installed apps*') { throw }
}
$script:vendors = @('Contoso')
$script:uninstaller = 'Editor.exe'
try {
    & $remove
    throw 'Accepted a blocked uninstaller'
} catch {
    if ($_.Exception.Message -notlike '*blocked apps*') { throw }
}
# An NSIS app may register only an uninstaller that shows a window.
$nsis = [scriptblock]::Create($cases.nsis)
$script:childCode = 0
foreach ($case in @(@('fixture.exe','loud.exe',$null,''), @('','loud.exe','/S',''), @('','Editor.exe',$null,'*blocked apps*'), @('','',$null,'*No uninstaller found*'))) {
    $script:uninstaller, $script:loudUninstaller, $expected, $message = $case
    $script:added = $null
    $problem = ''
    try { & $nsis } catch { $problem = $_.Exception.Message }
    if ($script:added -ne $expected -or $(if ($message) { $problem -notlike $message } else { $problem })) { throw "Wrong NSIS removal for '$($case[0])' and '$($case[1])': $problem" }
}
# Other installers never run an uninstaller that shows a window.
$script:uninstaller = ''
$script:loudUninstaller = 'loud.exe'
try {
    & $remove
    throw 'Ran an uninstaller that is not silent'
} catch {
    if ($_.Exception.Message -notlike '*No silent uninstaller*') { throw }
}
$script:uninstaller = 'fixture.exe'
foreach ($script:childCode in @(0,42,3010,1641,1618,1603)) {
    $script:sessionCode = -1
    $failed = $false
    try { & $remove } catch { $failed = $true }
    if ($script:sessionCode -ne $script:childCode -or $failed -ne ($script:childCode -in 1618,1603)) {
        throw "Lost uninstall code $script:childCode"
    }
}

function Close-ADTSession($ExitCode) { $script:closedWith = $ExitCode }
$onFailure = [scriptblock]::Create($cases.failure)
foreach ($script:sessionCode in @(0,42,3010,1618,1603)) {
    $expected = if ($script:sessionCode -in 0,42,3010) { 60001 } else { $script:sessionCode }
    & $onFailure
    if ($script:closedWith -ne $expected) { throw "Lost post-action failure $expected" }
}

# Check real file bytes in a separate process. Use the same host and account
# that an admin uses when checking the exported detector locally.
$root = Join-Path ([IO.Path]::GetTempPath()) ('packager test ' + [Guid]::NewGuid())
$env:PACKAGER_TEST_ROOT = $root
try {
    $dir = [IO.Directory]::CreateDirectory((Join-Path $root 'files'))
    $data = Join-Path $dir.FullName 'Editor.msi'
    $detector = Join-Path $root 'Detect file.ps1'
    $check = Join-Path $PSScriptRoot 'Test-IntuneDetection.ps1'
    [IO.File]::WriteAllText($detector, $cases.copy)
    foreach ($state in @('absent','stale','sample','removed')) {
        if ($state -eq 'removed') { [IO.File]::Delete($data) }
        elseif ($state -ne 'absent') { [IO.File]::WriteAllText($data, $state) }
        $result = & $check -Path $detector
        $found = $state -eq 'sample'
        if ($result.Detected -ne $found -or $result.Stderr -or $result.ExitCode -ne [int](!$found) -or
            ($found -and $result.Stdout.Trim() -ne 'Detected') -or (!$found -and $result.Stdout)) {
            throw "Wrong detection result for $state. $($result | Out-String)"
        }
    }
    [IO.File]::WriteAllText($detector, 'exit 0')
    if ((& $check -Path $detector).Detected) { throw 'Accepted empty detection output' }

    # Run the compact registry detectors against a stand-in registry and Windows Installer.
    $stubs = @'
if (!(Get-Alias sort -ErrorAction Ignore)) { Set-Alias sort Sort-Object } # Absent outside Windows.
function Get-ItemProperty { [CmdletBinding()] param([Parameter(Position = 0)][string[]]$Path, [string[]]$LiteralPath)
    foreach ($key in $Path + $LiteralPath) { $registry.GetEnumerator() | Where-Object { $_.Key -like $key } | ForEach-Object { $_.Value } } }
function New-Object { [CmdletBinding()] param([string]$ComObject)
    [pscustomobject]@{} | Add-Member ScriptMethod RelatedProducts { $related } -PassThru }
'@
    $native = 'HKLM:\Software\Microsoft\Windows\CurrentVersion\Uninstall\'
    $other = '{23170F69-40C1-2702-2606-000001000000}'
    $app = { param($version, $name = 'Editor') "[pscustomobject]@{ DisplayName = '$name'; Publisher = 'Contoso'; DisplayVersion = '$version' }" }
    foreach ($case in @(
        @('installed', "'${native}A' = $(& $app '2.1')", $true, 'an equal version with fewer parts'),
        @('installed', "'$($native.Replace('Software', 'Software\WOW6432Node'))A' = $(& $app '3')", $true, 'the 32-bit registry view'),
        @('installed', "'${native}A' = $(& $app '2.0.9')", $false, 'an older version'),
        @('installed', "'${native}A' = $(& $app '2.1' 'Other')", $false, 'another app'),
        @('installed', "'${native}A' = $(& $app '2.1'); '${native}B' = $(& $app '3')", $false, 'two installed apps'),
        @('related', "'$native$other' = $(& $app '26.06')", $true, 'a newer related product'),
        @('related', "'$native$other' = $(& $app '1.9')", $false, 'an older related product'),
        @('related', "'$native$other' = $(& $app '3'); '$native$($cases.product)' = $(& $app '2.1')", $false, 'two related products')
    )) {
        [IO.File]::WriteAllText($detector, "`$registry = @{ $($case[1]) }`n`$related = '$other', '$($cases.product)'`n$stubs`n$($cases.($case[0]))")
        $result = & $check -Path $detector
        if ($result.Detected -ne $case[2] -or $result.Stderr -or $result.ExitCode -ne [int](!$case[2])) {
            throw "Wrong detection result for $($case[3]). $($result | Out-String)"
        }
    }
} finally {
    if ([IO.Directory]::Exists($root)) { [IO.Directory]::Delete($root, $true) }
}
