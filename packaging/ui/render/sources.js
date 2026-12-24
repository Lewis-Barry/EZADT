import { extension, methods } from '../../engine/options.js'
import { fieldLabel, field } from './fields.js'
import { esc, I, B, guidance, table, go, v } from './html.js'
import { targetPicker } from './install.js'
import {
  rules, active, files, currentProject, method, draft, sourceFiles, view, values, removal
} from '../session.js'

const fileTypes=new Map(Object.entries({msi:'Windows Installer',mst:'MSI transform',msp:'MSI patch',xml:'XML document',exe:'Application',cmd:'Command script',bat:'Batch file',ps1:'PowerShell script'}))
function fileSize({size}){
  return size<1024?size+' B':size<1048576?Math.ceil(size/1024)+' KB':(size/1048576).toFixed(1)+' MB'
}
function source(){
  const transform=rules.transformIndex()
  const rows=active.map(i=>{
    const ext=extension(files[i]),name=esc(files[i])
    const role=i===currentProject.primary?'Target file':i===transform?'Transform':method()==='msi'&&draft().patch===i?'Patch':'Supporting file'
    return ['<input aria-label="Select '+name+'" type=checkbox value='+i+' style="min-height:0">',
      '<div class="row'+(currentProject.upgrade?.replaced.has(i)?' file-updated':'')+'">'+I(ext==='msi'?'Box':ext==='mst'?'Document Settings':'Code')+name+'</div>',
      esc(fileTypes.get(ext)||'File'),fileSize(sourceFiles[i]),role,
      '<button class="link replace-source" '+(i===currentProject.primary?'id="replaceTarget" ':'')+(view.metadataWorker?'disabled ':'')+
      'aria-label="Replace '+name+'" onclick="EZADT.chooseReplacement('+i+')">Replace</button>']
  })
  // Progress sits below the upload box, so a quick read never moves the box.
  const opening=view.projectReader,busy=opening?'Opening project…':view.metadataWorker?'Reading file details…':''
  return (view.sourceMessage?guidance(view.sourceMessage,view.sourceTone):'')+
    '<div'+(opening?' inert':'')+'><button class=drop onclick="EZADT.choose()">'+I('Folder Open')+'<b>'+(active.length?'Drop files or a folder here':'Drop an installer, folder or PSADT source ZIP')+'</b><span class=accent>Browse files</span></button><div class=bar>'+
    (active.length?'':B('Open project','EZADT.pickProjectFile(\'.zip\',EZADT.openProject)','outline','Folder Open'))+
    B('Add files','EZADT.choose()','','Add')+B('Add folder','EZADT.choose(true)','','Folder Add')+
    (active.length?B('Remove','EZADT.remove()','','Delete')+B('Clear list','EZADT.clearList()','right link'):'')+'</div></div>'+
    (active.length?table(['','Name','Type','Size','Role',''],rows,'sources')+
      '<div class="row target-link">'+go(currentProject.primary==null?'Choose target file':'Change target file',2,'link')+'</div>':
      '')+
    '<div class="row muted source-note">'+I('Shield Checkmark')+'Files stay on your device.</div>'+
    (busy?'<div class="row source-busy" role="status" id="readingMetadata">'+busy+(opening?B('Cancel','EZADT.clearSources()','outline'):'')+'</div>':'')
}
function packageField(){
  return '<div class="field"><label for="packageName">'+fieldLabel('Package name')+'</label><div class="filename"><input id="packageName" value="'+esc(rules.packageName())+'" oninput="EZADT.editPackageName(this)" onblur="this.value=EZADT.packageName()" aria-describedby="extension"><span id="extension">.intunewin</span></div></div>'+
    '<div class="field"><span></span><div>'+B('Restore default name','EZADT.restorePackageName()','link')+'</div></div>'
}
function appInformation(){
  const pick=active.length>1&&active.some(i=>extension(files[i])==='msi')
  return (pick?targetPicker():'')+'<div role="status" id="metadataStatus">'+view.metadataStatus+'</div>'+
    ['Name','Description','Publisher','Version'].map(key=>key==='Description'?
      '<label class="field">Description<input data-key="Description" value="'+v('Description')+'" placeholder="Optional. Defaults to the app name." oninput="EZADT.update(this)"></label>':
      '<div class="field app-field"><label for="app-'+key+'">'+fieldLabel(key)+
      '<span class="required-mark" aria-hidden="true">*</span></label><div><input id="app-'+key+'" required data-key="'+key+
      '" value="'+v(key)+'" aria-describedby="issue-'+key+'" oninput="EZADT.update(this)" onblur="EZADT.validateAppField(this)">'+
      '<div class="app-issue" id="issue-'+key+'" role="alert"></div></div></div>').join('')+
    field('Architecture',['x64','x86','ARM64','Architecture independent'])+'<div id="architectureNote">'+architectureNote()+'</div>'+field('Install behaviour',['System','User'])+packageField()
}
function architectureNote(){
  const arch=rules.meta().Architecture
  return arch&&values.Architecture!==arch?guidance('The MSI targets '+arch+'. Check the app architecture before packaging.','warning'):''
}
function silentNote(){
  return method()==='exe'&&!draft().args.exe?.trim()?guidance(files[currentProject.primary]+' has no installation arguments. Check that it installs silently or add arguments in Installation.','warning'):''
}
function warningMessages(warnings){
  return warnings.map(w=>guidance(w.message,'warning')).join('')
}
function upgradeNotices(step){
  return currentProject.upgrade&&step>=1&&step<=4?'<div id="upgradeNotices"></div>':''
}
function upgradeReview(){
  if(!currentProject.upgrade)return ''
  const before=currentProject.upgrade.before,after=rules.packageFields(),warnings=rules.upgradeWarnings()
  const keys=['Name','Publisher','Version','Architecture','Package name','MSI product code','MSI upgrade code','Detection method']
  if(method()==='copy')keys.push('File to remove')
  if(rules.patched())keys.push('Patched version')
  const rule=values['Detection method']
  if([methods[0],methods[1]].includes(rule))keys.push('Display name','Installed publisher')
  if(rule===methods[7])keys.push('Installed publisher')
  if(rule===methods[3])keys.push('File or folder path')
  if(rule===methods[2])keys.push('File path')
  if(![methods[3],methods[4],methods[5]].includes(rule)&&!rules.detectionOptions().anyVersion)keys.push('Detection version')
  const tint=k=>warnings.some(w=>w.key===k)?'file-check':after[k]===currentProject.upgrade.automatic[k]?'file-updated':''
  const rows=[]
  for(const [i,original] of currentProject.upgrade.replaced){
    const key=i===currentProject.primary?'Target file':i===rules.transformIndex()?'Transform':i===draft().patch?'MSI patch':
      i===removal().files[removal().choice]?'Uninstaller':'Supporting file'
    const current=files[i]+(original===files[i]?' (replaced)':'')
    rows.push([key,esc(original),'<span class="file-updated">'+esc(current)+'</span>'])
  }
  for(const k of keys)if(before[k]!==after[k])rows.push([k,esc(before[k]||'None'),
    '<span class="'+tint(k)+'">'+esc(after[k]||'None')+'</span>'])
  const notices=warningMessages(warnings)
  return notices+(rows.length?'<h2>Package changes</h2>'+table(['Field','Previous','Current'],rows,'package-changes'):'')
}

export {
  source, appInformation, architectureNote, silentNote, warningMessages, upgradeNotices,
  upgradeReview
}
