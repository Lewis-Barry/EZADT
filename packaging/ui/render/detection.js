import { methods, roots, scopes } from '../../engine/options.js'
import { fieldLabel, field } from './fields.js'
import { B, esc, I, v, note, guidance, scriptEditor, highlightScript } from './html.js'
import { rules, values, method, view, selectedRoots, currentProject, draft, removal } from '../session.js'

function suggestedRule(){
  const rule=rules.detectionSuggestion()
  if(!rule||!rules.markerError()&&Object.entries(rule.fields).every(([k,v])=>values[k]===v))return ''
  return '<div class="rule-suggestion">'+B('Use '+esc(rule.label)+(method()!=='copy'&&[methods[3],methods[5]].includes(rule.fields['Detection method'])?' and remove it on uninstall':''),'EZADT.useSuggestion()','link','Checkmark Circle')+'</div>'
}
const versionInName=()=>{const v=rules.detectionVersion();return v.includes('.')&&rules.installedName().includes(v)}

function advancedDetection(){
  const {auto,user,system,anyVersion}=rules.detectionOptions()
  const check=(key,label,checked,handler,disabled=false)=>
    '<label><input type="checkbox" data-key="'+key+'" '+(checked?'checked ':'')+(disabled?'disabled ':'')+'onchange="'+handler+'">'+esc(label)+'</label>'
  let html='<details id="advanced" '+(view.advancedOpen?'open':'')+' ontoggle="if(this.isConnected)EZADT.setDetectionOpen(this.open)"><summary>'+I('Chevron Right')+'Advanced detection settings</summary>'
  html+='<fieldset><legend>Registry locations</legend><div class="checks">'+
    [system,user].map((on,i)=>check('reg'+i,i?'Current user':'Device',on,'EZADT.toggleRegistry('+i+',this.checked)',on&&!(system&&user))).join('')+'</div></fieldset>'
  if(auto){
    html+='<fieldset><legend>File locations</legend>'
    if(user)html+='<div class="checks">'+roots.map((path,i)=>check('root'+i,path,selectedRoots.has(path),'EZADT.toggleRoot('+i+',this.checked)')).join('')+'</div>'
    else html+='<p>'+(rules.systemInstall()?'Choose User in Package information to check AppData.':'Select User only or Either to include AppData.')+'</p>'
    html+=currentProject.extraPaths.map((path,i)=>'<div class="field"><label for="path'+i+'">'+fieldLabel('Custom path',i)+'</label><div class="filename"><input id="path'+i+'" value="'+esc(path)+'" placeholder="C:\\Program Files" oninput="EZADT.editPath('+i+',this.value)">'+B('Remove','EZADT.removePath('+i+')','link')+'</div></div>').join('')+
      B('Add custom path','EZADT.addPath()','link','Add')+'</fieldset>'
    if(user||currentProject.extraPaths.length)html+=field('Folder name')+field('Executable')+(anyVersion?'':field('Check file version',['Yes','No']))
  }
  return html+B('Restore defaults','EZADT.restoreDetection()','link restore','Arrow Sync')+'</details>'
}
function detectionReport(){
  const {method,registry,system,user,bases,contains,versioned,key,anyVersion}=rules.detectionOptions()
  if(rules.detectionError()||method===methods[4])return ''
  const version='version '+esc(rules.detectionVersion())+(values['Version comparison']==='Exact version'?' only':' or newer')
  const lines=[]
  if(method===methods[5]){
    lines.push('The script checks <b>'+esc(rules.registryValuePath())+'</b> for <b>'+v('Value name')+'</b>.',values['Expected data']?'The data must match <b>'+v('Expected data')+'</b>.':'Any data qualifies.')
  }else if(method===methods[7]){
    lines.push('The script checks for one MSI from '+esc(rules.installedPublisher())+' with upgrade code '+esc(rules.meta().UpgradeCode)+' and '+version+'.')
    if(rules.editionText())lines.push('The installed name must include <b>'+esc(rules.editionText())+'</b>.')
  }else if(method===methods[6]){
    lines.push('The script checks the '+(values['Install behaviour']==='User'?'current user’s':'device’s')+' uninstall entries for <b>'+esc(rules.patched()?rules.productCode():values['Product code'])+'</b>.','It accepts '+version+' with the same product code.')
  }else if(registry){
    const who=system?(user?'the device and the current user':'the device'):'the current user'
    lines.push('The script looks for '+(key?'the uninstall key <b>'+esc(key)+'</b>':(contains?'a name containing ':versioned?'':'the exact name ')+'<b>'+v('Display name')+'</b>'+(versioned?', with or without a version or architecture after it,':''))+
      (!key&&rules.installedPublisher()?' by '+esc(rules.installedPublisher()):'')+' in the 32-bit and 64-bit registry entries for '+who+'.',
      anyVersion?'Any version qualifies.':'It accepts '+version+'.')
    if(bases.length){
      const file=[values['Folder name'],values.Executable].filter(Boolean).map(esc).join('\\')
      const where=bases.every(path=>roots.includes(path))?(bases.length===1?esc(bases[0]):'the selected AppData folders'):bases.map(esc).join(', ')
      lines.push('If no registry entry matches, the script looks for <b>'+file+'</b> in '+where+'. '+(!anyVersion&&values['Check file version']==='Yes'?'The same version rule applies.':'Any file version qualifies.'))
    }
  }else if(method===methods[2])lines.push('Intune checks for <b>'+v('File path')+'</b> '+version+'.')
  else if(rules.verifyCopy())lines.push('Intune checks that <b>'+v('File or folder path')+'</b> matches the source file’s SHA-256 checksum.')
  else lines.push('Intune detects the app if <b>'+v('File or folder path')+'</b> exists.')
  const owner=rules.markerOwner()
  if(owner)lines.push('Windows must also list '+esc(owner.label)+' as installed.')
  const warning=(registry&&rules.systemInstall()&&values['Installation scope']===scopes[2]
    ?note('System checks only the device. Choose User in Package information to include the signed-in account.'):'')+
    (registry&&!key&&versionInName()?guidance('The name includes the version. Detection fails after an update. Remove the version.','warning'):'')
  return '<h2>Detection summary</h2>'+(lines.length===1?'<p>'+lines[0]+'</p>':'<ol>'+lines.map(line=>'<li>'+line+'</li>').join('')+'</ol>')+warning
}
function cleanupNote(){
  const action=rules.markerCleanup()
  return action?note('After uninstallation, PSADT removes '+esc(action.kind==='delete'?action.path:action.key+'\\'+action.name)+'.'):''
}
function detection(){
  const {method,registry,auto,flexible,key,anyVersion}=rules.detectionOptions()
  if(rules.patched())return (rules.patchError()?'':note('The patch requires product '+esc(rules.productCode())+' at version '+esc(rules.detectionVersion())+' or newer. Change these values in Installation.'))+preview()
  let html=field('Detection method',rules.meta().UpgradeCode&&draft().method==='msi'&&rules.meta().ProductCode?methods:methods.slice(0,7))+'<div id="suggestion">'+suggestedRule()+'</div>'
  const versionFields=()=>{
    const options=['This version or newer','Exact version']
    if(auto)options.push('Any version')
    return field('Version comparison',options)+(anyVersion?'':field('Detection version',null,rules.detectionVersion()))
  }
  if(method===methods[5])html+=field('Registry key')+field('Value name')+field('Expected data')+field('Registry view',['Native','32-bit'],rules.registryView())
  else if(method===methods[6])html+=field('Product code')+versionFields()
  else if(method===methods[7]){
    html+=field('Installed publisher',null,rules.installedPublisher())+field('Edition text').replace('<input ','<input placeholder="Optional" ')+versionFields()
    if(removal()?.choice===0)html+=note('PSADT can remove a newer release. Choose MSI product code to limit removal to one product.')
  }
  else if(method===methods[4]){
    html+='<label class="custom-script">'+fieldLabel('Custom script')+scriptEditor('data-key="Custom script"',values['Custom script'],'EZADT.update(this)')+'</label>'+
      note('For a match, write a message to standard output and exit with code 0. Your browser never runs the script.')
  }else{
    if(registry){
      if(flexible)html+=field('Name match',['Name with version','Exact name','Contains'])
      if(key)html+=field('Uninstall key',null,key).replace('<input ','<input readonly ')+'<div class="field winget-field"><span></span><small class="muted">Change the key in Uninstallation.</small></div>'
      else html+=field('Display name')+field('Installed publisher',null,rules.installedPublisher())
    }else html+=field(method===methods[2]?'File path':'File or folder path')
    if(method===methods[3]&&draft()?.method==='copy')html+='<div id="copyCheck" '+(rules.isCopiedFileRule()?'':'hidden')+'>'+field('File check',['SHA-256','File exists'],values['File check']||'SHA-256')+'</div>'
    if(method!==methods[3])html+=versionFields()
    if(registry)html+=field('Installation scope',scopes)+advancedDetection()
  }
  html+='<div id="cleanup">'+cleanupNote()+'</div>'
  return html+'<section id="report" aria-live="polite">'+detectionReport()+'</section>'+preview()
}
function scriptActions(){
  const actions=B('Copy script','EZADT.copyText(0)','','Copy')+(view.page===7?'':B('Download .ps1','EZADT.downloadScript()','','Arrow Download'))
  return '<div class="bar script-actions">'+(rules.detectionError()?actions.replaceAll('<button ','<button disabled '):actions)+'</div>'
}
function detectionSummary(){return esc(rules.detectionSummaryText())}

function preview(){
  const detector=view.page===7&&view.downloads?.plan.detector
  const error=detector?'':rules.detectionError()
  return scriptActions()+'<div id="scriptError" role="status">'+esc(error)+'</div><pre class="powershell" id="ps" tabindex="0" '+(error?'hidden':'')+'>'+highlightScript(detector?detector.text:rules.scriptText())+'</pre>'
}

export { suggestedRule, detectionReport, cleanupNote, detection, detectionSummary, preview }
