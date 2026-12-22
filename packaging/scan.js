// Scan Local File: list the arguments an installer reveals, without running or uploading it.
const scanStates=new WeakMap()
const scanTypes={inno:'Inno Setup',nullsoft:'NSIS',burn:'WiX Burn'}
// Uninstallation scans the file chosen as the uninstaller.
const scanTarget=()=>page===3&&removal().choice===2?removal().files[2]??null:primary
const scanSource=()=>sourceFiles[scanTarget()]
const scanned=()=>scanSource()&&scanStates.get(scanSource())
const scanKey=()=>page===3?'Uninstallation arguments':'Installation arguments'
function scanArgs(){
  if(page!==3)return draft().args[method()]||''
  const r=removal()
  return (r.choice===0?draft().removeArgs:r.args[r.choice])||''
}
const scanButton=()=>'<button class="outline" id="scanFile" onclick="scanFile()"'+(scanSource()?'':' disabled')+'>Scan Local File</button>'

function scanFile(){
  const file=scanSource(),state={step:'busy'},from=page
  if(!file||scanned()?.step==='busy')return
  const type=extension(files[scanTarget()])
  scanStates.set(file,state)
  scanPaint()
  wingetScopeCheck()
  let worker
  function finish(result){
    worker?.terminate()
    state.step=result.found||result.features?'done':'error'
    state.result=result
    if(wingetApply())return
    if(![2,3].includes(page)||scanSource()!==file||!$('#scanFile'))return
    // Only a known installer type fills the field, and only an empty one.
    if(page===from&&scanList()[0]?.standard&&!scanArgs().trim())scanToggle(0,true)
    scanPaint()
    wingetPaint()
  }
  try{
    const url=URL.createObjectURL(new Blob([$('#msiWorker').textContent],{type:'text/javascript'}))
    try{worker=new Worker(url)}finally{URL.revokeObjectURL(url)}
    worker.onmessage=event=>finish(event.data)
    worker.onerror=()=>finish({})
    worker.postMessage({file,type,scan:true})
  }catch{
    finish({})
  }
}
// An item adds its text to the field. A key ending in = or : matches any value the user gives it.
function scanList(){
  const state=scanned()
  if(state?.step!=='done')return []
  const {type,found=[],features=[],properties=[]}=state.result,remove=page===3
  const standard=scanSeparate()?'':(remove&&type==='burn'?'/uninstall ':'')+(wingetDefaults[type]||''),covered=new Set(standard.toLowerCase().split(' '))
  const choices=features.length>1&&!remove?features:[]
  const removes=x=>/uninstall|remove|delete/i.test(x)
  const listed=remove?[...found.filter(removes),...found.filter(x=>!removes(x))]:found
  return [
    ...(standard?[{standard:true,group:scanTypes[type]+' silent arguments',label:standard,add:standard,keys:standard.split(' ')}]:[]),
    ...listed.filter(x=>!covered.has(x.toLowerCase())).map(x=>({group:'Arguments found in the file',label:x,add:x,keys:[x],detail:/[=:]$/.test(x)?'Value required':''})),
    ...choices.map(x=>({group:'Features',label:x.name,feature:x,features:choices,detail:x.title===x.name?'':x.title})),
    ...properties.map(({name,value})=>({group:'Properties',label:name,keys:[name+'='],
      add:name+'='+(/[\s"]/.test(value)?'"'+value.replaceAll('"','""')+'"':value),detail:value?'Default '+value:'Value required'}))
  ]
}
// These installers write their uninstaller to the app folder. Their silent arguments would install the app again.
// NSIS also builds the uninstaller itself, so a separate NSIS file can take the standard arguments.
function scanSeparate(){
  const type=scanned()?.result?.type
  return page===3&&(type==='inno'||type==='nullsoft'&&scanTarget()===primary)
}
// Quoted values keep their spaces.
const scanToken=/\s*(?:[^\s"]|"[^"]*"?)+/g
const scanMatches=(token,key)=>/[=:]$/.test(key)?token.startsWith(key):token===key
// Without ADDLOCAL, Windows Installer installs the default features. With it, only the features it names.
function scanFeatures(features){
  const value=scanArgs().match(/(?:^|\s)ADDLOCAL=("[^"]*"|\S+)/)?.[1].replaceAll('"','')
  if(value==null)return features.filter(x=>x.on).map(x=>x.name)
  return value.toUpperCase()==='ALL'?features.map(x=>x.name):value.split(',').map(x=>x.trim()).filter(Boolean)
}
function scanChecked(item){
  if(item.feature)return scanFeatures(item.features).includes(item.feature.name)
  const tokens=(scanArgs().match(scanToken)||[]).map(x=>x.trim())
  return item.keys.every(key=>tokens.some(token=>scanMatches(token,key)))
}
// An empty ADDLOCAL would install the defaults, so the last feature stays selected.
const scanLocked=item=>!!item.feature&&scanChecked(item)&&scanFeatures(item.features).length===1
function scanToggle(i,on){
  const item=scanList()[i]
  let {add,keys}=item
  if(item.feature){
    const chosen=new Set(scanFeatures(item.features))
    chosen[on?'add':'delete'](item.feature.name)
    const order=item.features.map(x=>x.name),defaults=item.features.filter(x=>x.on).map(x=>x.name)
    const list=[...order.filter(x=>chosen.has(x)),...[...chosen].filter(x=>!order.includes(x))].join(',')
    keys=['ADDLOCAL=']
    add='ADDLOCAL='+list
    on=list!==defaults.join(',')
  }
  const rest=scanArgs().replace(scanToken,token=>keys.some(key=>scanMatches(token.trim(),key))?'':token).trim()
  const value=on?(rest+' '+add).trim():rest
  const key=scanKey()
  $('[data-key="'+key+'"]').value=values[key]=value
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
function scanStatus(){
  const state=scanned()
  if(!state)return ''
  const name=esc(files[scanTarget()].split('\\').pop()),msi=method()==='msi',items=scanList()
  if(state.step==='busy')return 'Scanning '+name
  if(state.step==='error')return guidance('The scan failed. Replace the file in Source files, then scan again.','error')
  if(scanSeparate())return scanTypes[state.result.type]+' installs a separate uninstaller. Set Uninstall method to Installed app to run it.'
  if(!items.length)return msi?(page===3?'No public':'No optional features or public')+' properties found in '+name+'.':
    'No arguments found in '+name+'. Select Ask WinGet or check the vendor’s documentation.'
  if(msi)return items.some(x=>!x.feature)?'Check the vendor’s documentation before you set a property.':'Windows Installer installs the selected features.'
  return items.some(x=>x.group==='Arguments found in the file')?'Some arguments in the file can belong to bundled components. Test them before you deploy.':
    'Test these arguments before you deploy.'
}
function scanPanel(){
  const items=scanList(),groups=[...new Set(items.map(x=>x.group))]
  return (items.length>12?'<input type="search" aria-label="Filter scan results" placeholder="Filter scan results" oninput="scanFilter(this.value)">':'')+
    groups.map(group=>'<fieldset><legend>'+group+'</legend><div class="checks">'+items.map((item,i)=>item.group!==group?'':
      '<label><input type="checkbox" data-scan="'+i+'" '+(scanChecked(item)?'checked ':'')+(scanLocked(item)?'disabled ':'')+'onchange="scanToggle('+i+',this.checked)">'+
      '<span>'+esc(item.label)+(item.detail?' <small class="muted">'+esc(item.detail)+'</small>':'')+'</span></label>').join('')+'</div></fieldset>').join('')+
    '<p id="scanEmpty" role="status"></p>'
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
// Both status lines follow the button order and stay above the results.
function scanResults(){
  const lookup='<div id="winget" class="winget" role="status">'+wingetPanel()+'</div>'
  return '<div class="field winget-field"><span></span><div><div id="scanStatus" class="winget" role="status">'+scanStatus()+'</div>'+lookup+'<div id="scan" class="scan">'+scanPanel()+'</div></div></div>'
}
function scanField(key){
  return '<div class="field"><label for="scanArgs">'+fieldLabel(key)+'</label><span class="winget-input"><input id="scanArgs" data-key="'+key+'" oninput="update(this)" value="'+esc(values[key]??'')+'">'+
    scanButton()+'</span></div>'+scanResults()
}
