// A return to the same file can reuse results, but cannot revive pending edits.
let suggestionRevision=0
function invalidateSuggestions(){suggestionRevision++}
function pendingSuggestion(){
  const revision=suggestionRevision
  return {step:'busy',from:page,result:null,current:()=>revision===suggestionRevision}
}
const automaticRemovalArgs=new WeakSet()
function argumentsEdited(key){
  const scan=scanned()
  if(scan?.step==='busy'&&key===scan.key)scan.edited=true
  if(key==='Uninstallation arguments'){
    if(removal().choice===2){
      automaticRemovalArgs.delete(removal())
      removal().source='user'
    }
    return
  }
  const lookup=winget()
  if(lookup?.step==='busy')lookup.edited=true
  if(lookup?.applied){
    lookup.applied=false
    wingetPaint()
  }
}
function applyScan(state){
  if(!state.current())return false
  const removalRedrawn=applyRemovalSuggestion()
  if(removalRedrawn)return true
  if(page===state.from&&!state.edited&&$('#scanFile')&&!scanArgs().trim()&&scanList()[0]?.standard){
    scanToggle(0,true,{automatic:true})
    if(page===3&&removal().choice===2)automaticRemovalArgs.add(removal())
  }
  return false
}
function applyLookup(state,old,pick){
  if(winget()!==state)return
  if(!state.current())return wingetPaint()
  const removalRedrawn=applyRemovalSuggestion()
  if(removalRedrawn)return
  const args=state.result?.args
  if(state.from===2&&page===2&&!state.edited&&(args||old?.applied))wingetFill(args||state.previous,!!args)
  else wingetPaint()
  if(pick!=null)$('#wingetPick')?.focus?.()
}
// The installer rarely removes its own app. An uninstall key finds the uninstaller Windows runs, so it becomes the default
// until the user chooses a method. Names alone are unreliable: Signal registers as Signal 8.39.3.
function applyRemovalSuggestion(){
  const found=currentWingetResult(),r=removal()
  if(!found||!r||method()!=='exe'||r.source==='user'||scanned()?.step==='busy')return false
  const use=!!(found.sure&&found.key),before=r.source==='winget'
  if(before){
    if(use&&r.key===found.key)return false
  }else{
    if(!use||r.choice!==2||r.files[2]!==primary)return false
    if(r.args[2]?.trim()&&!automaticRemovalArgs.has(r))return false
  }
  if(automaticRemovalArgs.delete(r))delete r.args[2]
  for(const k of ['source','nsis','name','vendor','key'])delete r[k]
  r.choice=2
  if(use)setInstalledApp(found,'winget')
  if(page!==3)return false
  show(3)
  $('#removeMethod')?.focus?.()
  return true
}
function useWingetArguments(){
  const state=winget()
  state.previous=scanArgs()
  wingetFill(state.result.args,true)
  $('#wingetAct')?.focus?.()
}
function wingetFill(value,applied){
  $('#wingetArgs').value=values['Installation arguments']=value
  updateTarget('Installation arguments',value)
  winget().applied=applied
  wingetPaint()
}
// The button beside the field: suggest, then undo. On Uninstallation it offers the method winget itself uses.
function wingetAct(){
  const state=winget()
  if(page===3)return state?.step==='done'?useInstalledApp():wingetLookup()
  if(!state?.applied)return wingetLookup()
  wingetFill(state.previous,false)
  wingetStates.delete(sourceFiles[primary])
  wingetPaint()
}
