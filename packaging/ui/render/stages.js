import { terminationNames } from '../../core.js'
import { actionKinds, stageNames } from '../../engine/options.js'
import { fieldLabel } from './fields.js'
import { I, B, esc, powerShellCode, guidance, scriptEditor, showCommand, titles } from './html.js'
import { powerShellSummary, optionsSummary, removalIsPowerShell } from './summary.js'
import { files, active, draft, rules, method } from '../session.js'

const actions={
  command:['Run a PowerShell command','Code','PowerShell command'],
  terminate:['Terminate process','Subtract Circle','Process termination'],
  copy:['Copy a file','Copy','File copy'],
  delete:['Delete a file','Delete','File deletion'],
  folder:['Create a folder','Folder Add','New folder'],
  shortcut:['Create a shortcut','Apps','Shortcut'],
  set:['Set a registry value','Settings','Registry value'],
  unset:['Remove a registry value','Subtract Circle','Registry value removal']
}

function actionMenu(s){
  return '<details class="stage-picker" ontoggle="if(this.open)EZADT.revealAction(this)"><summary>'+I('Add')+'Add action</summary><div>'+
    actionKinds.map(kind=>B(actions[kind][0],"EZADT.editAction("+s+",-1,'"+kind+"')",'',actions[kind][1])).join('')+'</div></details>'
}
function actionText(a){
  if(a.kind==='terminate')return 'Terminate '+terminationNames(a.processes).map(name=>esc(name)+'.exe').join(', ')
  if(a.kind==='command')return powerShellCode(a.command)
  if(a.kind==='copy'){
    const line='Copy '+esc(files[a.source])+' to '+esc(a.destination)
    return active.includes(a.source)?line:line+guidance('The source file is missing. Edit or remove this action.','error')
  }
  if(a.kind==='folder')return 'Create folder '+esc(a.path)
  if(a.kind==='delete')return 'Delete '+esc(a.path)
  if(a.kind==='shortcut')return 'Create '+esc(a.path)+' for '+esc(a.target)
  const reg=esc(a.key+'\\'+a.name)
  return a.kind==='set'?'Set '+reg+' to '+esc(a.data)+' ('+esc(a.type)+')':'Remove '+reg
}
function actionFields(s,a){
  const input=(key,label,choices)=>'<label>'+fieldLabel(label,'-action'+s,a.kind)+(choices?'<select name="'+key+'">'+choices.map(opt=>'<option '+(opt===a[key]?'selected':'')+'>'+opt+'</option>').join('')+'</select>':'<input name="'+key+'" value="'+esc(a[key]??'')+'">')+'</label>'
  if(a.kind==='terminate')return '<label>Process names<textarea name="processes" rows="3" spellcheck="false" placeholder="app.exe, helper.exe" aria-describedby="processHelp'+s+'">'+esc(a.processes??'')+'</textarea></label>'+
    '<p id="processHelp'+s+'">Separate names with commas or new lines. This action forces all matching processes to close. Users may lose unsaved work.</p>'
  if(a.kind==='command'){
    return '<label>'+fieldLabel('PowerShell command',s)+scriptEditor('name="command" rows="3"',a.command)+'</label>'
  }
  if(a.kind==='copy')return '<label>'+fieldLabel('Source file',s)+'<select name="source">'+
    (active.includes(a.source)?'':'<option value="" selected>Choose a file</option>')+
    active.map(i=>'<option value="'+i+'" '+(i===a.source?'selected':'')+'>'+esc(files[i])+'</option>').join('')+'</select></label>'+input('destination','Destination folder')
  if(a.kind==='folder')return input('path','New folder')
  if(a.kind==='delete')return input('path','File to delete')
  if(a.kind==='shortcut')return input('target','Shortcut target')+input('path','Shortcut path')
  return input('key','Registry key')+input('name','Value name')+(a.kind==='set'?input('type','Value type',['String','DWord'])+input('data','Value data'):'')
}

function stepTool(label,icon,handler,style='',disabled=false){
  return '<button type="button" class="'+style+'" aria-label="'+label+'" title="'+label+'" onclick="'+handler+'" '+(disabled?'disabled':'')+'>'+I(icon)+'</button>'
}
function stageItem(s,a,i,list){
  const id=s+','+i
  return '<li>'+actionText(a)+'<div class="action-controls">'+B('Edit','EZADT.editAction('+id+')','link')+
    (list.length>1?stepTool('Move up','Chevron Right','EZADT.moveAction('+id+',-1)','earlier',i===0)+
      stepTool('Move down','Chevron Right','EZADT.moveAction('+id+',1)','later',i===list.length-1):'')+
    stepTool('Remove action','Delete','EZADT.removeAction('+id+')')+'</div></li>'
}
function stageCard(s){
  const {items,editing}=draft().stages[s]
  const list=items.length?'<ol class="stage-actions">'+items.map((a,i)=>editing?actionReadOnly(a,i,editing):stageItem(s,a,i,items)).join('')+'</ol>':''
  return '<h2 id="stageTitle'+s+'">'+stageNames[s]+'</h2>'+list+
    (editing?stageForm(s,editing):actionMenu(s))
}
function actionReadOnly(a,i,editing){
  return '<li>'+(editing.index===i?'<b>Editing</b> ': '')+actionText(a)+'</li>'
}
function installStages(start=0){
  return '<div class="install-stages">'+[start,start+1].map(s=>'<section class="install-stage" id="stage'+s+'" aria-labelledby="stageTitle'+s+'">'+stageCard(s)+'</section>').join('')+'</div>'
}
function stageForm(s,a){
  const fields=(['set','unset','terminate'].includes(a.kind)?'<h3 class="action-title">'+actions[a.kind][2]+'</h3>':'')+actionFields(s,a)
  return '<form class="stage-form" oninput="EZADT.changeAction('+s+',event.target)" onsubmit="event.preventDefault();EZADT.saveAction('+s+')" onkeydown="if(event.key===\'Escape\'&&!event.defaultPrevented&&!event.target.matches(\'.field-mark\'))EZADT.cancelAction('+s+')">'+
    fields+'<div id="actionError'+s+'"></div><div class="row"><button class="primary" type="submit">'+(a.index>=0?'Save changes':'Add action')+'</button>'+
    '<button class="outline" type="button" onclick="EZADT.cancelAction('+s+')">Cancel</button></div></form>'
}
function installationSummary(start=0){
  if(!draft())return start?'':guidance(rules.installError(),'error')
  const [before,last]=draft().stages.slice(start,start+2)
  const cleanup=start&&rules.markerCleanup()
  const after=cleanup?{...last,items:[...last.items,cleanup]}:last
  const detail=start?'':[method()==='ps1'?'Windows PowerShell · '+powerShellSummary():'',optionsSummary()].filter(Boolean).join(' · ')
  const error=start?rules.removalError():rules.installError()||rules.codeError()
  const main=error?guidance(error,'error'):(detail?'<div class="muted">'+detail+'</div>':'')+(start?showCommand(rules.removeCommand(),removalIsPowerShell(),'code'):showCommand(rules.installCommand(),method()==='ps1','code'))
  const group=(stage,s)=>stage.items.map(a=>'<li><b>'+stageNames[s]+'</b>'+actionText(a)+'</li>').join('')
  const pending=before.editing||after.editing?guidance(rules.stageError(start),'warning'):''
  if(!before.items.length&&!after.items.length)return main+pending
  return '<ol class="install-order">'+group(before,start)+'<li><b>'+titles[start?3:2]+'</b>'+main+'</li>'+group(after,start+1)+'</ol>'+pending
}

export { actionText, actionFields, stageCard, installStages, installationSummary }
