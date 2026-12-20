const el = id=>document.getElementById(id);
const pages=['sources','details','download'];
let page=0, entries=[], sample=false, resultURL='', worker=null, scanning=false, edited=false;
const steps=Array.from(document.querySelectorAll('.step'));
const bytesText=n=>n<1024?n+' B':n<1048576?(n/1024).toFixed(1)+' KiB':(n/1048576).toFixed(2)+' MiB';
const totalText=()=>entries.length+(entries.length===1?' file':' files')+' · '+bytesText(entries.reduce((n,e)=>n+e.file.size,0));
const error=message=>{el('issue').textContent=message; if(message)el('issue').scrollIntoView({block:'nearest'});};
for (const item of document.querySelectorAll('[data-icon]'))item.outerHTML=icons[item.dataset.icon];
const systemDark=matchMedia('(prefers-color-scheme: dark)');
let theme='system';
function applyTheme(){
  const dark=theme==='system'?systemDark.matches:theme==='dark';
  document.documentElement.dataset.theme=dark?'dark':'light';
  const name='Switch to '+(dark?'light':'dark')+' mode';
  el('theme').setAttribute('aria-label',name);
  el('theme').title=name;
  el('theme').innerHTML=icons[dark?'Weather Sunny':'Weather Moon'];
  el('system').hidden=theme==='system';
}
systemDark.addEventListener('change',applyTheme);
el('theme').onclick=()=>{theme=document.documentElement.dataset.theme==='dark'?'light':'dark';applyTheme();};
el('system').onclick=()=>{theme='system';applyTheme();};
applyTheme();

function invalidate(){
  if(resultURL)URL.revokeObjectURL(resultURL);
  resultURL='';
  el('save').removeAttribute('href');
  el('props').open=false;
  error('');
  controls();
}
function controls(){
  const locked=scanning||!!worker;
  steps.forEach((step,i)=>{
    step.disabled=locked||(i===1&&!entries.length)||(i===2&&!resultURL);
    if(i===page)step.setAttribute('aria-current','step');else step.removeAttribute('aria-current');
  });
  for(const id of ['add','folder','clear','sample','setup','filename'])el(id).disabled=locked||(id==='setup'&&sample);
  el('back').hidden=page===0||locked;
  el('cancel').hidden=!worker;
  el('work').hidden=!worker;
  el('next').hidden=!!worker;
  el('next').disabled=locked||!entries.length;
  el('next').textContent=['Continue','Create package','Start another package'][page];
  el('next').className=page===2?'outline':'primary';
}
function navigate(step){
  if(scanning||worker)return;
  error('');
  page=step;
  pages.forEach((id,i)=>{el(id).hidden=i!==page;});
  controls();
  const h=el(pages[page]).querySelector('h1');
  h.focus({preventScroll:true});
  window.scrollTo(0,0);
}
steps.forEach((step,i)=>step.onclick=()=>navigate(i));
el('back').onclick=()=>navigate(page-1);
el('next').onclick=()=>{
  if(page===0)return navigate(1);
  if(page===1)return startBuild();
  setSources([],false);
  navigate(0);
};
function showSetup(){
  const path=el('setup').value;
  if(!edited)el('filename').value=sample?'IntuneAppPackager-Test':path.split('/').pop().replace(/\.[^.]+$/,'');
  el('how').textContent=!path?'Choose the file Intune should use as the setup file.':
    sample?'The sample creates a text file on the test device. The download screen includes install and uninstall commands.':
    /(^|\/)Invoke-AppDeployToolkit\.exe$/i.test(path)?'The package keeps your existing PSADT scripts and folder structure.':
    'This test packages your files as supplied. It does not generate PSADT scripts or read MSI properties.';
}
el('setup').onchange=()=>{invalidate();showSetup();};
el('filename').oninput=()=>{edited=true;invalidate();};
el('filename').onblur=()=>{el('filename').value=el('filename').value.trim().replace(/(?:\.intunewin)+$/i,'');};
function setSources(items,isSample){
  if(items.length)checkFiles(items);
  const previous=el('setup').value;
  if(!items.length||isSample||sample)edited=false;
  invalidate();
  entries=items;
  sample=isSample;
  const list=document.createDocumentFragment();
  const options=document.createDocumentFragment();
  options.append(new Option('Choose a file',''));
  for(const {path,file} of entries){
    const row=document.createElement('tr');
    row.insertCell().textContent=path;
    row.insertCell().textContent=bytesText(file.size);
    const btn=document.createElement('button');
    btn.innerHTML=icons.Delete;
    btn.title='Remove '+path;
    btn.setAttribute('aria-label',btn.title);
    btn.onclick=()=>{if(!scanning)setSources(entries.filter(e=>e.path!==path),false);};
    row.insertCell().append(btn);
    list.append(row);
    options.append(new Option(path,path));
  }
  el('rows').replaceChildren(list);
  el('setup').replaceChildren(options);
  el('setup').value=sample?'Install.cmd':entries.some(e=>e.path===previous)?previous:chooseSetup(entries);
  el('total').textContent=entries.length?totalText():'';
  el('overview').textContent=totalText();
  el('clear').hidden=el('list').hidden=!entries.length;
  el('sample').hidden=!!entries.length;
  el('drop').hidden=sample;
  el('setup').disabled=sample;
  showSetup();
  controls();
}
function addFiles(items){
  if(!items.length)throw Error('The folder is empty. Choose a folder that contains files.');
  setSources(entries.concat(items),false);
}
el('clear').onclick=()=>setSources([],false);
el('sample').onclick=()=>setSources(sampleEntries(),true);
el('add').onclick=()=>el('pick').click();
el('folder').onclick=()=>el('dir').click();
for(const id of ['pick','dir']){
  el(id).onchange=event=>{
    const input=event.target;
    try{
      if(input.files.length)addFiles(Array.from(input.files,file=>({
        file,path:file.webkitRelativePath?file.webkitRelativePath.split('/').slice(1).join('/'):file.name
      })));
    }catch(e){error(e.message);}
    input.value='';
  };
}
async function droppedFiles(transfer){
  const roots=Array.from(transfer.items||[],i=>i.webkitGetAsEntry?.()).filter(Boolean);
  if(!roots.length)return Array.from(transfer.files,file=>({path:file.name,file}));
  const output=[];
  async function walk(entry,prefix,omitRoot){
    if(entry.isFile){
      const file=await new Promise((ok,fail)=>entry.file(ok,fail));
      output.push({file,path:prefix+file.name});
      if(output.length+entries.length>MAX_FILES)throw Error('Choose up to 4,000 files.');
      return;
    }
    const reader=entry.createReader();
    while(true){
      const batch=await new Promise((ok,fail)=>reader.readEntries(ok,fail));
      if(!batch.length)break;
      for(const child of batch)await walk(child,omitRoot?'':prefix+entry.name+'/',false);
    }
  }
  for(const root of roots)await walk(root,'',roots.length===1&&root.isDirectory);
  return output;
}
document.ondragover=event=>{event.preventDefault();if(page===0&&!scanning)el('drop').classList.add('drag');};
document.ondragleave=()=>el('drop').classList.remove('drag');
document.ondrop=async event=>{
  event.preventDefault();
  el('drop').classList.remove('drag');
  if(scanning||worker)return;
  if(page!==0||sample)return error(sample?'Clear the sample files before adding your own.':'Open Source files to add more files.');
  scanning=true;
  controls();
  el('total').textContent='Reading folder…';
  try{addFiles(await droppedFiles(event.dataTransfer));}
  catch(e){error(e.message||'Choose the folder again.');}
  finally{scanning=false;controls();el('total').textContent=entries.length?totalText():'';}
};
function stopBuild(){
  worker?.terminate();
  worker=null;
  controls();
}
el('cancel').onclick=()=>{stopBuild();el('next').focus();};
function progress(status,percent){
  el('status').textContent=status;
  el('percent').textContent=percent+'%';
  el('progress').value=percent;
}
function startBuild(){
  if(worker||scanning)return;
  const setup=el('setup').value;
  try{
    checkFiles(entries);
    checkSetup(entries,setup);
    const filename=outputName(el('filename').value);
    if(!window.isSecureContext||!crypto.subtle)throw Error('Use HTTPS or localhost to build a package.');
    invalidate();
    const src=URL.createObjectURL(new Blob([el('worker').textContent],{type:'text/javascript'}));
    try{worker=new Worker(src);}finally{URL.revokeObjectURL(src);}
    const running=worker;
    controls();
    progress('Preparing files',0);
    worker.onerror=()=>{
      if(running!==worker)return;
      stopBuild();
      error('The packaging worker stopped. Try a smaller folder or reload the page.');
    };
    worker.onmessage=({data})=>{
      if(running!==worker)return;
      if(data.status)return progress(data.status,data.percent);
      stopBuild();
      if(data.error)return error(data.error);
      const blob=new Blob([data.bytes],{type:'application/octet-stream'});
      resultURL=URL.createObjectURL(blob);
      el('ready').textContent=filename;
      el('size').textContent=bytesText(blob.size);
      el('save').download=filename;
      el('save').href=resultURL;
      el('picked').textContent=setup;
      el('count').textContent=totalText();
      el('hash').textContent=data.sha256;
      el('sampleGuide').hidden=!sample;
      navigate(2);
    };
    worker.postMessage({entries,setup});
  }catch(e){stopBuild();error(e.message);}
}
controls();
