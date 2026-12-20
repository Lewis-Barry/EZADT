// Convert the wizard's current selection to plain data for the packaging worker.
const sourceEntries=()=>active.map(i=>({path:files[i].replaceAll('\\','/'),file:sourceFiles[i]}))
function deploymentOptions(){
  const d=draft(), r=removal(), kind=method(), o=kind==='copy'?defaultOptions():d.options
  const tokens={AppName:values.Name,AppVersion:values.Version,Publisher:values.Publisher}
  const message=text=>text.replace(/\{(AppName|AppVersion|Publisher)\}/g,(_,k)=>tokens[k])
  const plans=['Install','Uninstall'].map(type=>{
    const p=plan(type)
    p.events={}
    for(const key of ['start','success','failure','restart']){
      const event=outcomeEvent(p,key)
      if(event)p.events[key]={title:message(event.title),message:message(event.message),icon:event.icon}
    }
    return p
  })
  const {progress,close,restart,brand}=ux
  return {
    name:values.Name.trim(),publisher:values.Publisher.trim(),version:values.Version.trim(),
    system:values['Install behaviour']==='System',arch:values.Architecture==='Architecture independent'?'':values.Architecture,
    target:files[primary],method:kind,args:d.args[kind],ps:kind==='ps1'?powerShellLaunch():null,
    transform:files[transformIndex()],patch:active.includes(d.patch)?files[d.patch]:null,
    command:kind==='cmd'?('"'+files[primary]+'" '+(d.args.cmd||'')).trim():installCommand(),
    destination:d.destination.trim(),wait:processTarget()&&o['Wait for child processes']==='Yes',
    success:codeList(o[codeKeys[0]]),softReboot:codeList(o[codeKeys[1]]),reboot:codeList(o[codeKeys[1]]).concat(codeList(o[codeKeys[2]])),
    stages:d.stages.map(s=>s.items.map(a=>({...a,file:files[a.source]}))),
    removal:{choice:r.choice,product:d.product,target:files[primary],file:files[r.files[r.choice]],
      args:r.choice===0?d.removeArgs:r.args[r.choice]||'',command:removeCommand(),
      name:(r.name??values.Name).trim(),vendor:(r.vendor??values.Publisher).trim(),path:r.path??copiedPath()},
    plans,brand,
    close:{...close,message:close.messageEdited?message(close.message):close.message},
    restart:{...restart,message:message(restart.message)},
    progress:{...progress,title:values.Name+(progress.version?' '+values.Version:''),
      message:message(progress.message),remove:message(progress.remove)}
  }
}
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
  link.download=packageName()+(kind==='package'?'.intunewin':'.zip')
  link.click()
}
function buildPanel(){
  if(downloads)return outputPreview()+'<details class="fold"><summary>'+I('Chevron Right')+'Package details</summary>'+
    '<p>PSAppDeployToolkit '+toolkitVersion+' · '+(downloads.size/1048576).toFixed(2)+' MiB</p><h3>SHA-256</h3><pre>'+downloads.sha256+'</pre></details>'+
    '<details class="fold"><summary>'+I('Chevron Right')+'View deployment script</summary><pre>'+esc(downloads.script)+'</pre></details>'
  return '<section id="buildPanel"><h2>'+esc(packageName())+'.intunewin</h2>'+
    '<div role="status" id="buildStatus"></div><progress id="buildProgress" max="100" hidden></progress>'+
    '<div class="bar">'+B('Create package','buildDeployment()','primary','Box')+
    '<button hidden class="link" onclick="clearBuild();show(7)">Cancel</button></div></section>'
}
function buildDeployment(){
  if(job)return
  show(7)
  if(downloadIssues().length)return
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
    const archive=$('#toolkit').textContent
    const url=URL.createObjectURL(new Blob([$('#deploymentWorker').textContent],{type:'text/javascript'}))
    try{current.worker=new Worker(url)}finally{URL.revokeObjectURL(url)}
    current.worker.onerror=()=>fail('The packaging worker stopped. Reload the page and try a smaller folder.')
    current.worker.onmessage=({data})=>{
      if(job!==current)return
      if(data.error)return fail(data.error)
      if(data.status){
        status.textContent=data.status+' · '+data.percent+'%'
        progress.value=data.percent
        return
      }
      current.worker.terminate()
      job=null
      downloads={
        source:URL.createObjectURL(new Blob([data.source],{type:'application/zip'})),
        package:URL.createObjectURL(new Blob([data.bytes],{type:'application/octet-stream'})),
        size:data.bytes.length,sha256:data.sha256,script:data.script
      }
      show(7)
      toast('Package ready.')
    }
    current.worker.postMessage({entries:sourceEntries(),deployment:deploymentOptions(),archive})
  }catch(e){
    fail(e.message)
  }
}
