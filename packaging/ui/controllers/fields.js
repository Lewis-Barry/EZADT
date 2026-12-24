import { powerShellSummary } from '../render/summary.js'
import { appFields, methods, scopes, userRoot } from '../../engine/options.js'
import { refreshDetection, editDetection } from './detection.js'
import { readCopyHash } from './metadata.js'
import { markUpdates, show } from './navigation.js'
import { wingetPaint, scanSync } from './suggestions.js'
import { $ } from '../dom.js'
import { guidance } from '../render/html.js'
import { keyFromWinget, policyNote, installPreview, removalPreview } from '../render/install.js'
import { architectureNote } from '../render/sources.js'
import { settings, rules, view, currentProject, values, draft } from '../session.js'
import { winget } from '../suggestions.js'

function positionTip(icon){
  icon.classList.remove('dismissed')
  const tip=icon.nextElementSibling
  tip.classList.remove('above')
  tip.style.translate=''
  const bounds=tip.getBoundingClientRect()
  const shift=Math.max(8-bounds.left,Math.min(0,window.innerWidth-8-bounds.right))
  if(shift)tip.style.translate=shift+'px'
  const limit=icon.closest('dialog') ? window.innerHeight : $('footer').getBoundingClientRect().top
  if(bounds.bottom>limit && icon.getBoundingClientRect().top>bounds.height+48)tip.classList.add('above')
}
document.addEventListener('keydown',event=>{
  if(event.key!=='Escape')return
  const focused=document.activeElement?.closest('.field-tip')
  const icon=focused?.previousElementSibling||document.querySelector('.field-mark:is(:focus,:hover):not(.dismissed),.field-mark:has(+ .field-tip:hover)')
  if(icon){
    event.preventDefault()
    if(focused)icon.focus({preventScroll:true})
    icon.classList.add('dismissed')
  }
},true)
function editPackageName(input){
  settings.editPackageName(input.value)
}
function restorePackageName(){
  settings.editPackageName('')
  $('#packageName').value=rules.defaultPackageName()
  markUpdates()
}
function validateAppField(input){
  const key=input.dataset.key
  const message=input.value.trim()?'':appFields[key]
  $('#issue-'+key).textContent=message
  if(message)input.setAttribute('aria-invalid','true')
  else input.removeAttribute('aria-invalid')
  return !message
}
function continueFromApp(){
  const invalid=Array.from(document.querySelectorAll('.app-field input')).filter(input=>!validateAppField(input))
  if(invalid.length)return invalid[0].focus()
  show(2)
}

function update(el){
  const k=el.dataset.key
  if(view.page===1&&Object.hasOwn(appFields,k))validateAppField(el)
  const change=settings.editField(k,el.value,view.page===4)
  if(view.page===1&&k==='Architecture')$('#architectureNote').innerHTML=architectureNote()
  refreshTarget(k,change)
  if(!currentProject.customPackageName&&$('#packageName')&&['Name','Version','Architecture'].includes(k))restorePackageName()
  if(k==='Install behaviour'&&rules.detectionError())view.advancedOpen=true
  if(k==='File check')readCopyHash()
  if(k==='Version comparison'&&values['Detection method']===methods[0]){refreshDetection(k);return}
  if(k==='Detection method'||k==='Installation scope'){if(k==='Installation scope'&&el.value===scopes[0]&&currentProject.extraPaths.some(p=>userRoot.test(p)))view.advancedOpen=true;refreshDetection(k);return}
  if(view.page===4)editDetection()
}

function updateTarget(k,value){
  refreshTarget(k,settings.updateTarget(k,value))
}
function refreshTarget(k,change){
  if(change==='codes'){
    if(view.page===2)$('#codeIssue').innerHTML=rules.codeError()?guidance(rules.codeError(),'error'):''
    return
  }
  if(!change)return
  if(k==='Uninstall key'){
    if(view.page===3&&$('#nameMatch')){$('#nameMatch').hidden=!!rules.removeKey();$('#keySource').hidden=!keyFromWinget()}
  }
  if(k==='Installation arguments'){
    if(winget()?.applied){winget().applied=false;wingetPaint()}
  }
  if(k==='Installation arguments'||k==='Uninstallation arguments')scanSync()
  const d=draft()
  if(view.page===2){
    if(d.method==='ps1'&&(k==='PowerShell architecture'||k==='Execution policy')){
      $('#psChoice').textContent=powerShellSummary()
      $('#psPolicyNote').innerHTML=policyNote()
    }
    $('#installPreview').innerHTML=installPreview()
  }
  if(view.page===3&&$('#removePreview'))$('#removePreview').innerHTML=removalPreview()
}

export {
  positionTip, editPackageName, restorePackageName, validateAppField, continueFromApp, update,
  updateTarget
}
