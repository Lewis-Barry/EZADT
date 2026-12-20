# Run a reviewed detector in a fresh instance of the current PowerShell host.
# This executes the script with the current account's permissions.
[CmdletBinding()]
param(
    [Parameter(Mandatory, Position = 0)]
    [string]$Path
)
$ErrorActionPreference = 'Stop'
$file = Get-Item -LiteralPath $Path
if ($file -isnot [IO.FileInfo] -or $file.Extension -ne '.ps1' -or $file.FullName.Contains('"')) {
    throw 'Choose a PowerShell detection script (.ps1).'
}
$engine = if ($PSVersionTable.PSEdition -eq 'Desktop') { 'powershell.exe' } elseif ($IsWindows) { 'pwsh.exe' } else { 'pwsh' }
$process = [Diagnostics.Process]::new()
try {
    $process.StartInfo.FileName = Join-Path $PSHOME $engine
    $process.StartInfo.Arguments = '-NoProfile -NonInteractive -File "' + $file.FullName + '"'
    $process.StartInfo.UseShellExecute = $false
    $process.StartInfo.RedirectStandardOutput = $true
    $process.StartInfo.RedirectStandardError = $true
    $null = $process.Start()
    $output = $process.StandardOutput.ReadToEndAsync()
    $errors = $process.StandardError.ReadToEndAsync()
    if (!$process.WaitForExit(60000)) {
        $process.Kill()
        throw 'The detector ran for over a minute. Check it for prompts or slow operations.'
    }
    [pscustomobject]@{
        Account = [Environment]::UserName
        HostBits = [IntPtr]::Size * 8
        ExitCode = $process.ExitCode
        Stdout = $output.Result
        Stderr = $errors.Result
        Detected = $process.ExitCode -eq 0 -and $output.Result.Trim().Length -gt 0 -and !$errors.Result
    }
} finally {
    $process.Dispose()
}
