import { msiSwitchError } from './msi.js'
import { powerShellProcess, processCommand } from './process.js'
import { hasCommandText, expandFileTemplate } from './templates.js'
import { validFolder } from '../options.js'

function installationRules(input, identity, windowsInstaller){
  const {files, sourceFiles}=input
  const {draft, method}=identity
  const {patchError, dependencyIssue, msiCommand}=windowsInstaller

  function installError({preview=false}={}){
    if(!draft())return 'Choose a target file in Installation.'
    if(!sourceFiles[input.primary]?.size)return 'The target file is empty. Choose a different file.'
    if(['msi','msp'].includes(method())){
      const issue=dependencyIssue()||patchError()||msiSwitchError(draft().args[method()])
      if(issue)return issue
    }
    if(['cmd','custom'].includes(method())&&files[input.primary].includes('%'))return 'Rename the target file to remove the percent sign before using cmd.exe.'
    if(method()==='copy'&&!validFolder(draft().destination.trim()))return 'Enter a destination folder such as C:\\ProgramData\\Contoso.'
    if(method()==='custom'){
      const template=draft().custom
      if(!template.includes('{file}'))return 'Add {file} where the target path belongs.'
      if(!preview&&!hasCommandText(template))return 'Add a command or arguments to {file} in the command template.'
    }
    return ''
  }

  function powerShellLaunch(){
    return powerShellProcess(files[input.primary],draft().ps,draft().args.ps1?.trim())
  }

  function installCommand(options){
    if(installError(options))return ''
    const d=draft(),file=files[input.primary],quoted='"'+file+'"',args=(d.args[d.method]||'').trim()
    const suffix=args?' '+args:''
    switch(d.method){
      case 'msi':
      case 'msp':return msiCommand(quoted,suffix)
      case 'exe':
      case 'cmd':
      case 'ps1':return processCommand(d.method,quoted,suffix,powerShellLaunch)
      case 'custom':return expandFileTemplate(d.custom,file)
      case 'copy':return 'Copy '+file+' to '+d.destination.trim()
    }
  }
  const processTarget=()=>['exe','ps1','cmd'].includes(method())

  function copiedPath(){
    const folder=draft()?.destination.trim()
    return folder&&input.primary!=null?folder.replace(/\\+$/,'')+'\\'+files[input.primary].split('\\').pop():''
  }

  return {installError, powerShellLaunch, installCommand, processTarget, copiedPath}
}

export { installationRules }
