// Suggest silent arguments from winget-pkgs. Manifests hold install switches only.
// winget removes EXE apps with the uninstaller they register in Windows.
// shortcut: package names come from a community index, publish an EZADT index if it stops updating.
const wingetIndexUrl='https://raw.githubusercontent.com/svrooij/winget-pkgs-index/main/index.v2.csv'
const lookupNotice='This lookup sends the package ID and version to GitHub.'
// winget's GetDefaultKnownSwitches. Plain EXE installers have no default.
const wingetDefaults={inno:'/SP- /VERYSILENT /SUPPRESSMSGBOXES /NORESTART',nullsoft:'/S',burn:'/quiet /norestart'}
const wingetKey=s=>s.toLowerCase().replace(/[^\p{L}\p{N}+#]+/gu,'')

function wingetRows(csv){
  return csv.split(/\r?\n/).slice(1).map(line=>[...line.matchAll(/"((?:[^"]|"")*)"/g)].map(m=>m[1].replaceAll('""','"')))
    .filter(cells=>cells.length>2).map(([id,version,name])=>({id,version,name}))
}
// Best five packages for the app name. The file name's leading word is the fallback and must match exactly:
// words such as Setup begin many unrelated package names.
function wingetCandidates(rows,{name,publisher,file}){
  const vendor=wingetKey(publisher)
  for(const [i,term] of [name,file.split('\\').pop().match(/^[a-z+]*/i)[0]].entries()){
    const key=wingetKey(term),found=[]
    if(key.length<3||/^(setup|install|installer|update)$/.test(key))continue
    for(const row of rows){
      const parts=row.id.split('.'),title=wingetKey(row.name),owner=wingetKey(parts[0])
      let score=(title===key?4:0)+(wingetKey(parts.at(-1))===key?2:0)
      if(!score&&!i&&(title.startsWith(key)||title.length*2>=key.length&&key.startsWith(title)))score=1
      if(!score)continue
      if(vendor.length>2&&owner.length>2&&(vendor.includes(owner)||owner.includes(vendor)))score++
      found.push({row,score,gap:Math.abs(title.length-key.length)})
    }
    if(!found.length)continue
    found.sort((a,b)=>b.score-a.score||a.gap-b.gap)
    // Sure when the app name matches in full and no other package scores as high. A file name is only a hint.
    return found.slice(0,5).map(({row,score},n)=>({...row,sure:!i&&!n&&score>3&&score>(found[1]?.score??0)}))
  }
  return []
}
function wingetManifestUrl(id,version){
  return 'https://raw.githubusercontent.com/microsoft/winget-pkgs/master/manifests/'+id[0].toLowerCase()+'/'+
    [...id.split('.'),version,id].map(encodeURIComponent).join('/')+'.installer.yaml'
}
function wingetText(value){
  if(/^'(?:[^']|'')*'$/.test(value))return value.slice(1,-1).replaceAll("''","'")
  return /^"(?:[^"\\]|\\.)*"$/.test(value)?value.slice(1,-1).replace(/\\(.)/g,'$1'):value
}
// shortcut: reads single-line keys only, use a YAML parser if manifests start folding switches over lines.
function wingetManifest(text){
  const root={},installers=[]
  let current=root,base=0,group='',list=-1,listed=false
  for(const line of text.split(/\r?\n/)){
    const m=line.match(/^( *)(- )?([A-Za-z]+):(?: +(.*))?$/)
    if(!m)continue
    const indent=m[1].length,key=m[3],value=wingetText((m[4]||'').trim())
    if(!indent&&!m[2]){current=root;base=0;list=-1;listed=key==='Installers'}
    else if(listed&&m[2]&&(list<0||indent===list)){list=indent;base=indent+2;installers.push(current={})}
    const at=indent+(m[2]?2:0)
    if(at===base){
      group=value?'':key
      if(value)current[key]=value
      else if(key==='InstallerSwitches'||key==='AppsAndFeaturesEntries')current[key]={}
    }else if(at>base&&value&&current[group])current[group][key]??=value
  }
  return {root,installers}
}
// Installer fields override the manifest's root fields. The file name picks the entry, then architecture and scope.
function wingetChoice({root,installers},{file,arch,system}){
  const name=file.split('\\').pop().toLowerCase(),scope=system?'machine':'user'
  const served=x=>{try{return decodeURIComponent((x.InstallerUrl||'').split(/[?#]/)[0].split('/').pop()).toLowerCase()}catch{return ''}}
  const entries=installers.map(x=>({...root,...x,InstallerSwitches:{...root.InstallerSwitches,...x.InstallerSwitches},
    AppsAndFeaturesEntries:{...root.AppsAndFeaturesEntries,...x.AppsAndFeaturesEntries}})).filter(x=>(/\.msi$/.test(name)?['msi','wix']:['exe','inno','nullsoft','burn']).includes(x.InstallerType))
  const named=entries.filter(x=>served(x)===name)
  const rank=x=>(x.Architecture===arch.toLowerCase()?3:0)+(x.Scope===scope?2:x.Scope?0:1)
  const best=(named.length?named:entries).sort((a,b)=>rank(b)-rank(a))[0]
  const switches=best?.InstallerSwitches||{},silent=switches.Silent??wingetDefaults[best?.InstallerType]
  return {version:root.PackageVersion||'',args:silent?[silent,switches.Custom].filter(Boolean).join(' '):'',match:named.length?'file':'name',
    name:best?.AppsAndFeaturesEntries.DisplayName||'',publisher:best?.AppsAndFeaturesEntries.Publisher||'',
    // For these installer types winget's ProductCode is the key name under Uninstall.
    key:best?.AppsAndFeaturesEntries.ProductCode||best?.ProductCode||'',scope:best?.Scope||'',type:best?.InstallerType||''}
}

let wingetIndex
const wingetStates=new WeakMap()
const winget=()=>sourceFiles[primary]&&wingetStates.get(sourceFiles[primary])
async function wingetRead(url,optional){
  const response=await fetch(url,{credentials:'omit',referrerPolicy:'no-referrer'})
  if(response.ok)return response.text()
  if(optional&&response.status===404)return null
  throw Error()
}
function wingetMatches(file,app){
  wingetIndex??=wingetRead(wingetIndexUrl).then(wingetRows)
  wingetIndex.catch(()=>wingetIndex=null)
  return wingetIndex.then(rows=>wingetCandidates(rows,{name:app.name,publisher:app.publisher,file}))
}
async function wingetResult(row,file,picked,app){
  let text
  for(const version of new Set([app.version||row.version,row.version]))if(text=await wingetRead(wingetManifestUrl(row.id,version),true))break
  const result={id:row.id,...(text?wingetChoice(wingetManifest(text),{file,arch:app.arch,system:app.system}):{version:row.version,args:'',match:'name',name:'',publisher:''})}
  return {...result,sure:picked||row.sure||result.match==='file'}
}
const wingetFound=()=>winget()?.result
// Count interventions even when a user types and then clears a field.
let argumentEdits=0
function lookupInputs(){
  return {target:primary,revision:sources.revision,method:method(),name:values.Name,publisher:values.Publisher,
    version:values.Version.trim(),arch:values.Architecture,system:systemInstall()}
}
// The installer rarely removes its own app. An uninstall key finds the uninstaller Windows runs, so it becomes the default
// until the user chooses a method. Names alone are unreliable: Signal registers as Signal 8.39.3.
function wingetApply(){
  const found=wingetFound(),r=removal()
  if(!found||!r||method()!=='exe'||r.source==='user')return false
  const use=!!(found.sure&&found.key),before=r.source==='winget'
  if(before?use&&r.key===found.key:!use||r.choice!==2||r.files[2]!==primary||r.args[2]?.trim())return false
  for(const k of ['source','nsis','name','vendor','key'])delete r[k]
  r.choice=2
  if(use)setInstalledApp(found,'winget')
  if(page!==3)return false
  show(3)
  $('#removeMethod')?.focus?.()
  return true
}
// One lookup serves Installation and Uninstallation. On Installation it fills the field, so the usual case takes one press.
async function wingetLookup(pick){
  const file=sourceFiles[primary],path=files[primary],old=winget(),from=page
  const app=lookupInputs(),edits=argumentEdits
  const state={step:'busy',name:values.Name.trim()||path.split('\\').pop(),rows:pick==null?[]:old.rows,pick:pick||0,
    previous:old?.applied?old.previous:draft().args[method()]||''}
  wingetStates.set(file,state)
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
  if(sourceFiles[primary]!==file||JSON.stringify(app)!==JSON.stringify(lookupInputs())){
    wingetStates.delete(file)
    if(sourceFiles[primary]===file)wingetPaint()
    return
  }
  if(method()==='msi')return wingetPaint()
  if(from!==page||edits!==argumentEdits||job||downloads){
    state.suggestion=state.result?.args
    if([2,3].includes(page))wingetPaint()
    return
  }
  if(wingetApply())return
  const args=state.result?.args
  if(from===2&&page===2&&(args||old?.applied))wingetFill(args||state.previous,!!args)
  else wingetPaint()
  if(pick!=null)$('#wingetPick')?.focus?.()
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
function wingetButton(){
  const state=winget()
  if(page===3)return state?.step==='done'?['Use Installed app','Use Installed app']:['Ask WinGet','Ask WinGet for an uninstall method']
  return state?.applied?['Undo','Undo suggested arguments']:['Ask WinGet','Ask WinGet for arguments']
}
function wingetPanel(){
  const state=winget()
  if(state?.step==='busy')return 'Searching WinGet for '+esc(state.name)
  if(method()==='msi'){
    if(scanned()?.step!=='done')return ''
    const check='<button class="link" title="'+lookupNotice+'" onclick="wingetLookup()">Check install scope with WinGet</button>'
    if(!state)return check
    if(state.step==='error')return guidance('The WinGet lookup failed. Check your connection and try again.','error')+check
    const result=state.result
    if(!['machine','user'].includes(result?.scope))return 'WinGet found no install scope for '+esc(state.name)+'. Check the vendor’s documentation.'
    return wingetScopeNote()||'WinGet lists '+esc(result.id)+' as a '+(result.scope==='user'?'user':'system')+' install.'
  }
  if(!state)return wingetScopeNote()
  if(state.step==='error')return guidance('The WinGet lookup failed. Check your connection and try again.','error')
  if(state.step==='none')return esc('No WinGet package matches '+state.name+'. Check the vendor’s documentation for silent arguments.')
  if(page===3)return 'WinGet removes this app with the uninstaller it registers in Windows. Installed app does the same.'+wingetScopeNote()
  const result=state.result
  const id=state.rows.length>1?'<select id="wingetPick" aria-label="WinGet package" onchange="wingetLookup(+this.value)">'+
    state.rows.map((x,i)=>'<option value="'+i+'"'+(i===state.pick?' selected':'')+'>'+esc(x.id)+'</option>').join('')+'</select>':esc(result.id)
  if(state.suggestion)return id+' · WinGet suggests '+esc(state.suggestion)+wingetScopeNote()
  return id+' '+esc(result.version)+(result.args?' on WinGet · '+(result.match==='file'?'file name matches':'matched by name. Check this is your app.'):
    ' on WinGet lists no silent arguments for this installer.')+wingetScopeNote()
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
// The arguments field with the button attached and its helper line underneath.
function wingetField(key){
  const [text,label]=wingetButton()
  return '<div class="field"><label for="wingetArgs">'+fieldLabel(key)+'</label><span class="winget-input"><input id="wingetArgs" data-key="'+key+'" oninput="update(this)" value="'+esc(values[key]??'')+'">'+
    scanButton()+'<button class="outline" id="wingetAct" title="'+(text==='Ask WinGet'?lookupNotice:'')+'" aria-label="'+label+'" onclick="wingetAct()">'+text+'</button></span></div>'+
    scanResults()
}
function setInstalledApp(result,source){
  const r=removal()
  delete r.previousExecutable
  r.source=source
  r.choice=1
  if(result.name)r.name=result.name
  if(result.publisher)r.vendor=result.publisher
  if(result.key)r.key=result.key
  delete r.nsis
  if(result.type==='nullsoft')r.nsis='yes'
}
function useInstalledApp(){
  setInstalledApp(winget().result,'user')
  show(3)
  $('#removeMethod')?.focus?.()
}
// A per-user installer registers in the user's hive. A System package cannot find or remove it there.
let scopeChanged=false
function wingetScopeNote(){
  if(scopeChanged)return guidance('Package type changed to user install','success')
  const result=wingetFound()
  return result?.scope==='user'&&systemInstall()?guidance('WinGet lists '+result.id+' as a user install. You have it set to System in Package Information','warning',
    '<button class="outline right" aria-label="Change install behaviour to User" onclick="wingetUseUser()">Change</button>'):''
}
function wingetUseUser(){
  const top=$('main').scrollTop
  update({dataset:{key:'Install behaviour'},value:'User'})
  // The confirmation shows in this render only.
  scopeChanged=true
  show(page)
  scopeChanged=false
  $('main').scrollTop=top
  $(page===3?'#removeMethod':method()==='msi'?'#scanFile':'#wingetAct')?.focus?.({preventScroll:true})
}
