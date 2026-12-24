import { terminationNames } from '../core.js'
import { extension } from '../engine/options.js'

function stageEditor(state,rules){
  const {files,active}=state
  const draft=()=>state.draft
  function editAction(s,index,kind='command'){
    const stage=draft().stages[s]
    const action=index>=0?stage.items[index]:{kind,command:'',source:active.find(i=>i!==state.primary&&extension(files[i])!=='mst')??state.primary,destination:'',path:'',target:'',key:'',name:'',type:'String',data:''}
    stage.editing={...action,index}
  }
  function changeAction(s,name,value){
    draft().stages[s].editing[name]=name==='source'?(value===''?null:Number(value)):value
  }
  function cancelAction(s){draft().stages[s].editing=null}
  function saveAction(s){
    const {items,editing}=draft().stages[s]
    const {index,...a}=editing
    for(const k in a)if(typeof a[k]==='string')a[k]=a[k].trim()
    const error=rules.actionIssue(a)
    if(error)return {error}
    if(a.kind==='terminate')a.processes=terminationNames(a.processes).map(name=>name+'.exe').join('\n')
    if(index<0)items.push(a)
    else items[index]=a
    cancelAction(s)
    return {index}
  }
  function moveAction(s,i,delta){
    const {items}=draft().stages[s],next=i+delta
    if(next<0||next>=items.length)return
    items.splice(next,0,items.splice(i,1)[0])
    return next
  }
  function removeAction(s,i){
    const {items}=draft().stages[s]
    items.splice(i,1)
    return Math.min(i+1,items.length)
  }

  return { editAction,changeAction,cancelAction,saveAction,moveAction,removeAction }
}

export { stageEditor }
