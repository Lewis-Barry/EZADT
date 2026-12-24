import { fieldLabel } from './fields.js'
import { esc, guidance } from './html.js'
import { view, method, values, rules, files } from '../session.js'
import {
  winget, scanned, wingetFound, scanSource, scanTarget, scanList, scanSeparate, scanTypes,
  scanChecked, scanLocked
} from '../suggestions.js'

const lookupNotice='This lookup sends the package ID and version to GitHub.'
const scanNotice='Reads the file on your device and checks WinGet. The check sends the package ID and version to GitHub.'
function wingetButton(){
  const state=winget()
  if(view.page===3)return state?.step==='done'?['Use Installed app','Use Installed app']:['Ask WinGet','Ask WinGet for an uninstall method']
  return state?.applied?['Undo','Undo suggested arguments']:['Ask WinGet','Ask WinGet for arguments']
}
function wingetPanel(){
  const state=winget()
  if(state?.step==='busy')return 'Searching WinGet for '+esc(state.name)
  if(method()==='msi'){
    if(scanned()?.step!=='done')return ''
    const check='<button class="link" title="'+lookupNotice+'" onclick="EZADT.wingetLookup()">Check install scope with WinGet</button>'
    if(state?.step==='error')return guidance('The WinGet lookup failed. Check your connection and try again.','error')+check
    const result=wingetFound(),known=['machine','user'].includes(result?.scope)
    if(!state&&!known)return check
    if(!known)return 'WinGet found no install scope for '+esc(state.name)+'. Check the vendor’s documentation.'
    return wingetScopeNote()||'WinGet lists '+esc(result.id)+' as a '+(result.scope==='user'?'user':'system')+' install.'
  }
  if(!state)return wingetScopeNote()
  if(state.step==='error')return guidance('The WinGet lookup failed. Check your connection and try again.','error')
  if(state.step==='none')return esc('No WinGet package matches '+state.name+'. Check the vendor’s documentation for silent arguments.')
  if(view.page===3)return 'WinGet removes this app with the uninstaller it registers in Windows. Installed app does the same.'+wingetScopeNote()
  const result=state.result
  const id=state.rows.length>1?'<select id="wingetPick" aria-label="WinGet package" onchange="EZADT.wingetLookup(+this.value)">'+
    state.rows.map((x,i)=>'<option value="'+i+'"'+(i===state.pick?' selected':'')+'>'+esc(x.id)+'</option>').join('')+'</select>':esc(result.id)
  if(state.suggestion)return id+' · WinGet suggests '+esc(state.suggestion)+wingetScopeNote()
  return id+' '+esc(result.version)+(result.args?' on WinGet · '+(result.match==='file'?'file name matches':'matched by name. Check this is your app.'):
    ' on WinGet lists no silent arguments for this installer.')+wingetScopeNote()
}
// The arguments field with the button attached and its helper line underneath.
function wingetField(key){
  const [text,label]=wingetButton()
  return '<div class="field"><label for="wingetArgs">'+fieldLabel(key)+'</label><span class="winget-input"><input id="wingetArgs" data-key="'+key+'" oninput="EZADT.update(this)" value="'+esc(values[key]??'')+'">'+
    scanButton()+'<button class="outline" id="wingetAct" title="'+(text==='Ask WinGet'?lookupNotice:'')+'" aria-label="'+label+'" onclick="EZADT.wingetAct()">'+text+'</button></span></div>'+
    scanResults()
}
function wingetScopeNote(){
  if(view.scopeChanged)return guidance('Package type changed to user install','success')
  // The check that runs with a file scan reports after the scan.
  const result=winget()?.result||scanned()?.step!=='busy'&&wingetFound()
  return result?.scope==='user'&&rules.systemInstall()?guidance('WinGet lists '+result.id+' as a user install. You have it set to System in Package Information','warning',
    '<button class="outline right" aria-label="Change install behaviour to User" onclick="EZADT.wingetUseUser()">Change</button>'):''
}
const scanButton=()=>'<button class="outline" id="scanFile" title="'+scanNotice+'" onclick="EZADT.scanFile()"'+(scanSource()?'':' disabled')+'>Scan Local File</button>'

function scanStatus(){
  const state=scanned()
  if(!state)return ''
  const name=esc(files[scanTarget()].split('\\').pop()),msi=method()==='msi',items=scanList()
  if(state.step==='busy')return 'Scanning '+name
  if(state.step==='error')return guidance('The scan failed. Replace the file in Source files, then scan again.','error')
  if(scanSeparate())return scanTypes[state.result.type]+' installs a separate uninstaller. Set Uninstall method to Installed app to run it.'
  if(!items.length)return msi?(view.page===3?'No public':'No optional features or public')+' properties found in '+name+'.':
    'No arguments found in '+name+'. Select Ask WinGet or check the vendor’s documentation.'
  if(msi)return items.some(x=>!x.feature)?'Check the vendor’s documentation before you set a property.':'Windows Installer installs the selected features.'
  return items.some(x=>x.group==='Arguments found in the file')?'Some arguments in the file can belong to bundled components. Test them before you deploy.':
    'Test these arguments before you deploy.'
}
function scanPanel(){
  const items=scanList(),groups=[...new Set(items.map(x=>x.group))]
  return (items.length>12?'<input type="search" aria-label="Filter scan results" placeholder="Filter scan results" oninput="EZADT.scanFilter(this.value)">':'')+
    groups.map(group=>'<fieldset><legend>'+group+'</legend><div class="checks">'+items.map((item,i)=>item.group!==group?'':
      '<label><input type="checkbox" data-scan="'+i+'" '+(scanChecked(item)?'checked ':'')+(scanLocked(item)?'disabled ':'')+'onchange="EZADT.scanToggle('+i+',this.checked)">'+
      '<span>'+esc(item.label)+(item.detail?' <small class="muted">'+esc(item.detail)+'</small>':'')+'</span></label>').join('')+'</div></fieldset>').join('')+
    '<p id="scanEmpty" role="status"></p>'
}
// Both status lines follow the button order and stay above the results.
function scanResults(){
  const lookup='<div id="winget" class="winget" role="status">'+wingetPanel()+'</div>'
  return '<div class="field winget-field"><span></span><div><div id="scanStatus" class="winget" role="status">'+scanStatus()+'</div>'+lookup+'<div id="scan" class="scan">'+scanPanel()+'</div></div></div>'
}
function scanField(key){
  return '<div class="field"><label for="scanArgs">'+fieldLabel(key)+'</label><span class="winget-input"><input id="scanArgs" data-key="'+key+'" oninput="EZADT.update(this)" value="'+esc(values[key]??'')+'">'+
    scanButton()+'</span></div>'+scanResults()
}

export {
  wingetButton, wingetPanel, wingetField, wingetScopeNote, scanStatus, scanPanel, scanField,
  lookupNotice
}
