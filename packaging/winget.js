// Suggest silent arguments from winget-pkgs. Manifests hold install switches only.
// winget removes EXE apps with the uninstaller they register in Windows.
// shortcut: package names come from a community index, publish an EZADT index if it stops updating.
const wingetIndexUrl='https://raw.githubusercontent.com/svrooij/winget-pkgs-index/main/index.v2.csv'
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
    if(found.length)return found.sort((a,b)=>b.score-a.score||a.gap-b.gap).slice(0,5).map(x=>x.row)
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
    AppsAndFeaturesEntries:{...root.AppsAndFeaturesEntries,...x.AppsAndFeaturesEntries}})).filter(x=>['exe','inno','nullsoft','burn'].includes(x.InstallerType))
  const named=entries.filter(x=>served(x)===name)
  const rank=x=>(x.Architecture===arch.toLowerCase()?3:0)+(x.Scope===scope?2:x.Scope?0:1)
  const best=(named.length?named:entries).sort((a,b)=>rank(b)-rank(a))[0]
  const switches=best?.InstallerSwitches||{},silent=switches.Silent??wingetDefaults[best?.InstallerType]
  return {version:root.PackageVersion||'',args:silent?[silent,switches.Custom].filter(Boolean).join(' '):'',match:named.length?'file':'name',
    name:best?.AppsAndFeaturesEntries.DisplayName||'',publisher:best?.AppsAndFeaturesEntries.Publisher||'',
    // For these installer types winget's ProductCode is the key name under Uninstall.
    key:best?.AppsAndFeaturesEntries.ProductCode||best?.ProductCode||'',scope:best?.Scope||''}
}

let wingetIndex
const wingetStates=new WeakMap()
const winget=()=>sourceFiles[primary]&&wingetStates.get(sourceFiles[primary])
async function wingetRead(url,optional){
  const response=await fetch(url)
  if(response.ok)return response.text()
  if(optional&&response.status===404)return null
  throw Error()
}
// One lookup serves Installation and Uninstallation. On Installation it fills the field, so the usual case takes one press.
async function wingetLookup(pick){
  const file=sourceFiles[primary],path=files[primary],old=winget(),from=page
  const state={step:'busy',name:values.Name.trim()||path.split('\\').pop(),rows:pick==null?[]:old.rows,pick:pick||0,
    previous:old?.applied?old.previous:draft().args[method()]||''}
  wingetStates.set(file,state)
  wingetPaint()
  try{
    if(pick==null){
      wingetIndex??=wingetRead(wingetIndexUrl).then(wingetRows)
      wingetIndex.catch(()=>wingetIndex=null)
      state.rows=wingetCandidates(await wingetIndex,{name:values.Name,publisher:values.Publisher,file:path})
    }
    const row=state.rows[state.pick]
    if(row){
      let text
      for(const version of new Set([values.Version.trim()||row.version,row.version]))if(text=await wingetRead(wingetManifestUrl(row.id,version),true))break
      state.result={id:row.id,...(text?wingetChoice(wingetManifest(text),{file:path,arch:values.Architecture,system:systemInstall()}):{version:row.version,args:'',match:'name',name:'',publisher:''})}
    }
    state.step=row?'done':'none'
  }catch{
    state.step='error'
  }
  if(sourceFiles[primary]!==file||winget()!==state)return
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
  if(page===3)return state?.step==='done'?['Use Installed app','Use Installed app']:['Suggest','Suggest uninstall method']
  return state?.applied?['Undo','Undo suggested arguments']:['Suggest','Suggest arguments']
}
function wingetPanel(){
  const state=winget()
  if(!state)return 'Reads winget-pkgs on GitHub.'
  if(state.step==='busy')return 'Searching winget for '+esc(state.name)
  if(state.step==='error')return guidance('The winget lookup failed. Check your connection and try again.','error')
  if(state.step==='none')return esc('No winget package matches '+state.name+'. Check the vendor’s documentation for silent arguments.')
  if(page===3)return 'winget removes this app with the uninstaller it registers in Windows. Installed app does the same.'
  const result=state.result
  const id=state.rows.length>1?'<select id="wingetPick" aria-label="winget package" onchange="wingetLookup(+this.value)">'+
    state.rows.map((x,i)=>'<option value="'+i+'"'+(i===state.pick?' selected':'')+'>'+esc(x.id)+'</option>').join('')+'</select>':esc(result.id)
  return id+' '+esc(result.version)+(result.args?' on winget · '+(result.match==='file'?'file name matches':'matched by name. Check this is your app.'):
    ' on winget lists no silent arguments for this installer.')+wingetScopeNote()
}
function wingetPaint(){
  const box=$('#winget'),button=$('#wingetAct')
  if(!box||!button)return
  box.innerHTML=wingetPanel()
  ;[button.textContent,button.ariaLabel]=wingetButton()
}
// The arguments field with the button attached and its helper line underneath.
function wingetField(key){
  const [text,label]=wingetButton()
  return '<div class="field"><label for="wingetArgs">'+fieldLabel(key)+'</label><span class="winget-input"><input id="wingetArgs" data-key="'+key+'" oninput="update(this)" value="'+esc(values[key]??'')+'">'+
    '<button class="outline" id="wingetAct" aria-label="'+label+'" onclick="wingetAct()">'+text+'</button></span></div>'+
    '<div class="field winget-field"><span></span><div id="winget" class="winget" role="status">'+wingetPanel()+'</div></div>'
}
function useInstalledApp(){
  const result=winget().result,r=removal()
  delete r.previousExecutable
  r.choice=1
  if(result.name)r.name=result.name
  if(result.publisher)r.vendor=result.publisher
  if(result.key)r.key=result.key
  show(3)
  $('#removeMethod')?.focus?.()
}
// A per-user installer registers in the user's hive. A System package cannot find or remove it there.
let scopeChanged=false
function wingetScopeNote(){
  if(scopeChanged)return guidance('Package type changed to user install','success')
  return winget()?.result?.scope==='user'&&systemInstall()?guidance('WinGet lists this as a user install. You have it set to System in Package Information','warning',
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
  $(page===3?'#removeMethod':'#wingetAct')?.focus?.({preventScroll:true})
}
