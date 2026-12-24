const sourceEntries=()=>entriesFor(sources)
let job=null, downloads=null
function clearBuild(){
  if(job){
    job.worker?.terminate()
    job=null
  }
  if(downloads){
    URL.revokeObjectURL(downloads.package)
    URL.revokeObjectURL(downloads.source)
    downloads=null
  }
}
function saveBuild(kind){
  if(!downloads)return
  const link=document.createElement('a')
  link.href=downloads[kind]
  link.download=downloads.plan.name+(kind==='package'?'.intunewin':'.zip')
  link.click()
  downloads.saved=true
}
function saveText(filename,text){
  const link=document.createElement('a')
  link.href=URL.createObjectURL(new Blob(['\ufeff',text],{type:'text/plain;charset=utf-8'}))
  link.download=filename
  link.click()
  setTimeout(()=>URL.revokeObjectURL(link.href),1000)
}
function downloadSettings(){
  if(downloads)saveText(downloads.plan.name+'-Intune.txt',downloads.plan.report(downloads.sha256))
}
function buildPanel(){
  if(downloads)return outputPreview()
  return '<section id="buildPanel"><h2>'+esc(packageName())+'.intunewin</h2>'+
    '<div role="status" id="buildStatus"></div><progress id="buildProgress" aria-label="Packaging progress" max="100" hidden></progress>'+
    '<div class="bar">'+B('Create package','buildDeployment()','primary','Box')+
    '<button hidden class="link" onclick="clearBuild();show(7)">Cancel</button></div></section>'
}
function packageDetails(){
  if(!downloads)return ''
  return '<details class="fold"><summary>'+I('Chevron Right')+'Package details</summary>'+
    '<p>PSAppDeployToolkit '+toolkitVersion+' · '+(downloads.size/1048576).toFixed(2)+' MiB</p><h3>SHA-256</h3><pre>'+downloads.sha256+'</pre></details>'+
    '<details class="fold"><summary>'+I('Chevron Right')+'View deployment script</summary><pre class="powershell" id="deploymentScript" tabindex="0">'+highlightScript(downloads.script)+'</pre></details>'
}
function startWorker(selector){
  const url=URL.createObjectURL(new Blob([$(selector).textContent],{type:'text/javascript'}))
  try{return new Worker(url)}finally{URL.revokeObjectURL(url)}
}
function packagingWorker(){return startWorker('#deploymentWorker')}
function buildDeployment(){
  if(job)return
  show(7)
  if(downloadIssues().length||downloads)return
  const current=job={}
  const status=$('#buildStatus'), progress=$('#buildProgress')
  const [create,cancel]=document.querySelectorAll('#buildPanel button')
  create.hidden=true
  cancel.hidden=progress.hidden=false
  status.textContent='Loading PSAppDeployToolkit '+toolkitVersion
  function fail(message){
    if(job!==current)return
    clearBuild()
    status.textContent=message
    status.className='error'
    create.hidden=false
    cancel.hidden=progress.hidden=true
  }
  try{
    if(!crypto.subtle)throw Error('Open the site over HTTPS or localhost to create a package.')
    const snapshot=prepareBuild(currentProject,sources.revision,projectFormat)
    current.worker=packagingWorker()
    current.worker.onerror=()=>fail('The packaging worker stopped. Reload the page and try a smaller folder.')
    current.worker.onmessage=({data})=>{
      if(job!==current)return
      if(data.error)return fail(data.error)
      if(data.status){
        status.textContent=data.status+' · '+data.percent+'%'
        progress.value=data.percent
        return
      }
      if(!draft()||downloadIssues().length||snapshot.signature!==buildSignature()){
        clearBuild()
        show(7)
        return
      }
      current.worker.terminate()
      job=null
      downloads={
        plan:snapshot,sourceSize:data.source.size,
        source:URL.createObjectURL(data.source),
        package:URL.createObjectURL(new Blob([data.bytes],{type:'application/octet-stream'})),
        size:data.bytes.length,sha256:data.sha256,script:data.script
      }
      show(7)
      $('.file-action .primary').focus({preventScroll:true})
    }
    const input=snapshot.request
    const send=()=>{if(job===current)current.worker.postMessage({...input,archive:$('#toolkit')?.textContent||''})}
    if(document.readyState!=='loading')return send()
    // The toolkit is the last part of the page. A slow connection may still be loading it.
    document.addEventListener('DOMContentLoaded',send,{once:true})
    // Edge fires no event when the connection drops, so stop once no more data arrives.
    let size
    const watch=setInterval(()=>{
      const loading=job===current&&document.readyState==='loading',before=size
      size=$('#toolkit')?.textContent.length
      if(loading&&size!==before)return
      clearInterval(watch)
      if(loading)fail('The toolkit stopped loading. Check your connection and try again, or reload the page.')
    },5000)
  }catch(e){
    fail(e.message)
  }
}

// User edits take priority over both the filename and late MSI results.
const editedAppFields=new Set()
let metadataWorker=null,metadataStatus=''
function applyAppDefaults(properties){
  for(const key of Object.keys(appFields)){
    if(!editedAppFields.has(key))values[key]=properties[key]||''
  }
  if(!draft()?.manualDetection)values['Display name']=meta().Name||values.Name
  if(properties.Architecture&&!draft()?.archEdited)values.Architecture=properties.Architecture
  syncCloseDefaults()
}
function readTargetInfo(i){
  metadataWorker?.terminate()
  metadataWorker=null
  metadataStatus=''
  const filename=i==null?'':files[i].split('\\').pop().replace(/\.[^.]+$/,'')
  applyAppDefaults({Name:filename})
  if(i==null||!['msi','exe','ps1'].includes(extension(files[i])))return
  const type=extension(files[i])
  const fallback='Some MSI details are unavailable. Fill in the missing fields.'
  readMetadata(sourceFiles[i],type,properties=>{
    metadataStatus=type==='msi'&&!Object.keys(appFields).every(k=>properties[k])?fallback:''
    draft().metadata=properties
    applyAppDefaults({Name:filename,...properties})
    if(!draft().manualDetection){
      values['Detection method']=identityDefault()
      values['Product code']=properties.ProductCode||''
    }
    syncRemoval()
    if(page===1){
      $('#metadataStatus').textContent=metadataStatus
      for(const key of Object.keys(appFields)){
        const input=$('#app-'+key)
        if(!editedAppFields.has(key))input.value=values[key]
        if(input.hasAttribute('aria-invalid'))validateAppField(input)
      }
      $('[data-key="Architecture"]').value=values.Architecture
      $('#architectureNote').innerHTML=architectureNote()
      if(!customPackageName)restorePackageName()
    }else if(page===0){
      for(const button of document.querySelectorAll('.replace-source'))button.disabled=false
      $('#readingMetadata')?.remove()
    }else if([2,3,4,6,7].includes(page))show(page)
  })
}
function readMetadata(file,type,done){
  let worker
  function finish(properties){
    if(worker!==metadataWorker)return
    worker.terminate()
    metadataWorker=null
    for(const key of ['ProductCode','UpgradeCode'])if(!validProductCode(properties[key]||''))delete properties[key]
    done(properties)
  }
  if(typeof Worker==='undefined')return done({})
  try{
    metadataWorker=worker=startWorker('#msiWorker')
    metadataStatus='Reading file details…'
    worker.onmessage=event=>finish(event.data)
    worker.onerror=()=>finish({})
    worker.postMessage({file,type})
  }catch{
    worker?.terminate()
    metadataWorker=null
    done({})
  }
}
function appInformation(){
  const pick=active.length>1&&active.some(i=>extension(files[i])==='msi')
  return (pick?targetPicker():'')+'<div role="status" id="metadataStatus">'+metadataStatus+'</div>'+
    ['Name','Description','Publisher','Version'].map(key=>key==='Description'?
      '<label class="field">Description<input data-key="Description" value="'+v('Description')+'" placeholder="Optional. Defaults to the app name." oninput="update(this)"></label>':
      '<div class="field app-field"><label for="app-'+key+'">'+fieldLabel(key)+
      '<span class="required-mark" aria-hidden="true">*</span></label><div><input id="app-'+key+'" required data-key="'+key+
      '" value="'+v(key)+'" aria-describedby="issue-'+key+'" oninput="update(this)" onblur="validateAppField(this)">'+
      '<div class="app-issue" id="issue-'+key+'" role="alert"></div></div></div>').join('')+
    field('Architecture',['x64','x86','ARM64','Architecture independent'])+'<div id="architectureNote">'+architectureNote()+'</div>'+field('Install behaviour',['System','User'])+packageField()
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

// PSADT shares Assets.Logo between Fluent dialogs and the notification tray.
// The dark variant only applies to dialogs, never to the tray.
const logoChoices=['PSADT default','Upload company logo']
