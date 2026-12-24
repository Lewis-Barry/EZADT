import { method, removal } from './session.js'

// Map fields to live reference anchors separately from the bundled PSADT
// parameter labels. Some older parameter names are now aliases.
const reference='https://psappdeploytoolkit.com/docs/reference/'
const learn='https://learn.microsoft.com/en-us/'
const intuneGuide=learn+'intune/app-management/deployment/add-win32#'
const psModule=learn+'powershell/module/'
const copyGuide=psModule+'microsoft.powershell.management/copy-item?view=powershell-5.1#'
const powershellGuide=psModule+'microsoft.powershell.core/about/about_powershell_exe?view=powershell-5.1#'
const commandGuide=learn+'windows-server/administration/windows-commands/cmd#syntax'
const configGuide=reference+'config-settings#'
const commandDoc=(name,section='description')=>reference+'functions/'+name+'#'+section
const sessionDoc=param=>commandDoc('Open-ADTSession','-'+param)
const msiDoc=param=>commandDoc('Start-ADTMsiProcess','-'+param)
const processDoc=param=>commandDoc('Start-ADTProcess','-'+param)
const welcomeDoc=param=>commandDoc('Show-ADTInstallationWelcome','-'+param)
const progressDoc=param=>commandDoc('Show-ADTInstallationProgress','-'+param)
const balloonDoc=param=>commandDoc('Show-ADTBalloonTip','-'+param)
const restartDoc=param=>commandDoc('Show-ADTInstallationRestartPrompt','-'+param)
const intuneDocs={
  'Package name':intuneGuide+'select-the-app-package-file',
  'Install behaviour':intuneGuide+'step-2-program',
  'Retry codes':intuneGuide+'step-2-program',
  'Timeout (minutes)':intuneGuide+'step-2-program'
}
const fieldDocs={
  Name:sessionDoc('appname'),Publisher:sessionDoc('appvendor'),Version:sessionDoc('appversion'),
  Architecture:sessionDoc('apparch'),'Show version':sessionDoc('appversion'),
  'Source file':copyGuide+'-literalpath','Destination folder':copyGuide+'-destination',
  Installation:reference+'deployment-template#v4-native-template',Uninstallation:reference+'deployment-template#v4-native-template',
  'PowerShell command':reference+'deployment-template#v4-native-template',
  'File to delete':commandDoc('Remove-ADTFile','-literalpath'),
  'New folder':commandDoc('New-ADTFolder','-literalpath'),
  'Shortcut path':commandDoc('New-ADTShortcut','-literalpath'),
  'Shortcut target':commandDoc('New-ADTShortcut','-targetpath'),
  'Value type':commandDoc('Set-ADTRegistryKey','-type'),
  'Value data':commandDoc('Set-ADTRegistryKey','-value'),
  'Wait for child processes':processDoc('waitforchildprocesses'),
  'Success codes':sessionDoc('appsuccessexitcodes'),
  'Restart required':sessionDoc('apprebootexitcodes'),'Restart initiated':sessionDoc('apprebootexitcodes'),
  Transform:msiDoc('transforms'),'MSI patch':msiDoc('patches'),'MSI product code':msiDoc('productcode'),
  'App name':commandDoc('Get-ADTApplication','-name'),
  'App publisher':commandDoc('Get-ADTApplication','-filterscript'),
  'Uninstall key':commandDoc('Get-ADTApplication','-filterscript'),
  'File to remove':commandDoc('Remove-ADTFile','-literalpath'),
  'PowerShell architecture':processDoc('filepath'),'Removal PowerShell':processDoc('filepath'),
  'Removal policy':powershellGuide+'-executionpolicy-executionpolicy',
  'Patched version':intuneGuide+'step-4-detection-rules',
  'Execution policy':powershellGuide+'-executionpolicy-executionpolicy',
  'Command template':commandGuide,'Removal command':commandGuide,
  'Windows notifications':balloonDoc('force'),'Installation progress':commandDoc('Show-ADTInstallationProgress'),
  'Close applications':welcomeDoc('closeprocesses'),'Restart behaviour':commandDoc('Show-ADTInstallationRestartPrompt'),
  'Dialog branding':configGuide+'assets',
  'Notification title':balloonDoc('title'),'Notification message':balloonDoc('text'),'Notification icon':balloonDoc('icon'),
  'Apply to':sessionDoc('deploymenttype'),'Postponement scope':sessionDoc('deploymenttype'),
  'Installation message':progressDoc('statusmessage'),'Uninstallation message':progressDoc('statusmessage'),
  'Keep window on top':progressDoc('nottopmost'),
  'Process name':welcomeDoc('closeprocesses'),'Display name':welcomeDoc('closeprocesses'),
  'Block reopening':welcomeDoc('blockexecution'),'Prompt before closing':welcomeDoc('closeprocesses'),
  'Closure message':welcomeDoc('custommessagetext'),'Closure countdown (seconds)':welcomeDoc('closeprocessescountdown'),
  'Allow postponement':welcomeDoc('allowdefercloseprocesses'),'Maximum postponements':welcomeDoc('defertimes'),
  'Time between prompts (minutes)':welcomeDoc('deferruninterval'),
  'Restart message':restartDoc('custommessagetext'),'Restart countdown (seconds)':restartDoc('interactivecountdown'),
  'Organisation name':configGuide+'toolkit-settings','Dialog style':configGuide+'user-interface-settings',
  'Accent colour':configGuide+'user-interface-settings','Use default accent':configGuide+'user-interface-settings',
  'PSADT logo':configGuide+'assets','Dark logo':configGuide+'assets','Classic banner':configGuide+'assets'
}
const installerDocs={
  msi:[msiDoc('action'),msiDoc('filepath'),msiDoc('additionalargumentlist')],
  msp:[msiDoc('action'),msiDoc('filepath'),msiDoc('additionalargumentlist')],
  exe:[commandDoc('Start-ADTProcess'),processDoc('filepath'),processDoc('argumentlist')],
  ps1:[powershellGuide+'syntax',powershellGuide+'-file----filepath-args',powershellGuide+'-file----filepath-args'],
  cmd:[commandGuide,processDoc('argumentlist'),commandGuide],
  custom:[commandGuide,commandGuide,processDoc('argumentlist')],
  copy:[copyGuide+'description',copyGuide+'-literalpath']
}
const removalDocs=[msiDoc('productcode'),commandDoc('Get-ADTApplication'),installerDocs.exe[0],
  installerDocs.ps1[0],commandGuide,fieldDocs['File to remove']]
function fieldDocumentation(key,toolkit,action){
  if(!toolkit)return intuneDocs[key]||intuneGuide+'step-4-detection-rules'
  const install=installerDocs[method()]||installerDocs.exe
  switch(key){
    case 'Installation method':return install[0]
    case 'Target file':return method()?install[1]:reference+'deployment-template#files'
    case 'Installation arguments':return install[2]
    case 'Uninstall method':return removalDocs[removal().choice]
    case 'Uninstaller':return removal().choice===3?installerDocs.ps1[1]:installerDocs.exe[1]
    case 'Uninstallation arguments':return [installerDocs.msi,null,installerDocs.exe,installerDocs.ps1][removal().choice][2]
    case 'Registry key':
    case 'Value name':
      return commandDoc(action==='unset'?'Remove-ADTRegistryKey':'Set-ADTRegistryKey',key==='Registry key'?'-literalpath':'-name')
    default:return fieldDocs[key]
  }
}

export { fieldDocumentation, reference, learn }
