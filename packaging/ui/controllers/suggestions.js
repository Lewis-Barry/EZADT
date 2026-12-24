import { toggleArgument } from '../../engine/installers/scan.js'
import { extension } from '../../engine/options.js'
import { updateTarget, update } from './fields.js'
import { show } from './navigation.js'
import { wingetMatches, wingetResult } from '../lookup.js'
import { $ } from '../dom.js'
import { wingetPanel, wingetButton, lookupNotice, scanStatus, scanPanel } from '../render/suggestions.js'
import {
  currentProject, projectFiles, method, values, rules, settings, view, sourceFiles, files, draft
} from '../session.js'
import {
  wingetFound, winget, wingetStates, wingetScopes, scanSource, scanned, scanTarget, scanStates, scanList,
  scanArgs, scanKey, scanChecked, scanLocked
} from '../suggestions.js'
import { startWorker } from '../workers.js'

function lookupInputs(){
  return {target:currentProject.primary,revision:projectFiles.revision,method:method(),name:values.Name,publisher:values.Publisher,
    version:values.Version.trim(),arch:values.Architecture,system:rules.systemInstall()}
}
function wingetApply(){
  if(!settings.applyWinGet(wingetFound()))return false
  if(view.page!==3)return false
  show(3)
  $('#removeMethod')?.focus?.()
  return true
}
// Change removal only where the person can see it, and never under a build.
const scanApply=()=>[2,3].includes(view.page)&&!view.job&&!view.downloads&&scanned()?.step!=='busy'&&wingetApply()
// A file scan also checks for a user install and an uninstall key. It reports nothing else, including a failed lookup.
async function wingetScopeCheck(){
  const file=sourceFiles[currentProject.primary],path=files[currentProject.primary],app=lookupInputs(),state=winget()
  if(state?.result||state?.step==='busy')return
  let result
  try{
    const [row]=await wingetMatches(path,app)
    if(row)result=await wingetResult(row,path,false,app)
  }catch{return}
  // Ask WinGet, another target or edited app details make this reply out of date.
  if(!result||winget()!==state||JSON.stringify(app)!==JSON.stringify(lookupInputs()))return
  wingetScopes.set(file,result)
  if(!scanApply())wingetPaint()
}
// One lookup serves Installation and Uninstallation. On Installation it fills the field, so the usual case takes one press.
async function wingetLookup(pick){
  const file=sourceFiles[currentProject.primary],path=files[currentProject.primary],old=winget(),from=view.page
  const app=lookupInputs(),edits=currentProject.argumentEdits
  const state={step:'busy',name:values.Name.trim()||path.split('\\').pop(),rows:pick==null?[]:old.rows,pick:pick||0,
    previous:old?.applied?old.previous:draft().args[method()]||''}
  wingetStates.set(file,state)
  wingetScopes.delete(file)
  wingetPaint()
  try{
    if(pick==null){
      state.rows=await wingetMatches(path,app)
    }
    const row=state.rows[state.pick]
    if(row)state.result=await wingetResult(row,path,pick!=null,app)
    state.step=row?'done':'none'
  }catch{
    state.step='error'
  }
  if(wingetStates.get(file)!==state)return
  if(sourceFiles[currentProject.primary]!==file||JSON.stringify(app)!==JSON.stringify(lookupInputs())){
    wingetStates.delete(file)
    if(sourceFiles[currentProject.primary]===file)wingetPaint()
    return
  }
  if(method()==='msi')return wingetPaint()
  if(from!==view.page||edits!==currentProject.argumentEdits||view.job||view.downloads){
    state.suggestion=state.result?.args
    if([2,3].includes(view.page))wingetPaint()
    return
  }
  if(wingetApply())return
  const args=state.result?.args
  if(from===2&&view.page===2&&(args||old?.applied))wingetFill(args||state.previous,!!args)
  else wingetPaint()
  if(pick!=null)$('#wingetPick')?.focus?.()
}
function wingetFill(value,applied){
  $('#wingetArgs').value=value
  updateTarget('Installation arguments',value)
  winget().applied=applied
  wingetPaint()
}
// The button beside the field: suggest, then undo. On Uninstallation it offers the method winget itself uses.
function wingetAct(){
  const state=winget()
  if(view.page===3)return state?.step==='done'?useInstalledApp():wingetLookup()
  if(!state?.applied)return wingetLookup()
  wingetFill(state.previous,false)
  wingetStates.delete(sourceFiles[currentProject.primary])
  wingetPaint()
}
function wingetPaint(){
  const box=$('#winget'),button=$('#wingetAct')
  if(!box)return
  box.innerHTML=wingetPanel()
  if(button){
    const [text,label]=wingetButton()
    button.textContent=text
    button.ariaLabel=label
    button.title=text==='Ask WinGet'?lookupNotice:''
  }
}
function useInstalledApp(){
  settings.setInstalledApp(winget().result,'user')
  show(3)
  $('#removeMethod')?.focus?.()
}
function wingetUseUser(){
  const top=$('main').scrollTop
  update({dataset:{key:'Install behaviour'},value:'User'})
  // The confirmation shows in this render only.
  view.scopeChanged=true
  show(view.page)
  view.scopeChanged=false
  $('main').scrollTop=top
  $(view.page===3?'#removeMethod':method()==='msi'?'#scanFile':'#wingetAct')?.focus?.({preventScroll:true})
}
function scanFile(){
  const file=scanSource(),state={step:'busy'},from=view.page
  if(!file||scanned()?.step==='busy')return
  const type=extension(files[scanTarget()]),target=currentProject.primary,revision=projectFiles.revision,edits=currentProject.argumentEdits
  scanStates.set(file,state)
  scanPaint()
  wingetScopeCheck()
  let worker
  function finish(result){
    worker?.terminate()
    state.step=result.found||result.features?'done':'error'
    state.result=result
    if(scanApply())return
    if(![2,3].includes(view.page)||scanSource()!==file||!$('#scanFile'))return
    // Only a known installer type fills the field, and only an empty one.
    if(target===currentProject.primary&&revision===projectFiles.revision&&edits===currentProject.argumentEdits&&view.page===from&&scanList()[0]?.standard&&!scanArgs().trim())scanToggle(0,true)
    scanPaint()
    wingetPaint()
  }
  try{
    worker=startWorker('#msiWorker')
    worker.onmessage=event=>finish(event.data)
    worker.onerror=()=>finish({})
    worker.postMessage({file,type,scan:true})
  }catch{
    finish({})
  }
}
function scanToggle(i,on){
  const item=scanList()[i]
  const value=toggleArgument(item,on,scanArgs())
  const key=scanKey()
  $('[data-key="'+key+'"]').value=value
  updateTarget(key,value)
}
function scanSync(){
  const items=scanList()
  for(const box of document.querySelectorAll('#scan [data-scan]')){
    const item=items[box.dataset.scan]
    box.checked=scanChecked(item)
    box.disabled=scanLocked(item)
  }
}
function scanFilter(text){
  let shown=0
  for(const set of document.querySelectorAll('#scan fieldset')){
    const labels=[...set.querySelectorAll('label')]
    for(const label of labels)label.hidden=!label.textContent.toLowerCase().includes(text.trim().toLowerCase())
    const count=labels.filter(x=>!x.hidden).length
    set.hidden=!count
    shown+=count
  }
  $('#scanEmpty').textContent=shown?'':'No results match. Clear the filter to see every result.'
}
function scanPaint(){
  if(!$('#scan'))return
  $('#scanStatus').innerHTML=scanStatus()
  $('#scan').innerHTML=scanPanel()
}

export { wingetLookup, wingetAct, wingetPaint, wingetUseUser, scanFile, scanToggle, scanSync, scanFilter }
