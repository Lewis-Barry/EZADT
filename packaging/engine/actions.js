import { psLiteral, terminationNames } from '../core.js'
import {
  userRoot, methods, validProductCode, validFolder, validFile, validKey, stageNames
} from './options.js'
import { uninstallEntries } from './registry.js'
import { scriptIssue } from './scripts.js'

function actionRules(input, identity){
  const {values, active}=input
  const {
    draft, method, removal, systemInstall, patched, removeName, removeVendor, removeKey,
    productCode, registryView
  }=identity

  function actionProfileIssue(a){
    return systemInstall()&&a.kind!=='command'&&[a.path,a.destination,a.target,a.key].some(v=>v&&(userRoot.test(v)||/^HKCU/i.test(v)))
  }
  function detectedMarker(){
    if(!draft()||patched())return
    const key=s=>s.replace(':\\','\\').toLowerCase()
    return draft().stages[1].items.findLast(a=>
      (values['Detection method']===methods[5]&&a.kind==='set'&&key(a.key)===key(values['Registry key'].trim())&&
        a.name.toLowerCase()===values['Value name'].toLowerCase()&&registryView()==='Native')||
      (values['Detection method']===methods[3]&&a.kind==='shortcut'&&key(a.path)===key(values['File or folder path'])))
  }
  function needsCleanup(marker){
    return !draft().stages[3].items.some(a=>marker.kind==='set'?
      a.kind==='unset'&&a.key===marker.key&&a.name===marker.name:a.kind==='delete'&&a.path===marker.path)
  }
  // A package-owned marker must not mask an app that was removed separately.
  function markerOwner(){
    if(!detectedMarker())return
    const hive=systemInstall()?'HKLM':'HKCU',r=removal()
    const code=method()==='msi'||r.choice===0?productCode():''
    const registration=r.choice===1
    if(!registration&&!validProductCode(code))return
    const key=registration&&removeKey()
    const match=key?'|?{$_.PSChildName -eq'+psLiteral(key)+'}':registration?'|?{$_.DisplayName -eq'+psLiteral(removeName())+'-and$_.Publisher -eq'+psLiteral(removeVendor())+'}':''
    return {
      label:key||(registration?removeName()+' by '+removeVendor():code),
      script:'if(@('+uninstallEntries(hive,registration?'*':code)+match+').Count -ne 1){exit 1}\n'
    }
  }
  function markerError(){
    if(draft()?.markerChanged)return 'The post-install action changed. Choose the suggested rule again or edit detection.'
    const a=detectedMarker()
    if(!a)return ''
    if(!draft().linkedRule&&needsCleanup(a))return 'The detection marker will remain after removal. Add a cleanup action in Uninstallation or use the suggested rule.'
    if(a.kind==='set'&&values['Expected data']!==''&&values['Expected data']!==(a.type==='DWord'?String(Number(a.data)):a.data))
      return 'The expected value differs from the post-install action. Use the suggested rule.'
    return ''
  }
  function markerCleanup(){
    const a=detectedMarker()
    if(!a||!draft().linkedRule||!needsCleanup(a))return
    return a.kind==='set'?{kind:'unset',key:a.key,name:a.name}:{kind:'delete',path:a.path}
  }
  function deploymentStages(){
    const stages=draft().stages.map(s=>s.items.slice())
    const cleanup=markerCleanup()
    if(cleanup)stages[3].push(cleanup)
    return stages
  }

  function actionIssue(a){
    if(a.kind==='terminate'){
      const names=terminationNames(a.processes||'')
      if(!names.length)return ['processes','Enter process names such as app.exe without paths or wildcards.']
      const host=names.find(name=>/^(powershell|pwsh|invoke-appdeploytoolkit|msiexec|cmd)$/i.test(name))
      if(host)return ['processes','The deployment may use '+host+'.exe. Remove it from the list.']
    }
    if(a.kind==='command'){
      const issue=a.command?scriptIssue(a.command):'Enter a PowerShell command or select Cancel.'
      if(issue)return ['command',issue]
    }
    if(a.kind==='copy'){
      if(!active.includes(a.source))return ['source','Choose a file to copy.']
      if(!validFolder(a.destination))return ['destination','Enter a full folder path such as C:\\ProgramData\\Contoso.']
    }
    if(a.kind==='delete'&&!validFile(a.path))return ['path','Enter a full file path without wildcards.']
    if(a.kind==='folder'&&!validFolder(a.path))return ['path','Enter a full folder path.']
    if(a.kind==='shortcut'){
      if(!validFile(a.target))return ['target','Enter the full path to the installed file.']
      if(!validFile(a.path)||!a.path.toLowerCase().endsWith('.lnk'))return ['path','Enter a full shortcut path ending in .lnk.']
    }
    if(['set','unset'].includes(a.kind)){
      if(!validKey(a.key))return ['key','Enter a registry key such as HKLM\\Software\\Contoso.']
      if(!a.name)return ['name','Enter a value name.']
      if(a.kind==='set'&&!a.data)return ['data','Enter the data to store.']
      if(a.kind==='set'&&a.type==='DWord'&&(!/^\d+$/.test(a.data)||+a.data>4294967295))return ['data','Enter a whole number from 0 to 4294967295.']
    }
  }

  function stageError(start=0){
    if(!draft())return ''
    for(const [s,{items,editing}] of draft().stages.entries()){
      if(s<start||s>=start+2)continue
      if(items.some(actionProfileIssue))return 'An action in '+stageNames[s]+' uses a user profile. Choose User or use a device path.'
      if(editing)return 'Save or cancel your changes under '+stageNames[s]+'.'
      if(items.some(a=>a.kind==='copy'&&!active.includes(a.source)))return 'Edit or remove the file copy under '+stageNames[s]+'.'
      // Reopened projects can hold actions the form never checked.
      const issue=items.map(actionIssue).find(Boolean)
      if(issue)return 'Edit or remove an action under '+stageNames[s]+'. '+issue[1]
    }
    return ''
  }

  return {detectedMarker, markerOwner, markerError, markerCleanup, deploymentStages, actionIssue, stageError}
}

export { actionRules }
