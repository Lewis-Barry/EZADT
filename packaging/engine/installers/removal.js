import { matchingMsiUninstall, installedAppUninstall } from '../../core.js'
import { msiSwitchError, msiDefaults } from './msi.js'
import { hasCommandText, expandFileTemplate } from './templates.js'
import { extension, validProductCode, validFile } from '../options.js'

function removalRules(input, identity, installationRules){
  const {values, files, active, sourceFiles}=input
  const {
    draft, method, removal, familyRule, removeName, removeVendor, removeKey, nsisApp, productCode
  }=identity
  const {copiedPath}=installationRules

  function powerShellRemoval(){
    const r=removal(),ps=draft().ps
    return {architecture:r.architecture??ps?.architecture??'64-bit',policy:r.policy??ps?.policy??'Inherit'}
  }

  function removalTemplate(){
    return draft().uninstall[method()]??'{file}'
  }

  function removalFiles(r){
    return active.filter(i=>extension(files[i])===(r.choice===2?'exe':'ps1'))
  }
  function removalSwitches(){
    const command=removalTemplate().trim()
    return /^[-/]/.test(command)?command:''
  }
  function executableRemoval(file,args){
    return ('".\\'+files[file]+'" '+args).trim()
  }

  function removalError({preview=false}={}){
    const r=removal()
    if(!r)return ''
    if(r.choice===0&&msiSwitchError(draft().removeArgs))return msiSwitchError(draft().removeArgs)
    if(r.choice===0&&!(method()==='msi'&&!draft().product)&&!validProductCode(draft().product))return 'Enter the MSI product code in braces or choose another method.'
    if(r.choice===1&&/[\\/]/.test(removeKey()))return 'Enter the key name only, without its registry path.'
    if(r.choice===1&&!removeKey()&&!removeName())return 'Enter the name shown in Installed apps.'
    if(r.choice===1&&!removeKey()&&!removeVendor())return 'Enter the publisher shown in Installed apps.'
    if((r.choice===2||r.choice===3)&&!removalFiles(r).includes(r.files[r.choice]))return 'Choose an uninstaller or add one in Source files.'
    if([2,3].includes(r.choice)&&!sourceFiles[r.files[r.choice]]?.size)return 'The uninstaller is empty. Choose a different file.'
    if(!preview&&r.choice===2&&method()==='exe'&&r.files[2]===input.primary&&!r.args[2]?.trim())return 'Enter uninstall arguments for the installer or choose another uninstaller.'
    if(r.choice===4){
      const template=removalTemplate().trim()
      if(!template)return 'Enter a removal command or choose another method.'
      if(removalSwitches())return 'Enter the program name before the arguments or choose Executable.'
      if(template.includes('{file}')&&files[input.primary].includes('%'))return 'Rename the target file to remove the percent sign before using cmd.exe.'
      if(!preview&&!hasCommandText(template))return 'Add uninstall arguments to {file} or enter a full removal command.'
    }
    if(r.choice===5&&!validFile(r.path??copiedPath()))return 'Enter the full path to the file to remove.'
    return ''
  }
  function removeCommand(options){
    const r=removal()
    if(!r||removalError(options))return ''
    const choice=r.choice
    if(choice===0){
      if(familyRule())return matchingMsiUninstall(draft().removeArgs)
      const target=productCode()||'"'+files[input.primary]+'"'
      return ('msiexec /x '+target+msiDefaults+' '+draft().removeArgs).trim()
    }
    if(choice===1){
      return Object.values(installedAppUninstall({scope:values['Install behaviour'],key:removeKey(),name:removeName(),vendor:removeVendor(),nsis:nsisApp()})).join('\n')
    }
    if(choice===4)return expandFileTemplate(removalTemplate().trim(),files[input.primary])
    if(choice===5)return "Remove-ADTFile -LiteralPath '"+(r.path??copiedPath()).replaceAll("'","''")+"'"
    if(choice===2)return executableRemoval(r.files[2],r.args[2]||'')
    const path='".\\'+files[r.files[choice]]+'"'
    const ps=powerShellRemoval()
    const host='%SystemRoot%\\'+(ps.architecture==='32-bit'?'SysWOW64':'System32')+'\\WindowsPowerShell\\v1.0\\powershell.exe'
    return ((choice===3?host+' -NoProfile -NonInteractive '+(ps.policy==='Bypass'?'-ExecutionPolicy Bypass ':'')+'-File ':'')+path+' '+(r.args[choice]||'')).trim()
  }

  return {powerShellRemoval, removalTemplate, removalFiles, removalSwitches, removalError, removeCommand}
}

export { removalRules }
