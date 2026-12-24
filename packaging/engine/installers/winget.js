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

export { wingetRows, wingetCandidates, wingetManifestUrl, wingetManifest, wingetChoice, wingetDefaults }
