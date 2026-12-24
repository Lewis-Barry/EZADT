import { toolkitIcon, intuneIcon } from '../assets.js'
import { fieldDocumentation, reference } from '../documentation.js'
import { esc, showCommand } from './html.js'
import { view, values, method, removal } from '../session.js'

const toolkitFields={
  Name:['AppName','PSADT uses this name to identify the app in logs and messages.'],
  Publisher:['AppVendor','PSADT records the company that publishes the app in the deployment log.'],
  Version:['AppVersion','PSADT records this version in the deployment log.'],
  Architecture:['AppArch','Records the app architecture in the log and default filename. Choose device requirements separately in Intune.'],
  'Installation arguments':['Start-ADTMsiProcess -AdditionalArgumentList','Enter properties such as ALLUSERS=1. PSADT keeps its silent installation settings.'],
  'Uninstallation arguments':['Start-ADTMsiProcess -AdditionalArgumentList','Enter any MSI properties needed for removal.'],
  'Source file':['Copy-Item -LiteralPath','Choose a file from the package to copy to the device.'],
  Installation:['Install-ADTDeployment','This is the internal command PSADT runs from Invoke-AppDeployToolkit.exe.'],
  Uninstallation:['Uninstall-ADTDeployment','This is the internal command PSADT runs from Invoke-AppDeployToolkit.exe.'],
  'PowerShell command':['Install-ADTDeployment','PSADT runs this PowerShell code in the order shown. Your browser never runs it.']

}
const intuneFields={
  'Package name':['Package filename · .intunewin','Names the file you upload to Intune. EZADT adds the extension. Changing the filename leaves the app name unchanged.'],
  'Install behaviour':['Intune · Program · Install behavior','System runs the installer for the device. User runs it as the signed-in user. This sets the default detection scope.'],
  'Display name':['Detection script · $n · DisplayName','Use the name in Windows Settings under Installed apps. The installer filename can differ.'],
  Version:['Detection script · $v · DisplayVersion','The script compares the installed version with this number.'],
  'Version comparison':['Detection script · -ge or -eq','Choose which installed versions qualify. Any version skips the version check.']
}
Object.assign(intuneFields,{
  'Name match':['Detection script · DisplayName','Name with version also accepts a version or bracketed text after the name, as in 7-Zip 26.03 (x64). Contains matches the text anywhere in the name.'],
  'Detection version':['Detection script · DisplayVersion','Set the minimum or exact installed version. This leaves the app version unchanged.'],
  'Installed publisher':['Detection script · Publisher','Enter the publisher shown in Installed apps.'],
  'Edition text':['Detection script · DisplayName','If editions share an upgrade code, enter the part of the installed name that identifies this edition. Omit the version.'],
  'File check':['Get-FileHash · SHA-256','Check the file contents to detect changes. Choose File exists if the app edits the file.'],
  'Registry view':['Detection script · RegistryView','Select the view where the app writes the value. Native uses the device architecture.'],
  'Detection method':['Intune · Custom detection script','Installed app checks the registry first and can also check an executable. Registry checks only uninstall entries.'],
  'Installation scope':['Detection script · HKLM and HKCU','System checks the device. User checks the account running the script. Either accepts a match in either location.'],
  'Folder name':['Detection script · Relative folder','The script looks for this folder under each selected location. Leave it blank if the file sits directly in that location.'],
  Executable:['Detection script · FileVersion','Enter the filename, including .exe. The script reads the file version without running the app.'],
  'File path':['Detection script · Get-Item','Enter the full path to the installed file. The script reads its Windows file version.'],
  'File or folder path':['Detection script · Test-Path','Enter an exact path. A leftover folder can still count as an installation.'],
  'Check file version':['Detection script · FileVersion','Choose No to accept any version of the executable. The registry check still uses the detection version.'],
  'Custom script':['Intune · Script file','Intune expects output and exit code 0 for a match. Your browser never runs the script.'],
  'Custom path':['Detection script · Search location','Enter a base folder such as %ProgramData%. The script adds the folder name and executable.']
})
Object.assign(intuneFields,{
  'Registry key':['Detection script · OpenSubKey','Use HKLM for a device setting or HKCU for the current user. Select the registry view that contains the value.'],
  'Value name':['Detection script · -Name','Enter the value name under the registry key.'],
  'Expected data':['Detection script · -ceq','Enter the exact text or decimal number to match. Leave blank to accept any data.'],
  'Product code':['Detection script · Uninstall registry key','Enter the installed product code in braces. Choose MSI upgrade code to include related releases.']
})
Object.assign(toolkitFields,{
  'File to delete':['Remove-ADTFile -LiteralPath','Enter one file path. This action leaves the parent folder intact.'],
  'New folder':['New-ADTFolder -Path','Enter the full path of the folder to create.'],
  'Shortcut path':['New-ADTShortcut -Path','Enter the full path, including the shortcut name and .lnk extension.'],
  'Shortcut target':['New-ADTShortcut -TargetPath','Enter the full path to the installed file that the shortcut opens.'],
  'Registry key':['Set-ADTRegistryKey / Remove-ADTRegistryKey -Key','Use HKLM for a device setting or HKCU for the account running the package.'],
  'Value name':['Set-ADTRegistryKey / Remove-ADTRegistryKey -Name','Name the individual value under the key.'],
  'Value type':['Set-ADTRegistryKey -Type','Choose String for text or DWord for a whole number.'],
  'Value data':['Set-ADTRegistryKey -Value','Enter the data to store in the registry value.']
})
Object.assign(toolkitFields,{
  'Wait for child processes':['Start-ADTProcess -WaitForChildProcesses','Wait for processes that the installer starts. Leave this off if the installer opens the app when it finishes.'],
  'Success codes':['Open-ADTSession -AppSuccessExitCodes','These codes mean the installer finished successfully.'],
  'Restart required':['Open-ADTSession -AppRebootExitCodes','Installation succeeded. A restart is still needed.'],
  'Restart initiated':['Open-ADTSession -AppRebootExitCodes','The installer has already started a restart.'],
  'Patched version':['DisplayVersion','Enter the version Windows lists after this patch. Detection accepts this version or newer.'],
  'Removal PowerShell':['Start-ADTProcess -FilePath','Use the PowerShell host that can load the removal script’s modules.'],
  'Removal policy':['PowerShell -ExecutionPolicy','Inherit uses the current policy. Group Policy takes precedence.'],
  'MSI patch':['Start-ADTMsiProcess -Patches','Apply this MSP file with the selected installer.'],
  'Uninstall method':['Uninstall-ADTDeployment','Choose how the package removes this app.'],
  'MSI product code':['Start-ADTMsiProcess -ProductCode','Enter the product code from the installed MSI. Leave it blank to use the packaged MSI when available.'],
  'App name':['Get-ADTApplication -Name','Match the exact name in Installed apps. PSADT checks the device during removal.'],
  'App publisher':['Get-ADTApplication -FilterScript','Match the publisher too. Removal stops if more than one app matches.'],
  'Uninstall key':['Get-ADTApplication -FilterScript','Optional. Enter the app’s key name under Uninstall in the registry. Removal then matches the key and ignores the name and publisher.'],
  'Uninstaller':['Start-ADTProcess -FilePath','Choose a packaged executable or script to remove the app.'],
  'File to remove':['Remove-ADTFile -LiteralPath','Remove this file only. Other files in the folder stay in place.']
})
Object.assign(intuneFields,{
  'Retry codes':['Intune · Return codes · Retry','Ask Intune to try again. For example, 1618 means another installation is in progress.'],
  'Timeout (minutes)':['Intune · Installation time required','Leave this blank to use the Intune default. Allow time for all actions.']
})
Object.assign(toolkitFields,{
  'PowerShell architecture':['Start-ADTProcess -FilePath','Use 32-bit if the script needs 32-bit modules. This setting only affects the selected script.'],
  'Execution policy':['Start-ADTProcess -ArgumentList · -ExecutionPolicy','Inherit leaves the policy switch out. The script can inherit a policy from PSADT. Bypass requests an exception for this process.'],
  Transform:['Start-ADTMsiProcess -Transforms','Apply an MST file to change the installer’s settings. Select None to use its defaults.'],
  'Destination folder':['Copy-Item -Destination','Enter the folder on the device where the file belongs. The file keeps its name.'],
  'Command template':['Start-ADTProcess','Use {file} for the target path. EZADT adds quotes around it. Use cmd.exe syntax.'],
  'Removal command':['Uninstall-ADTDeployment','Enter the full command, including the program name. cmd.exe starts in the package’s Files folder.']
})
Object.assign(toolkitFields,{
 'Windows notifications':['Show-ADTBalloonTip -Force','Windows can show a message during a silent deployment. Users do not need to respond.'],
 'Installation progress':['Show-ADTInstallationProgress','A progress window stays open while the installer runs.'],
 'Close applications':['Show-ADTInstallationWelcome -CloseProcesses','Choose which processes to close and whether to give users time to save their work.'],
 'Restart behaviour':['Show-ADTInstallationRestartPrompt','Choose who handles a restart request. PSADT can start a countdown for a signed-in user.'],
 'Dialog branding':['Assets · UI','Change the appearance of PSADT dialogs. Windows controls notification layouts.'],
 'Notification title':['-BalloonTipTitle','The heading appears above the message.'],
 'Notification message':['-BalloonTipText','Windows displays this message for the selected event.'],
 'Notification icon':['-BalloonTipIcon','Choose the symbol for this event. Windows may hide it.'],
 'Apply to':['DeploymentType','Choose when the package uses these settings.'],
 'Installation message':['-StatusMessage','Users see this text while the app installs.'],
 'Uninstallation message':['-StatusMessage','Users see this text while the app uninstalls.'],
 'Show version':['AppVersion','Include the version in the progress window title.'],
 'Keep window on top':['-NotTopMost','Keep progress above other windows. Turning this off allows other windows to cover it.'],
 'Process name':['CloseProcesses · Name','Enter the name from Task Manager without .exe. Windows uses it to find the running app.'],
 'Display name':['CloseProcesses · Description','Users see this name above the executable. Leave it blank to use the description Windows provides.'],
 'Block reopening':['-BlockExecution','Stop the listed apps from reopening during the deployment.'],
 'Prompt before closing':['Show-ADTInstallationWelcome','Give users time to save their work before the listed apps close.'],
 'Closure message':['-CustomText · CloseAppsPrompt.CustomMessage','Tell users which apps to close.'],
 'Closure countdown (seconds)':['-CloseProcessesCountdown','The countdown starts when users have no postponements left.'],
 'Allow postponement':['-AllowDeferCloseProcesses','Offer postponement while a listed app is running.'],
 'Postponement scope':['DeploymentType','Choose which operation users can postpone.'],
 'Maximum postponements':['-DeferTimes','Limit how many times users can postpone.'],
 'Time between prompts (minutes)':['-DeferRunInterval','Set the minimum wait before PSADT can ask again. Intune controls when the installer retries.'],
 'Restart message':['-CustomText · RestartPrompt.CustomMessage','Explain why the device needs to restart.'],
 'Restart countdown (seconds)':['-CountdownSeconds','The device restarts when the countdown ends.'],
 'Dialog style':['UI.DialogStyle','Fluent uses a square logo. Classic uses a wide banner.'],
 'Organisation name':['Toolkit.CompanyName','Leave blank to use the toolkit name.'],
 'Accent colour':['UI.FluentAccentColor','Sets the progress bar and button colour in Fluent dialogs.'],
 'Use default accent':['UI.FluentAccentColor','Use the default PSADT colour. The preview shows a sample blue.'],
 'PSADT logo':['Assets.Logo','The notification tray uses the same icon in light and dark mode.'],
 'Dark logo':['Assets.LogoDark','Choose a separate PNG for dark dialogs or reuse the company logo.'],
 'Classic banner':['Assets.Banner','Use a 450 × 50 PNG for Classic dialogs.']
})
// Resolve help for the current form without changing labels used on other pages.
function toolkitField(key,index){
  if(key==='Target file'&&view.page===1)return ['Files','Choose the installer to read its app details.']
  if(key==='Target file'||key==='Installation method'){
    const kind=method()
    const param=['ps1','cmd'].includes(kind)?'Start-ADTProcess -ArgumentList':kind==='copy'?'Copy-Item -LiteralPath':['msi','msp'].includes(kind)?'Start-ADTMsiProcess -FilePath':'Start-ADTProcess -FilePath'
    if(key==='Target file')return [kind==='custom'?'Command template · {file}':param,'Choose the file to run or copy. The other files stay in the package.']
    return [kind==='custom'?'Command template':param.split(' ')[0],'Choose how the package uses the target file. Changing the method updates the command preview.']
  }
  if(key==='Installation arguments'&&!['msi','msp'].includes(method()))
    return ['Start-ADTProcess -ArgumentList','PSADT supplies the file name. Enter only the arguments.']
  if(key==='Uninstallation arguments'&&[2,3].includes(removal()?.choice))
    return ['Start-ADTProcess -ArgumentList','Enter any options the uninstaller needs to run silently.']
  if(key==='PowerShell command'&&index>=2)return ['Uninstall-ADTDeployment',toolkitFields[key][1]]
  return toolkitFields[key]
}

function fieldLabel(k,index='',action){
  const detectionPage=view.page===4
  const toolkit=!detectionPage && toolkitField(k,index)
  const setting=toolkit || intuneFields[k]
  if(!setting)return k
  const [parameter,description]=setting
  const id='tip-'+k.replaceAll(' ','-')+index
  const icon=toolkit?toolkitIcon:intuneIcon
  const name=toolkit?'PSADT':'Microsoft Intune'
  const href=fieldDocumentation(k,toolkit,action)
  const docName=href.startsWith(reference)?'PSADT':'Microsoft Learn'
  const link='<a href="'+esc(href)+'" target="_blank" rel="noopener noreferrer" aria-label="View documentation for '+esc(k)+' on '+docName+' (opens in a new tab)">View documentation <span aria-hidden="true">↗</span></a>'
  return '<span class="field-name">'+k+'<img class="field-mark" src="'+icon+'" alt="'+name+'" tabindex="0" aria-describedby="'+id+'" onmouseenter="EZADT.positionTip(this)" onfocus="EZADT.positionTip(this)" onclick="event.preventDefault();this.focus();EZADT.positionTip(this)"><span class="field-tip" role="group" id="'+id+'">'+esc(description)+showCommand(parameter,!parameter.startsWith('Intune'),'code')+link+'</span></span>'
}
function field(k,opts,current=values[k]){let attr=' data-key="'+k+'" oninput="EZADT.update(this)"';return '<label class=field>'+fieldLabel(k)+(opts?'<select'+attr+'>'+opts.map(o=>'<option '+(o===current?'selected':'')+'>'+esc(o)+'</option>').join('')+'</select>':'<input'+attr+' value="'+esc(current??'')+'">')+'</label>'}

export { fieldLabel, field, toolkitFields, intuneFields }
