import { msiSwitchError } from '../../engine/installers/msi.js'
import { extension, codeKeys, removalMethods, defaultMethod, installers } from '../../engine/options.js'
import { cleanupNote } from './detection.js'
import { field, fieldLabel } from './fields.js'
import { note, esc, I, guidance, B, table, powerShellCode, showCommand, go } from './html.js'
import { installStages } from './stages.js'
import { powerShellSummary, removalIsPowerShell } from './summary.js'
import { scanField, wingetScopeNote, wingetField } from './suggestions.js'
import { method, files, active, view, currentProject, rules, draft, values, removal } from '../session.js'
import { wingetFound, scanned } from '../suggestions.js'

function patchFields(){
  return field('MSI product code')+field('Patched version')+
    note(method()==='msi'?'Existing installations receive the patch. New installations receive the MSI and patch together. Removal uninstalls the app.':
      'Install the base MSI first. Supply a removal command for this patch.')
}
function dependencyPicker(id,list,selected){
  if(!list.length&&selected==null)return ''
  const options=[['','None'],...list.map(i=>[i,files[i]])]
  if(selected!=null&&!list.includes(selected))options.push([selected,'Missing file · '+files[selected]])
  return targetSelect(id,options,selected??'')
}

const transforms=()=>active.filter(i=>extension(files[i])==='mst')
function targetSelect(key,options,current){
  return '<div class="field"><label for="'+key+'">'+fieldLabel(targetLabels[key])+'</label><select id="'+key+'" onchange="EZADT.changeTarget(this)">'+
    options.map(([id,name])=>'<option value="'+id+'" '+(id===current?'selected':'')+'>'+esc(name)+'</option>').join('')+'</select></div>'
}
const targetLabels={targetFile:'Target file',installMethod:'Installation method',transformFile:'Transform',patchFile:'MSI patch',removeMethod:'Uninstall method',removeFile:'Uninstaller'}
function targetPicker(){
  const options=active.map(i=>[i,files[i]])
  if(currentProject.primary==null)options.unshift(['','Choose a file'])
  return targetSelect('targetFile',options,currentProject.primary??'')
}
function powerShellCommand(){
  const launch=rules.powerShellLaunch()
  const join=' `\n    '
  return ['Start-ADTProcess -FilePath "'+launch.executable+'"',
    '-WorkingDirectory '+launch.workingDirectory,
    "-ArgumentList '"+launch.arguments.replaceAll("'","''")+"'"].join(join)
}
function powerShellSettings(){
  const ps=draft().ps
  return '<details id="advanced" class="ps-options" '+(view.powerShellOptions.get(ps)?'open':'')+' ontoggle="if(this.isConnected)EZADT.togglePowerShell(this.open)">'+
    '<summary>'+I('Chevron Right')+'Advanced PowerShell settings<small class="muted" id="psChoice">'+powerShellSummary()+'</small></summary>'+
    field('PowerShell architecture',['64-bit','32-bit'])+field('Execution policy',['Inherit','Bypass'])+
    '<div id="psPolicyNote">'+policyNote()+'</div></details>'
}
function policyNote(){
  return draft().ps.policy==='Bypass'?guidance('Bypass skips execution policy checks for this process. Group Policy still takes precedence.','warning'):''
}
function packagePreview(type,preview){
  const install=type==='Install'
  const heading=install?'Installation inside the package':'Removal inside the package'
  return '<h2 class="package-step">'+heading+'</h2><div id="'+(install?'install':'remove')+'Preview" aria-live="polite">'+preview+'</div>'+
    '<p>Intune starts PSADT. Copy the <b>'+type+' command</b> from the Download page.</p>'
}
function msiSettings(install){
  const action=install?'installation':'uninstallation'
  const label=install?'Installation arguments':'Uninstallation arguments'
  return '<summary>'+I('Chevron Right')+'Advanced '+action+' settings<small class="muted">Silent by default</small></summary>'+
    (method()==='msi'?scanField(label):field(label)).replace('<input ','<input placeholder="Optional MSI properties" ')
}
function advancedInstall(){
  if(method()==='copy')return ''
  const msi=['msi','msp'].includes(method())
  const open=view.installOptions.get(draft())||rules.codeError()||(msi&&msiSwitchError(values['Installation arguments']))
  return '<details class="fold'+(msi?' msi-options':'')+'" id="installOptions" '+(open?'open':'')+' ontoggle="if(this.isConnected)EZADT.setInstallOpen(this.open)">'+
    (msi?msiSettings(true):'<summary>'+I('Chevron Right')+'Advanced installation settings</summary>')+
    (rules.processTarget()?field('Wait for child processes',['No','Yes']):'')+
    field('Timeout (minutes)').replace('<input ','<input placeholder="Use Intune default" inputmode="numeric" ')+
    '<h3>Return codes</h3><p class="muted">Separate multiple codes with commas. Other codes count as failures.</p>'+
    codeKeys.map(k=>field(k)).join('')+'<div id="codeIssue" role="status">'+(rules.codeError()?guidance(rules.codeError(),'error'):'')+'</div>'+
    B('Restore defaults','EZADT.resetOptions()','link')+'</details>'
}
function returnCodeTable(){
  if(!draft()||method()==='copy'||rules.codeError())return ''
  return '<h3>Intune return codes</h3><p>PSADT returns 0 for installer success codes '+esc(draft().options['Success codes'])+'.</p>'+table(['PSADT code','Intune result'],rules.returnCodeRows())
}
const keyFromWinget=()=>!!rules.removeKey()&&rules.removeKey()===wingetFound()?.key
function removalPreview(){
  const options={preview:true}
  const issue=rules.removalError(options)
  if(method()==='exe'&&removal().choice===4&&rules.removalSwitches()){
    return guidance('Enter a program name before the arguments. If '+files[currentProject.primary]+' supports these arguments for removal, you can use it as the uninstaller.')+
      B('Use installer with these arguments','EZADT.useInstallerForRemoval()','outline')
  }
  if(issue)return guidance(issue)
  if(removal().choice===0&&rules.familyRule()){
    const error=rules.detectionError()
    if(error)return guidance('Check Detection. '+error,'error')
    const version=rules.detectionVersion()+(values['Version comparison']==='Exact version'?' only':' or newer')
    return powerShellCode(rules.removeCommand(options),'pre')+
      '<p>PSADT finds the product code automatically. Removal runs only if one release matches the detection rule (version '+esc(version)+').</p>'
  }
  return showCommand(rules.removeCommand(options),removalIsPowerShell(),'pre')+
    (removal().choice===1?'<p>PSADT finds the app on the device and runs its registered silent uninstaller.'+(rules.nsisApp()?' EZADT adds /S if the app registers no silent uninstaller.':'')+'</p>':'')
}
function uninstallation(){
  if(!draft())return go('Choose target file',2,'link')
  const r=removal(),choice=r.choice
  let html=targetSelect('removeMethod',removalMethods.map((x,i)=>[i,i===0&&rules.familyRule()?'Matching MSI release':x]),choice)
  if(choice===0){
    if(!rules.familyRule()&&!rules.patched())html+=field('MSI product code')
    html+='<details class="fold msi-options" id="removeOptions" '+(draft().removeArgs.trim()||scanned()?'open':'')+'>'+msiSettings(false)+'</details>'
  }else if(choice===1){
    html+=field('Uninstall key')+'<div class="field winget-field" id="keySource"'+(keyFromWinget()?'':' hidden')+'><span></span><small class="muted">From '+esc(wingetFound()?.id||'')+' on WinGet</small></div>'+
      '<div id="nameMatch"'+(rules.removeKey()?' hidden':'')+'>'+field('App name')+field('App publisher')+'</div>'+wingetScopeNote()
  }else if(choice===4){
    html+=field('Removal command')+'<div class="field"><span></span><small class="muted">Use <code>{file}</code> for the quoted target path or enter a full removal command.</small></div>'
    if(method()==='msp')html+=note('Use the vendor’s silent patch removal command. Verify that the patch supports removal.')
  }
  else if(choice===5)html+=field('File to remove')
  else{
    const list=rules.removalFiles(r)
    html+=targetSelect('removeFile',[['','Choose a file'],...list.map(i=>[i,files[i]])],list.includes(r.files[choice])?r.files[choice]:'')+(choice===2&&method()==='exe'?wingetField('Uninstallation arguments'):field('Uninstallation arguments'))
  }
  html+='<div id="cleanup">'+cleanupNote()+'</div>'
  if(choice===2&&r.previousExecutable)html+=B('Undo and return to custom command','EZADT.undoInstallerRemoval()','link')
  if(choice===3){
    const ps=rules.powerShellRemoval()
    html+=field('Removal PowerShell',['64-bit','32-bit'],ps.architecture)+field('Removal policy',['Inherit','Bypass'],ps.policy)
  }
  return '<div class="target-fields">'+html+'</div>'+packagePreview('Uninstall',removalPreview())+installStages(2)
}

function installPreview(){
  const options={preview:true}
  const issue=rules.installError(options)
  if(issue)return guidance(issue)
  const command=method()==='ps1'&&view.powerShellOptions.get(draft().ps)?powerShellCommand():rules.installCommand(options)
  return showCommand(command,method()==='ps1','pre')+
    (rules.msiUpdate()?note('If an older version with the same product code is installed, the package reinstalls the app from this MSI.'):'')
}
function installation(){
  const d=draft(),kind=method(),base=defaultMethod(files[currentProject.primary])
  let html='<div class="target-fields">'+targetPicker()
  if(!d)return html+'</div>'+note('Choose the file to run or copy. The other files stay in the package.')
  const options=[...new Set([base,'copy','custom'])]
  html+=targetSelect('installMethod',options.map(k=>[k,installers[k]]),kind)
  if(kind==='msi'){
    html+=dependencyPicker('transformFile',transforms(),d.transform)
    html+=dependencyPicker('patchFile',active.filter(i=>extension(files[i])==='msp'),d.patch)
  }
  if(rules.patched())html+=patchFields()
  if(kind==='copy')html+=field('Destination folder')
  else if(kind==='custom')html+=field('Command template')+'<div class="field"><span></span><small class="muted">Use {file} for the quoted path, as in <code>reg.exe import {file}</code>.</small></div>'
  else if(!['msi','msp'].includes(kind))html+=kind==='exe'?wingetField('Installation arguments'):field('Installation arguments')
  if(kind==='ps1')html+=powerShellSettings()
  html+=advancedInstall()
  return html+'</div>'+packagePreview('Install',installPreview())+installStages()
}

export {
  targetPicker, policyNote, returnCodeTable, removalPreview, uninstallation, installPreview,
  installation, transforms, targetLabels, keyFromWinget
}
