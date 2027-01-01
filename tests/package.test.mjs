import {test} from 'node:test';
import {runInNewContext} from 'node:vm';
import assert from 'node:assert/strict';
import {existsSync,readFileSync,mkdirSync,writeFileSync} from 'node:fs';
import {createHash,createHmac,createDecipheriv,randomBytes} from 'node:crypto';
import {spawnSync} from 'node:child_process';
import {createRequire} from 'node:module';
const read = path=>readFileSync(new URL('../packaging/'+path,import.meta.url),'utf8');
const zip=createRequire(import.meta.url)('../packaging/fflate-0.8.3.js');
const {createPackage,chooseSetup,checkFiles,outputName}=new Function('fflate','self',
  read('core.js')+'\n'+read('worker.js')+'\nreturn {createPackage,chooseSetup,checkFiles,outputName}')(zip,{});

// Verify only freshly produced fixtures, using unrelated ZIP, XML and crypto APIs.
const sha=bytes=>createHash('sha256').update(bytes).digest('hex');
function python(program,bytes) {
  // On Windows, python3 is a Microsoft Store stub.
  const run=spawnSync(process.platform==='win32'?'python':'python3',['-c','import zipfile,io,sys,json,hashlib,xml.etree.ElementTree as ET\nz=zipfile.ZipFile(io.BytesIO(sys.stdin.buffer.read()))\n'+program],
    {input:bytes,maxBuffer:Math.max(1000000,bytes.length*2)});
  assert.equal(run.status,0,run.stderr.toString());
  return run.stdout;
}
async function verify(entries,setup,engine=createPackage,save=false,source=null,expectedName=setup.split('/').pop()){
  const stages=[];
  const {bytes,sha256}=await engine(entries,setup,(_,pct)=>stages.push(pct));
  assert.deepEqual(stages,stages.slice().sort((a,b)=>a-b));
  assert.equal(sha(bytes),sha256);
  const outer=python([
    'content="IntuneWinPackage/Contents/IntunePackage.intunewin"',
    'meta="IntuneWinPackage/Metadata/Detection.xml"',
    'assert sorted(z.namelist())==[content,meta] and len(z.infolist())==2',
    'assert all(i.compress_type==0 for i in z.infolist())',
    'root=ET.fromstring(z.read(meta))',
    'assert root.tag=="ApplicationInfo" and root.attrib["ToolVersion"]=="1.8.7.0"',
    'sys.stdout.buffer.write(json.dumps({n.tag:n.text for n in root.iter() if len(n)==0}).encode()+b"\\n"+z.read(content))'
  ].join('\n'),bytes);
  const split=outer.indexOf(10),info=JSON.parse(outer.subarray(0,split)),payload=outer.subarray(split+1);
  assert.equal(info.SetupFile,setup.replaceAll('/','\\'));
  assert.equal(info.Name,expectedName);
  assert.equal(info.FileName,'IntunePackage.intunewin');
  assert.equal(info.ProfileIdentifier,'ProfileVersion1');
  assert.equal(info.FileDigestAlgorithm,'SHA256');
  const key=k=>Buffer.from(info[k],'base64');
  assert.equal(key('MacKey').length,32);
  assert.equal(key('EncryptionKey').length,32);
  assert.deepEqual(key('InitializationVector'),payload.subarray(32,48));
  assert.deepEqual(key('Mac'),payload.subarray(0,32));
  assert.deepEqual(createHmac('sha256',key('MacKey')).update(payload.subarray(32)).digest(),key('Mac'));
  const cipher=createDecipheriv('aes-256-cbc',key('EncryptionKey'),key('InitializationVector'));
  const plain=Buffer.concat([cipher.update(payload.subarray(48)),cipher.final()]);
  if(source)assert.deepEqual(plain,Buffer.from(source));
  assert.equal(+info.UnencryptedContentSize,plain.length);
  assert.equal(key('FileDigest').toString('hex'),sha(plain));
  const unpacked=JSON.parse(python('assert z.testzip() is None\nprint(json.dumps([[n,hashlib.sha256(z.read(n)).hexdigest()] for n in z.namelist()]))',plain));
  const expected=await Promise.all(entries.map(async ({path,file})=>[path,sha(Buffer.from(await file.arrayBuffer()))]));
  assert.deepEqual(unpacked.sort(),expected.sort());
  if(save){
    const dir=new URL('../example/',import.meta.url);
    mkdirSync(new URL('source/Files/',dir),{recursive:true});
    for(const {path,file} of entries)writeFileSync(new URL('source/'+path,dir),new Uint8Array(await file.arrayBuffer()));
    writeFileSync(new URL('EZADT-Test.intunewin',dir),bytes);
    writeFileSync(new URL('SHA256SUMS',dir),sha256+'  EZADT-Test.intunewin\n');
  }
  return sha256;
}
const item=(path,data='text')=>({path,file:new File([data],path.split('/').pop())});
const sampleEntries=()=>['Install.cmd','Uninstall.cmd','Files/marker.txt'].map(path=>
  item(path,readFileSync(new URL('../example/source/'+path,import.meta.url))));
test('sample package round trips, each build is unique',async()=>{
  const entries=sampleEntries();
  assert.notEqual(await verify(entries,'Install.cmd',createPackage,process.env.REBUILD_EXAMPLE==='1'),await verify(entries,'Install.cmd'));
});
test('nested files, XML characters, Unicode, empty support file and multi-chunk binary data',async()=>{
  const setup="Tools/Install & team's résumé.ps1";
  await verify([item(setup),item('empty.txt',''),item('数据/内容.txt','测试'),item('Files/data.bin',randomBytes(2450123)),item('Other/data.bin','different')],setup);
});
test('prefers a PSADT launcher to other setup files, keeps all subfolders',async()=>{
  const items=[item('Invoke-AppDeployToolkit.exe'),item('Invoke-AppDeployToolkit.ps1'),item('Files/setup.msi'),item('PSAppDeployToolkit/PSAppDeployToolkit.psd1')];
  assert.equal(chooseSetup(items),'Invoke-AppDeployToolkit.exe');
  await verify(items,chooseSetup(items));
});
test('a compressed archive over 2 GB stops with the limit',async()=>{
  // A stand-in reports the size, so the test needs no real 2 GB file.
  const huge={...zip,Zip:class{constructor(ondata){this.ondata=ondata}add(){this.ondata(null,{length:2e9+1},false)}end(){}},ZipDeflate:class{push(){}}};
  const pack=new Function('fflate','self',read('core.js')+'\n'+read('worker.js')+'\nreturn createPackage')(huge,{});
  await assert.rejects(pack([item('setup.exe')],'setup.exe'),/exceed 2 GB/);
});
test('a file too large for a ZIP32 entry stops with the limit',()=>{
  const sized=size=>[{path:'setup.exe',file:Object.defineProperty(new Blob(),'size',{value:size})}];
  assert.equal(checkFiles(sized(2**32-1)),2**32-1);
  assert.throws(()=>checkFiles(sized(2**32)),/4 GB.*setup\.exe/);
});
test('source paths leave room for the Files folder',()=>{
  const path=n=>('a'.repeat(200)+'/').repeat(5)+'b'.repeat(n-1005);
  checkFiles([item(path(1018))]);
  assert.throws(()=>checkFiles([item(path(1019))]),/shorten/);
  checkFiles([item('Files/'+path(1018))],true);
});
test('only names that Windows treats as equal count as duplicates',()=>{
  for(const pair of [['strasse','stra\u00dfe'],['I','\u0131'],['S','\u017f'],['\u03c3','\u03c2']])checkFiles(pair.map(x=>item(x)));
  for(const pair of [['\u00e9','\u00c9'],['\u03c9','\u03a9'],['\u044f','\u042f'],['\u00ff','\u0178'],['\u1f80','\u1f88']])assert.throws(()=>checkFiles(pair.map(x=>item(x))),/share/,pair.join());
});
test('every filename built from the package name fits in Windows',()=>{
  const longest='x'.repeat(244);
  assert.equal(outputName(longest),longest+'.intunewin');
  assert.equal(('Detect-'+longest+'.ps1').length,255);
  assert.throws(()=>outputName(longest+'x'),/valid Windows filename/);
});
test('package metadata omits characters that XML forbids',async()=>{
  const {bytes}=await createPackage([item('setup.exe')],'setup.exe',()=>{},{appName:'Ed\u000bi\u0001t\ufffeor \ud83d\ude00 & Co'});
  const name=python('sys.stdout.buffer.write(ET.fromstring(z.read("IntuneWinPackage/Metadata/Detection.xml")).find("Name").text.encode())',bytes);
  assert.equal(name.toString(),'Editor \u{1f600} & Co');
});
test('invalid input and missing setup stop packaging',async()=>{
  for (const path of ['../bad','Apps/../file','x/./file','CON.txt','a//b','d:/file','f/COM1','NUL','bad\\file','f/.','a.','/bad'])assert.throws(()=>checkFiles([item(path)]));
  for(const pair of [['A','a'],['A','a/file'],['a/file','A'],['a/é','a/e\u0301']])assert.throws(()=>checkFiles(pair.map(x=>item(x))));
  assert.throws(()=>checkFiles([]));
  assert.throws(()=>checkFiles(Array(4001).fill(item('x'))));
  assert.throws(()=>outputName('../file'));
  assert.equal(outputName('Test.intunewin.intunewin'),'Test.intunewin');
  assert.equal(chooseSetup([item('a.exe'),item('b.exe')]),'');
  await assert.rejects(createPackage([item('test')],'other'));
  await assert.rejects(createPackage([item('empty','')],'empty'));
});
if (process.env.LARGE) test('161 MiB payload round trips above the former size limits',async()=>{
  const f=item('setup.exe',randomBytes(161*1024*1024));
  assert.equal(checkFiles([f],true),f.file.size);
  await verify([f],f.path);
});
// Exercise the published wizard and its actual worker, without a tenant or installer.
const wizardPage=readFileSync(new URL('../docs/index.html',import.meta.url),'utf8');
const getBlock=id=>wizardPage.split('<script id="'+id+'" type="text/plain">')[1].split('</script>')[0];
const archive=getBlock('toolkit');
const template=zip.unzipSync(Buffer.from(archive,'base64'));
const workerSource=getBlock('deploymentWorker');
const wizardSource=wizardPage.split('<script>').pop().split('</script>')[0];
const shared={File,Blob,TextEncoder,TextDecoder,atob,btoa,crypto,Uint8Array,ArrayBuffer,structuredClone};
const fixtureSetup=String.raw`
  function loadFixture(){
    clearSources()
    addFiles(sampleEntries())
    selectTarget(0)
    values.Name='EZADT Test'
    values.Publisher='EZADT'
    values.Version='1.0'
    values.Architecture='Architecture independent'
    values['Detection method']=methods[3]
    values['File or folder path']='%ProgramData%\\EZADT-PoC\\installed-v1.txt'
    draft().uninstall.cmd='Uninstall.cmd'
    syncTarget()
    values['Display name']=values.Name
  }
`
function runWizard(setup,source=s=>s){
  const nodes=new Map();
  const document={
    documentElement:{dataset:{}},addEventListener(){},querySelectorAll:()=>[],
    querySelector(key){if(!nodes.has(key))nodes.set(key,{remove(){nodes.delete(key)}});return nodes.get(key);}
  };
  return runInNewContext(source(wizardSource)+fixtureSetup+'\n'+setup,
    {...shared,clearTimeout,setTimeout,document,location:{protocol:'https:'},item,sampleEntries,preference:'system',systemTheme:{addEventListener(){}}});
}
function wizard(setup='loadFixture()'){
  return runWizard(setup+'\n;({entries:sourceEntries(),settings:deploymentOptions(),issues:downloadIssues(),detection:scriptText(),name:packageName(),report:downloadIssues().length?null:settingsText("checksum")})')
}
async function runWorker({entries,settings,project},data=archive){
  let result;
  const self={...shared,postMessage(v){if(!v.status)result=v;}};
  self.self=self;
  runInNewContext(workerSource,self);
  await self.onmessage({data:{entries,deployment:settings,archive:data,project}});
  return result;
}
const runtime=new Function('fflate',read('core.js')+'\n'+read('psadt.js')+
  '\nreturn {deploymentScript,installationLines,removalLines,wrapDeployment}')(zip);
const text=bytes=>new TextDecoder().decode(bytes);
const frontend='Invoke-AppDeployToolkit.ps1';
test('published wizard adds editable settings only to the PSADT source ZIP',async()=>{
  assert(wizardPage.includes("connect-src https://raw.githubusercontent.com https://stats.conditionalaccess.uk;"));
  for(const file of ['core.js','worker.js','psadt.js'])assert(workerSource.includes(read(file)));
  assert(wizardSource.includes(read('wizard.js')));
  const sample=wizard();
  assert.equal(sample.issues.length,0);
  assert.match(sample.detection,/installed-v1\.txt/);
  assert(sample.report.includes('Description\t'+sample.settings.name+'\r\n'));
  assert(sample.report.includes('Installation time required (mins)\t60\r\n'));
  sample.project=runWizard('loadFixture();projectSettings()');
  const result=await runWorker(sample);
  assert.equal(result.error,undefined);
  const source=Buffer.from(await result.source.arrayBuffer());
  python('assert z.testzip() is None and "ezadt.json" in z.namelist()',source);
  const unpacked=zip.unzipSync(source);
  assert.deepEqual(JSON.parse(text(unpacked['ezadt.json'])),JSON.parse(JSON.stringify(sample.project)));
  delete unpacked['ezadt.json'];
  for(const [path,bytes] of Object.entries(template)){
    if([frontend,'Config/config.psd1'].includes(path))continue;
    if(path.startsWith('Files/')||path.startsWith('SupportFiles/'))assert(!(path in unpacked));
    else assert.deepEqual(unpacked[path],bytes,path);
  }
  for(const {path,file} of sample.entries)assert.deepEqual(unpacked['Files/'+path],new Uint8Array(await file.arrayBuffer()));
  assert.deepEqual(Array.from(unpacked[frontend].slice(0,3)),[239,187,191]);
  const script=text(unpacked[frontend]);
  assert.equal(result.script,script);
  assert.match(script,/AppName = 'EZADT Test'/);
  assert.match(script,/RequireAdmin = \$true/);
  assert.match(script,/Install\.cmd[\s\S]*Uninstall\.cmd/);
  assert.doesNotMatch(script,/^\s*Show-ADT|Contoso|UseDefaultMsi/m);
  assert.match(text(unpacked['Config/config.psd1']),/BalloonNotifications = \$false/);
  const expected=Object.entries(unpacked).map(([path,bytes])=>item(path,bytes));
  await verify(expected,'Invoke-AppDeployToolkit.exe',async()=>result,false,null,sample.settings.name);
});
test('metadata worker reads EXE product resources and PowerShell script headers',()=>{
  const {exeMetadata,scriptMetadata}=new Function('self',getBlock('msiWorker')+'\nreturn {exeMetadata,scriptMetadata}')({})
  const exe=template['Invoke-AppDeployToolkit.exe']
  const info=exeMetadata((start,length)=>new DataView(exe.buffer,exe.byteOffset+start,length))
  assert.match(info.Name,/PSAppDeployToolkit/)
  assert.equal(info.Version,'4.1.8.0')
  assert.equal(info.Publisher,'Invoke-AppDeployToolkit')
  const header='<#PSScriptInfo\n.VERSION 1.2\n.COMPANYNAME Contoso\n#>\nWrite-Output "Done"'
  for(const encoding of ['utf8','utf16le']){
    const b=Buffer.from('\ufeff'+header,encoding)
    assert.deepEqual(scriptMetadata(new DataView(b.buffer,b.byteOffset,b.length)),{Version:'1.2',Publisher:'Contoso'})
  }
})
test('project validation checks references and rejects invalid settings before import',()=>{
  const evaluate=change=>runWizard(`
    loadFixture()
    const p=JSON.parse(JSON.stringify(projectSettings()))
    const items=sourceEntries().reverse()
    ${change}
    validateProject(p,items)
  `)
  assert.equal(evaluate(''),sampleEntries().length-1)
  for(const change of [
    'p.target="missing.cmd"',
    'p.schema=42',
    'p.ux.brand.light="https://example.com/logo.png"',
    'p.events[0].label="<b>untrusted</b>"',
    'p.draft.stages[0].items=[{kind:"unknown"}]',
    'p.draft.removals.cmd.files[2]="deleted.exe"',
    'p.draft.options.Name="Unexpected"'
  ])assert.throws(()=>evaluate(change),/Invalid project/)
})
test('worker rejects corrupt templates and missing targets',async()=>{
  const sample=wizard();
  assert.match((await runWorker(sample,'YQ==')).error,/checksum/);
  sample.entries=sample.entries.slice(1);
  assert.match((await runWorker(sample)).error,/setup file/);
});
test('an ordinary ZIP with a comment or many entries stays a source file',async()=>{
  const open=async bytes=>{
    let result;
    const self={...shared,postMessage(v){result=v;}};
    self.self=self;
    runInNewContext(workerSource,self);
    await self.onmessage({data:{openProject:new Blob([bytes])}});
    return result;
  };
  const plain=Buffer.from(zip.zipSync({'tool/app.exe':Buffer.from('x')}));
  // GitHub source downloads end with the commit ID as a comment.
  const comment=Buffer.concat([plain,Buffer.alloc(40,'a')]);
  comment.writeUInt16LE(40,plain.length-2);
  const many=zip.zipSync(Object.fromEntries(Array.from({length:4300},(_,i)=>['d/'+i,new Uint8Array(1)])));
  for(const bytes of [plain,comment,many])assert.deepEqual({...await open(bytes)},{ordinary:true});
  assert.match((await open(Buffer.from('not a ZIP'))).error,/Cannot read this ZIP/);
});
test('MSI wizard maps nested files, user scope, escaped data, stages and selected dialogs',async()=>{
  const {entries,settings,issues}=wizard(`
    addFiles([item("Tools/O'Brien.msi"),item("Custom.mst"),item("Updates/1.msp"),item("settings.ini")])
    selectTarget(0)
    Object.assign(values,{Name:"Reader's App",Publisher:'Publisher',Version:'3.1','Display name':'Reader','Install behaviour':'User'})
    draft().transform=1;draft().patch=2
    draft().product='{12345678-1111-2222-3333-000000000000}'
    draft().patchedVersion='3.2'
    ux.close.apps[0].nameEdited=true;ux.close.apps[0].name='Reader'
    draft().stages[0].items.push({kind:'folder',path:'%AppData%\\\\Reader'})
    draft().stages[1].items.push({kind:'copy',source:3,destination:'%AppData%\\\\Reader'})
    draft().stages[2].items.push({kind:'command',command:'Write-Output 42'})
    draft().stages[3].items.push({kind:'delete',path:'%AppData%\\\\Reader\\\\settings.ini'})
    ux.progress.on=true;ux.notices.on=true;ux.close.on=true;ux.close.defer=true
    syncCloseDefaults()
    Object.assign(ux.brand,{on:true,org:'My Company',useDefault:false,accent:'#008899'})
    draft().options['Success codes']='0, 42'
    syncTarget()
  `);
  assert.equal(issues.length,0);
  const wrapped=await runtime.wrapDeployment(entries,settings,Buffer.from(archive,'base64'));
  const get=path=>wrapped.find(e=>e.path===path).file.text();
  const config=await get('Config/config.psd1'), script=await get(frontend);
  assert.match(config,/CompanyName = 'My Company'/);
  assert.match(config,/FluentAccentColor = 0xFF008899/);
  assert.match(script,/RequireAdmin = \$false/);
  assert.match(script,/AppSuccessExitCodes = @\(0, 42\)/);
  assert.match(script,/Description = 'Reader''s App'/);
  assert.match(script,/AllowDeferCloseProcesses -DeferTimes 3/);
  assert.match(script,/Show-ADTBalloonTip -Force/);
  assert.match(script,/Show-ADTInstallationProgress -Title 'Reader''s App 3.1'/);
  assert.match(script,/New-ADTFolder[\s\S]*Start-ADTMsiProcess -Action Install.*O''Brien.msi.*-Transforms .*Custom.mst.*-Patches .*1.msp[\s\S]*Copy-Item .*settings.ini/);
  assert.match(script,/Write-Output 42[\s\S]*Start-ADTMsiProcess -Action Uninstall[\s\S]*Remove-ADTFile/);
  assert.doesNotMatch(script.split('function Uninstall-ADTDeployment')[1].split('$ErrorActionPreference')[0],/Show-ADT/);
});
test('PowerShell, EXE, file copy, custom command and uninstaller choices stay distinct',()=>{
  const {settings:d}=wizard(`
    addFiles([item("bin/App.ps1")])
    draft().args.ps1="-Label 'Test'"
    draft().options['Wait for child processes']='Yes'
    draft().ps.architecture='32-bit'
    draft().uninstall.ps1='Remove.cmd'
  `);
  const install=changes=>runtime.installationLines({...d,...changes}).join('\n');
  assert.match(install({}),/SysWOW64.*-File ".+App.ps1" -Label ''Test''.*-WaitForChildProcesses/);
  assert.doesNotMatch(install({}),/ExecutionPolicy/);
  assert.match(install({method:'exe',target:'App.exe',args:'/quiet'}),/Join-Path .*App.exe.*-ArgumentList '\/quiet'/);
  assert.match(install({method:'copy',destination:'%AppData%'}),/Copy-Item -LiteralPath/);
  assert.match(install({method:'custom',command:'reg import "file.reg"'}),/ComSpec.*reg import/);
  const remove=(choice,props={})=>runtime.removalLines({choice,...props}).join('\n');
  assert.match(remove(0,{product:'{test}'}),/-ProductCode/);
  assert.match(remove(1,{name:'App',vendor:'Vendor'}),/NameMatch Exact.*Publisher[\s\S]*Count -ne 1[\s\S]*QuietUninstallStringFilePath/);
  // An uninstall key replaces the name and publisher match.
  const keyed=remove(1,{key:"O'Brien App",name:'App',vendor:'Vendor',scope:'User'});
  assert.match(keyed,/Get-ADTApplication -IncludeUpdatesAndHotfixes \| Where-Object \{ \$_\.PSChildName -eq 'O''Brien App' -and \$_\.PSPath -like '\*Registry::HKEY_CURRENT_USER\\\*' \}/);
  assert.doesNotMatch(keyed,/NameMatch|Publisher/);
  assert.match(keyed,/Check the uninstall key\.[\s\S]*QuietUninstallStringFilePath/);
  assert.match(remove(2,{file:'Remove.exe'}),/Join-Path .*Remove.exe/);
  assert.match(remove(3,{file:'Remove.ps1',args:''}),/-File .*Remove.ps1/);
  assert.match(remove(4,{command:'Uninstall.cmd'}),/ComSpec.*Uninstall.cmd/);
  assert.match(remove(5,{path:'%AppData%\\a.ini'}),/Remove-ADTFile -LiteralPath/);
});
test('package review recommends Intune assignment notifications by restart manager',()=>{
  for(const manager of ['Managed by Intune','Managed by PSADT','No automatic restart']){
    const review=runWizard(`loadFixture()
      ux.notices.on=false
      ux.progress.on=true
      values['Restart behaviour']='${manager}'
      packageReview('Test.intunewin')`)
    assert.match(review,/End user notifications/)
    assert.equal(review.includes('Show toast notifications for computer restarts'),manager==='Managed by Intune')
    assert.equal(review.includes('Hide all toast notifications'),manager!=='Managed by Intune')
  }
})
test('managed restart is limited to soft reboot codes and an active user',()=>{
  const {settings}=wizard(`
    loadFixture()
    values['Restart behaviour']='Managed by PSADT'
    draft().options['Restart required']='3010, 3011'
    ux.restart.seconds=210
  `);
  const script=runtime.deploymentScript(text(template[frontend]),settings);
  assert.match(script,/if \(\$installerCode -in @\(3010, 3011\) -and \(Get-ADTLoggedOnUser \| Where-Object IsActiveUserSession\)\)/);
  assert.match(script,/Show-ADTInstallationRestartPrompt -CustomText -CountdownSeconds 210/);
  assert.doesNotMatch(script,/-SilentRestart/);
  assert.match(script,/\$adtSession.SetExitCode\(\$failureCode\)/);
});
test('clearing the list resets settings and incomplete choices block creation',()=>{
  const state=wizard(`
    loadFixture()
    clearSources()
    addFiles([item('Payload/Reader.exe'),item('Payload/Uninstall.exe')])
    selectTarget(0)
  `);
  assert.equal(state.entries.length,2);
  assert.equal(state.settings.target,'Payload\\Reader.exe');
  assert.equal(state.settings.version,'');
  assert.equal(state.report,null);
  assert.equal(state.detection,'');
  assert(!JSON.stringify(state.settings).includes('installed-v1.txt'));
  assert(state.issues.some(x=>x.step===1));
  assert(state.issues.some(x=>x.step===3));
});

test('clearing the list or leaving the page asks before discarding work',()=>{
  const state=runWizard(`
    const asked=[]
    let answer=false,reload
    const leaving=()=>{let stopped=false;onbeforeunload({preventDefault(){stopped=true}});return stopped}
    globalThis.window={confirm(text){asked.push(text);return answer}}
    globalThis.location={reload(){reload=leaving()}}
    const empty=leaving()
    loadFixture()
    const unsaved=leaving()
    clearList()
    const kept=active.length
    answer=true
    clearList()
    const left=active.length
    loadFixture()
    resetPreview()
    ;({empty,unsaved,kept,left,reload,asked:asked.length})
  `)
  // Start over has its own question, so the browser must not ask again.
  assert.deepEqual({...state},{empty:false,unsaved:true,kept:3,left:0,reload:false,asked:3})
})
test('removing the target file selects the only installer left',()=>{
  const pick=left=>runWizard(`addFiles([item('Old.exe')]);addFiles([${left}]);selected=()=>[0];remove();files[primary]`)
  assert.equal(pick("item('New.exe')"),'New.exe')
  assert.equal(pick("item('New.exe'),item('Other.exe')"),undefined)
})
test('settings export follows custom codes, postponements and deployment commands',()=>{
  const {report,issues,settings}=wizard(`
    addFiles([item('Editor.msi')])
    Object.assign(values,{Name:'Éditeur',Publisher:'Exemple',Version:'2.0','Display name':'Editor','Install behaviour':'User'})
    customPackageName='Editor_2'
    Object.assign(draft().options,{'Success codes':'0, 42','Retry codes':'1618, 999','Timeout (minutes)':'90'})
    Object.assign(ux.close,{on:true,defer:true,apps:[{name:'Editor',description:'Editor'}]})
    syncCloseDefaults()
    syncTarget()
  `)
  assert.equal(issues.length,0,JSON.stringify(issues))
  const lines=report.split('\r\n')
  for(const expected of ['Name\tÉditeur','Install behavior\tUser','Package\tEditor_2.intunewin',
    'Detection script\tDetect-Editor_2.ps1','Installation time required (mins)\t90',
    'Installer success codes\t0, 42','0\tSuccess','999\tRetry','1618\tRetry','1602\tRetry',
    ...settings.plans.map(p=>p.type+' command\t'+p.command)])assert(lines.includes(expected),expected)
  assert(!report.includes('42\tSuccess'))
})

import {msiFixture,msiTables} from './msi-fixture.mjs'
import {exeFixture} from './exe-fixture.mjs'

test('published MSI reader decodes mini streams, regular streams and wide references',()=>{
  const source=getBlock('msiWorker')
  assert(source.includes(read('msi.js')))
  const parse=new Function('self',source+'\nreturn msiMetadata')({})
  const readInfo=b=>parse(b.length,(offset,n)=>new DataView(b.buffer,b.byteOffset+offset,n))
  for(const fixture of [msiFixture(),msiFixture({wide:true,regular:true})]){
    assert.deepEqual(readInfo(fixture),{Name:'Editor',Publisher:'Éditeur',Version:'2.1'})
  }
  assert.equal(readInfo(msiFixture({publisher:''})).Publisher,undefined)
  assert.throws(()=>readInfo(Buffer.alloc(512)))
  const cycle=msiFixture()
  cycle.writeUInt32LE(1,516)
  assert.throws(()=>readInfo(cycle))
})

test('required publisher blocks packaging even when the user skips Package information',()=>{
  for(const publisher of ['', '   ']){
    const state=wizard('loadFixture();values.Publisher='+JSON.stringify(publisher))
    assert(state.issues.some(x=>x.step===1&&x.reason==='Enter the publisher.'))
    assert.equal(state.report,null)
  }
})

test('Dialog branding packages only the selected logo',async()=>{
  const setup=`
    loadFixture()
    Object.assign(ux.brand,{on:true,light:'data:image/png;base64,Y29tcGFueQ==',
      darkLogo:'Upload PNG',dark:'data:image/png;base64,ZGFyaw=='})
  `
  const light='Assets/AppIcon.png',dark='Assets/AppIcon.Dark.png'
  for(const [action,icon,hasDark=false] of [
    ['',null],
    ["ux.brand.logo='Upload company logo'",'company',true],
    ["ux.brand.logo='Upload company logo';ux.brand.darkLogo='Use company logo'",'company'],
    ["ux.brand.logo='Upload company logo';ux.brand.style='Classic'",'company'],
    ["ux.brand.logo='Upload company logo';ux.brand.on=false",null],
    ["ux.brand.logo='Upload company logo';loadFixture()",null]
  ]){
    const {entries,settings,issues}=wizard(setup+action)
    assert.equal(issues.length,0)
    const wrapped=await runtime.wrapDeployment(entries,settings,Buffer.from(archive,'base64'))
    const asset=path=>wrapped.find(e=>e.path===path)?.file
    if(icon)assert.equal(await asset(light).text(),icon)
    else assert.deepEqual(new Uint8Array(await asset(light).arrayBuffer()),template[light])
    if(hasDark)assert.equal(await asset(dark).text(),'dark')
    else assert.equal(asset(dark),undefined)
  }
  const state=wizard("loadFixture();ux.brand.on=true;ux.brand.logo='Upload company logo'")
  assert(state.issues.some(x=>x.step===5&&x.reason.includes('company logo')))
})

test('all tooltip references cover the active installation, removal and registry methods',()=>{
  const tips=runWizard(`
    loadFixture()
    draft().method="msi"
    installation()
    const tips=[]
    const collect=(key,action)=>tips.push([key,fieldLabel(key,'',action)])
    for(const key of Object.keys(toolkitFields))collect(key)
    page=4
    for(const key of Object.keys(intuneFields))collect(key)
    page=2
    for(const kind of Object.keys(installers)){
      draft().method=kind
      collect('Target file')
      collect('Installation method')
      if(kind!=='copy')collect('Installation arguments')
    }
    for(const action of ['set','unset']){
      collect('Registry key',action)
      collect('Value name',action)
    }
    page=3
    for(let choice=0;choice<removalMethods.length;choice++){
      removal().choice=choice
      collect('Uninstall method')
      if([2,3].includes(choice))collect('Uninstaller')
      if([0,2,3].includes(choice))collect('Uninstallation arguments')
    }
    selectTarget(null)
    collect('Target file')
    tips
  `)
  for(const [key,html] of tips){
    assert.match(html,/href="https:\/\/(psappdeploytoolkit\.com|learn\.microsoft\.com)\/[^"]+#[\w-]+" target="_blank" rel="noopener noreferrer"/,key)
  }
})

const product='{23170F69-40C1-2702-2301-000001000000}'
const upgrade='{23170F69-40C1-2702-0000-000004000000}'
const base=`addFiles([item('Editor.msi')])
  Object.assign(values,{Name:'Editor',Publisher:'Contoso',Version:'2.1','Display name':'Editor'})
`
const deployment=state=>runtime.deploymentScript(text(template[frontend]),state.settings)
const problem=(state,step,re)=>assert(state.issues.some(i=>i.step===step&&re.test(i.reason)),JSON.stringify(state.issues))
test('summary platform and MSI identity drive family detection and removal',()=>{
  const parse=new Function('self',getBlock('msiWorker')+'\nreturn msiMetadata')({})
  for(const [platform,arch] of [['Intel','x86'],['x64','x64'],['Arm64','ARM64']]){
    const b=msiFixture({identity:{product,upgrade,platform},publisher:'Contoso'})
    const meta=parse(b.length,(p,n)=>new DataView(b.buffer,b.byteOffset+p,n))
    assert.equal(meta.Architecture,arch)
    assert.equal(meta.ProductCode,product)
    assert.equal(meta.UpgradeCode,upgrade)
    const setup=base+'draft().metadata='+JSON.stringify(meta)+';resetIdentity();'
    const single=wizard(setup)
    assert(single.detection.includes(product))
    assert(!single.detection.includes(upgrade))
    assert.equal(single.settings.removal.family,null)
    assert(deployment(single).includes("Uninstall -ProductCode '"+product+"'"))
    const state=wizard(setup+`
      values['Detection method']='MSI upgrade code'
      update({dataset:{key:'Name'},value:'Managed app'})
      values.Version='2026.02'
    `)
    assert.equal(state.issues.length,0)
    assert.match(state.detection,/RelatedProducts/)
    assert(state.detection.includes(upgrade))
    assert.match(state.detection,/Publisher -eq'Contoso'.*-ge'2\.1\.0\.0'/)
    assert.match(deployment(state),/-ge \[version\]'2\.1\.0\.0'/)
    const exact=wizard(setup+"values['Detection method']='MSI upgrade code';values['Version comparison']='Exact version'")
    assert.match(exact.detection,/-eq'2\.1\.0\.0'/)
    assert.match(deployment(exact),/-eq \[version\]'2\.1\.0\.0'/)
    assert.equal(state.detection.includes('WOW6432Node'),arch==='x86')
    assert.doesNotMatch(state.detection,/Managed app|DisplayName|HKCU/)
    assert.match(deployment(state),/matchedProducts.Count -gt 1[\s\S]*-ProductCode \$matchedProducts\[0\]/)
  }
})
test('a suggested MSI product code replaces Any version with the installed minimum',()=>{
  const result=runWizard(base+`
    draft().metadata={ProductCode:'${product}',Version:'2.1'}
    values['Detection method']='Installed app'
    values['Version comparison']='Any version'
    useSuggestion()
    ;[detectionSummaryText(),scriptText()]
  `)
  assert.match(result[0],/MSI product code.*2\.1.*This version or newer/)
  assert.match(result[1],/-ge'2\.1\.0\.0'/)
})
test('target changes reset manual detection, label edits preserve installed identity',()=>{
  const state=wizard(base+`
    draft().metadata={Name:'Editor'}
    update({dataset:{key:'Name'},value:'Portal name'})
    update({dataset:{key:'Detection version'},value:'2.0'})
  `)
  assert.match(state.detection,/DisplayName -match'\^Editor\(.*-ge'2\.0\.0\.0'/)
  assert.equal(state.settings.version,'2.1')
  const next=runWizard(base+`
    values['Detection method']=methods[6];values['Product code']='old'
    addFiles([item('New.msi')]);selectTarget(1)
    ;[values['Product code'],values['Detection method'],values['Display name']]
  `)
  assert.deepEqual([...next],['','Installed app','New'])
})
test('system installs reject user-only checks and profile actions on both build paths',()=>{
  for(const i of [0,1]){
    const state=wizard(base+"values['Detection method']=methods["+i+"];values['Installation scope']='User only'")
    problem(state,4,/user-only/)
    assert.equal(state.detection,'')
  }
  const either=wizard(base+"values['Installation scope']='Either';values.Executable='Editor.exe'")
  assert.doesNotMatch(either.detection,/HKCU|APPDATA/)
  problem(wizard(base+String.raw`draft().stages[1].items.push({kind:'folder',path:'%APPDATA%\\Acme'})`),2,/profile/)
  problem(wizard(base+"values['Detection method']=methods[4];values['Custom script']='exit 0'"),4,/no output/)
})
test('copy destination links detection and removal until manually overridden',()=>{
  const copy=base+String.raw`
    draft().method='copy';draft().digest='abcd';draft().destination='%ProgramData%\\Acme'
    show(4)
    draft().destination='%ProgramData%\\New'
    show(7)
  `
  const state=wizard(copy)
  assert.equal(state.issues.length,0)
  assert.match(state.detection,/Get-FileHash -L .*'abcd'/)
  assert.match(wizard(copy+"values['File check']='File exists'").detection,/Test-Path -L /)
  assert(state.detection.includes(state.settings.removal.path))
  assert.equal(state.settings.removal.path,'%ProgramData%\\New\\Editor.msi')
  problem(wizard(copy+"values['Detection method']=methods[0]"),4,/file copy/)
  problem(wizard(copy+String.raw`draft().destination='%LOCALAPPDATA%\\Acme';show(7)`),2,/profile/)
})
test('suggested markers generate cleanup and compare DWORD values numerically',()=>{
  const set=base+String.raw`
    draft().stages[1].items.push({kind:'set',type:'DWord',key:'HKLM\\Software\\Contoso',name:'Ready',data:'0001'})
    useSuggestion()
  `
  const state=wizard(set)
  assert.equal(state.issues.length,0)
  assert.match(state.detection,/\$v -is\[int\]-and\$v -eq 1\)/)
  assert.match(deployment(state),/-Type DWord -Value 1[\s\S]*Uninstall-ADTDeployment[\s\S]*Remove-ADTRegistryKey.*Ready/)
  assert.match(deployment(wizard(set+"draft().stages[1].items[0].data='4294967295';show(4)")),/-Type DWord -Value -1/)
  problem(wizard(set+"delete draft().linkedRule"),4,/cleanup/)
  const shortcut=wizard(base+String.raw`
    draft().stages[1].items.push({kind:'shortcut',path:'C:\\ProgramData\\Editor.lnk',target:'C:\\Editor.exe'})
    useSuggestion()
  `)
  assert.equal(shortcut.settings.stages[3][0].kind,'delete')
})
test('linked markers require the owning app and never transfer deletion to a different value',()=>{
  const setup=base+String.raw`
    draft().metadata={ProductCode:'${product}'}
    draft().stages[1].items.push({kind:'set',type:'DWord',key:'HKLM\\Software\\Contoso',name:'Ready',data:'0'})
    useSuggestion()
  `
  const state=wizard(setup)
  assert(state.detection.includes(product))
  assert.match(state.detection,/Count -ne 1\)\{exit 1\}[\s\S]*-eq 0\)\{'Detected'/)
  const patch=setup+"addFiles([item('Fix.msp')]);draft().patch=1;draft().patchedVersion='2.2';show(4);"
  const restored=wizard(patch+"draft().patch=null;show(4)")
  assert.equal(restored.detection,state.detection)
  assert.deepEqual([...restored.settings.stages[3]].map(a=>a.name),['Ready'])
  problem(wizard(patch+"draft().stages[1].items[0].name='Other';show(4);draft().patch=null;show(4)"),4,/action changed/)
  const changed=wizard(setup+"draft().stages[1].items[0].name='Other';show(7)")
  problem(changed,4,/action changed/)
  assert.equal(changed.settings.stages[3].length,0)
})

test('detection and removal follow the typed name when the file reports none',()=>{
  const setup="addFiles([item('npp.8.6.Installer.x64.exe')]);update({dataset:{key:'Name'},value:'Notepad++'});"
  const names=change=>[...runWizard(setup+change+';[installedName(),removeName()]')]
  assert.deepEqual(names(''),['Notepad++','Notepad++'])
  assert.deepEqual(names("page=4;update({dataset:{key:'Display name'},value:'Mine'});page=0;update({dataset:{key:'Name'},value:'Other'})"),['Mine','Mine'])
  assert.deepEqual(names("page=6;replaceSource(0,item('npp.8.7.Installer.x64.exe').file)"),['Notepad++','Notepad++'])
})
test('PowerShell actions need matching brackets and quotes',()=>{
  const issue=command=>runWizard('scriptIssue('+JSON.stringify(command)+')')
  for(const command of ['if (Test-Path C:\\Temp) {',"if ($true) { 'unclosed",'Get-Item "a','}','foo)','"$(Get-Date"','<# note','@"\ntext','Get-Item |','Get-Item `',
    "$x = @'\nhello\n  '@",'$x = @"\nhello\n  "@',"$x = @'\nhello\n'",'$x = $list[0','$x = $a.b[0','[int$x = 1','if ($x[0) { 1 }'])
    assert.match(issue(command),/bracket/,command)
  for(const command of ['if ($a) { "b" }',"'it''s {'",'"a `" {"','"$("(")"','"${env:ProgramFiles(x86)}\\{"','# it\'s {','Get-Item a # (','<# { \' #>','@"\n{ " \'\n"@',"@'\n{ ' \"\n'@",'msiexec --% /i "a','Write-Output `{','Write-Output a#b','@{a=@(1,2)}','Write-Output \u2018a{\u2019',
    "$x = @'\nit's [\n'@\n$x[0]",'[int[]]$x = $y[$z[0]]','$x[[int]0]','[Parameter(Mandatory)][string]$x','Get-Item C:\\a[1','Write-Output a]','"$x["'])
    assert.equal(issue(command),'',command)
  const action=JSON.stringify({kind:'command',command:'if ($true) {'})
  assert.equal(runWizard('actionIssue('+action+')')[0],'command')
  problem(wizard(base+'draft().stages[0].items.push('+action+')'),2,/Before installation/)
  problem(wizard(base+'draft().stages[3].items.push('+action+')'),3,/After uninstallation/)
})
test('an EXE without installation arguments gets a warning before packaging',()=>{
  const setup="addFiles([item('Setup.exe')]);Object.assign(values,{Name:'Editor',Publisher:'Contoso',Version:'2.1'});values['Display name']='Editor';removal().args[2]='/remove';"
  for(const screen of ["packageReview('')",'downloadPage()']){
    assert.match(runWizard(setup+screen),/no installation arguments/,screen)
    assert.doesNotMatch(runWizard(setup+"draft().args.exe='/S';"+screen),/no installation arguments/,screen)
    assert.doesNotMatch(runWizard(base+screen),/no installation arguments/,screen)
  }
  assert.equal(wizard(setup).issues.length,0)
})
test('number fields save digits that a project can reopen',()=>{
  for(const typed of ['1e3','1000.0']){
    const saved=runWizard(base+`
      Object.assign(ux.close,{on:true,apps:[{name:'Editor',description:'Editor'}]})
      const data=structuredClone(ux.close);data.seconds='${typed}';data.times='2.0'
      closePanel=refreshUX=()=>{}
      editor={key:'close',data,pending:0}
      saveUX({preventDefault(){}})
      const p=JSON.parse(JSON.stringify(projectSettings()))
      validateProject(p,sourceEntries())
      ;[p.ux.close.seconds,p.ux.close.times]`)
    assert.deepEqual([...saved],[1000,2])
  }
})
test('process selections, postponements and Intune timeouts are checked at build time',()=>{
  const setup=base+`
    ux.close.on=true
    ux.close.block=true
    files[0]='Setup.exe'
    draft().method='exe'
    removal().choice=4
    draft().uninstall.exe='remove.cmd'
  `
  problem(wizard(setup),5,/process name/)
  for(const name of ['sETUp','msiexec','powershell','cmd','Invoke-AppDeployToolkit']){
    problem(wizard(setup+"ux.close.apps[0].name='"+name+"'"),5,/deployment uses/)
  }
  const close=setup+"ux.close.apps[0].name='Editor';"
  problem(wizard(close+"draft().options['Timeout (minutes)']='2'"),5,/timeout/)
  problem(wizard(close+"Object.assign(ux.close,{defer:true,interval:60})"),5,/five minutes/)
  assert.equal(wizard(close).issues.length,0)
})
test('installer and PSADT exit codes cannot conflict with Intune mappings',()=>{
  for(const codes of ['42','0,60001','0,60008','0,1618']){
    const state=wizard(base+"draft().options['Success codes']='"+codes+"'")
    problem(state,2,/0|1618/)
    assert.equal(state.report,null)
  }
  const state=wizard(base+"draft().options['Success codes']='0, 42'")
  assert.match(state.report,/0\tSuccess/)
  assert.doesNotMatch(state.report,/42\tSuccess|0\tFailed/)
})
test('removed transforms or patches require reselection even if the filename returns',()=>{
  for(const [option,filename] of [['transform','Corporate.mst'],['patch','Fix.msp']]){
    const state=wizard(base+"addFiles([item('"+filename+"')]);draft()."+option+"=1;active.splice(1,1);addFiles([item('"+filename+"')]);show(7)")
    problem(state,2,/missing or empty/)
    assert.equal(state.report,null)
  }
})
const patchSetup=base+"addFiles([item('Fix.msp')]);draft().patch=1;draft().product='"+product+"';"
test('MSI patches handle base, fresh and current installs and require a post-patch version',()=>{
  problem(wizard(patchSetup),2,/version/)
  problem(wizard(patchSetup+"draft().patchedVersion='2.1.0'"),2,/higher/)
  const state=wizard(patchSetup+"draft().patchedVersion='2.2'")
  assert.equal(state.issues.length,0)
  const body=deployment(state)
  assert.match(body,/if \(!\$baseProducts.Count\)[\s\S]*-Action Install.*-Patches[\s\S]*elseif.*-lt \$requiredVersion[\s\S]*-Action Patch[\s\S]*updatedProducts.Count/)
  assert.match(state.detection,/-ge'2\.2\.0\.0'/)
  assert(state.detection.includes(product))
  const msp=wizard("addFiles([item('Fix.msp')]);draft().product='"+product+"';draft().patchedVersion='2.2'")
  assert.match(deployment(msp),/Install the base MSI before applying this patch/)
  assert.doesNotMatch(deployment(msp),/-Action Install /)
  const mismatch=wizard(patchSetup+"draft().patchedVersion='2.2';draft().metadata={ProductCode:'"+upgrade+"'}")
  problem(mismatch,2,/differs from the base/)
})
test('MSI properties preserve quiet defaults, EXE commands need no confirmation',()=>{
  const props=wizard(base+String.raw`draft().args.msi='ALLUSERS=1 INSTALLDIR="C:\\Test Folder"';draft().removeArgs='REMOVE=ALL'`)
  assert.equal(props.issues.length,0)
  for(const key of ['InstallParams','SilentParams','UninstallParams']){
    assert(text(template['Config/config.psd1']).includes(key+" = 'REBOOT=ReallySuppress /QN'"))
  }
  assert.match(props.report,/Installation\tmsiexec .*REBOOT=ReallySuppress \/QN ALLUSERS=1/)
  assert.match(deployment(props),/-AdditionalArgumentList 'ALLUSERS=1 INSTALLDIR="C:\\Test Folder"'/)
  assert.match(deployment(props),/-AdditionalArgumentList 'REMOVE=ALL'/)
  for(const arg of ['/qb','REBOOT=Force','ALLUSERS=1 /forcerestart','/passive']){
    problem(wizard(base+"draft().args.msi='"+arg+"'"),2,/properties/)
    problem(wizard(base+"draft().removeArgs='"+arg+"'"),3,/properties/)
  }
  const setup="addFiles([item('Setup.exe')]);"
  problem(wizard(setup),3,/uninstall arguments/)
  const exe=wizard(setup+"removal().args[2]='/remove'")
  assert.equal(exe.settings.removal.file,'Setup.exe')
  assert.equal(exe.settings.removal.choice,2)
  assert(!exe.issues.some(i=>i.step===2))
  assert(!exe.issues.some(i=>i.step===3))
})
test('installed app lookup shares scope and identity and preserves uninstaller results',()=>{
  const state=wizard(base+'removal().choice=1')
  assert.match(state.detection,/Publisher -eq'Contoso'/)
  assert.match(deployment(state),/Publisher -eq 'Contoso'.*HKEY_LOCAL_MACHINE[\s\S]*if \(\$matchesFound.Count\)[\s\S]*Uninstall-ADTApplication .* -PassThru[\s\S]*SetExitCode\(\$removed.ExitCode\)/)
  problem(wizard(base+"removal().choice=1;removal().vendor='Different'"),4,/publisher/)
  // With an uninstall key, removal no longer depends on the name or publisher.
  const keyed=wizard(base+"removal().choice=1;removal().vendor='Different';removal().key='ContosoEditor'")
  assert.equal(keyed.issues.length,0)
  assert.match(deployment(keyed),/PSChildName -eq 'ContosoEditor' -and \$_\.PSPath -like '\*Registry::HKEY_LOCAL_MACHINE/)
  // Every line in the preview is a line the package runs.
  for(const shown of [state,keyed]){
    const lines=deployment(shown).split(/\r?\n/).map(line=>line.trim())
    const preview=shown.settings.removal.command.split('\n')
    assert.equal(preview.length,3)
    for(const line of preview)assert(lines.includes(line),line)
  }
  problem(wizard(base+"removal().choice=1;removal().key='Software\\\\Editor'"),3,/key name/)
})
test('PowerShell is highlighted wherever it is shown and other commands stay plain',()=>{
  const view=(setup,shown)=>runWizard(base+setup+';'+shown)
  const cmdlet=/class="powershell">[\s\S]*<span class="command">/
  for(const choice of [1,5]){
    assert.match(view('removal().choice='+choice+";removal().path='C:\\\\App\\\\a.exe'",'removalPreview()'),cmdlet)
    assert.match(view('removal().choice='+choice+";removal().path='C:\\\\App\\\\a.exe'",'installationSummary(2)'),cmdlet)
  }
  assert.match(view('',"actionText({kind:'command',command:'Get-Item <x>'})"),/<span class="command">Get-Item<\/span> &lt;x/)
  assert.match(view('',"actionFields(0,{kind:'command',command:'Get-Item </textarea>'})"),/&lt;\/textarea><\/textarea><span class="powershell" aria-hidden="true"><span class="command">Get-Item<\/span> &lt;/)
  assert.match(view("page=4;values['Detection method']=methods[4];values['Custom script']='Write-Output 1'",'detection()'),/data-key="Custom script"[\s\S]*aria-hidden="true"><span class="command">Write-Output/)
  assert.match(view('page=3',"fieldLabel('Uninstallation arguments')"),/<code class="powershell"><span class="command">Start-ADTMsiProcess/)
  const script=runWizard("addFiles([item('Install.ps1')]);installPreview()+installationSummary()")
  assert.equal(script.match(/class="powershell"/g).length,2)
  const plain=runWizard("addFiles([item('Setup.exe')]);removal().args[2]='/remove';installPreview()+installationSummary()+removalPreview()+installationSummary(2)")
  assert.doesNotMatch(plain,/class="powershell"/)
  // Tooltip labels that are prose must not pick up keyword colours.
  const prose=runWizard("[...Object.values(toolkitFields),...Object.values(intuneFields)].map(([x])=>showCommand(x,!x.startsWith('Intune'),'code')).filter(x=>/class=\"keyword\">[^-]/.test(x))")
  assert.equal(prose.length,0,prose.join('\n'))
})
test('an MSI update that keeps its product code reinstalls over the older version',()=>{
  const setup=base+"addFiles([item('Corp.mst')]);draft().transform=1;draft().metadata="+JSON.stringify({Version:'2.1',ProductCode:product})+';'
  const body=deployment(wizard(setup))
  assert.match(body,/if \(\$olderProduct\) \{\s+Start-ADTMsiProcess -Action Repair -RepairMode Reinstall -RepairFromSource [^\n]+Editor\.msi'\) -ErrorAction Stop\s+\} else \{\s+Start-ADTMsiProcess -Action Install [^\n]+-Transforms/)
  // Without a readable version there is nothing to compare.
  assert.doesNotMatch(deployment(wizard(base)),/-Action Repair/)
  // The preview mentions the reinstall only when the package can do one.
  const preview=setup=>runWizard(setup+';installPreview()')
  assert.match(preview(setup),/msiexec \/i[\s\S]*older version with the same product code/)
  assert.doesNotMatch(preview(base),/older version/)
  const patched=setup+"addFiles([item('Fix.msp')]);draft().patch=2;draft().patchedVersion='2.2';"
  assert.match(preview(patched),/msiexec \/update/)
  assert.doesNotMatch(preview(patched),/older version/)
  assert.doesNotMatch(deployment(wizard(patched)),/-Action Repair/)
})
test('PowerShell removal inherits host and policy and supports an independent override',()=>{
  const setup=base+String.raw`
    addFiles([item('Install.ps1'),item('Remove.ps1')]);selectTarget(1)
    Object.assign(draft().ps,{architecture:'32-bit',policy:'Bypass'})
    removal().choice=3;removal().files[3]=2
    Object.assign(values,{'Detection method':'Registry value','Registry key':'HKLM\\Software\\App','Value name':'Version'})
  `
  const state=wizard(setup)
  assert.match(deployment(state),/SysWOW64.*Bypass.*Remove\.ps1/)
  assert.match(state.detection,/Registry32/)
  const other=wizard(setup+"removal().architecture='64-bit';removal().policy='Inherit';values['Registry view']='Native'")
  assert.match(deployment(other),/System32.*NonInteractive -File .*Remove\.ps1/)
  assert.doesNotMatch(other.detection,/Registry32/)
})

// Exercise only generated fixture code with test doubles. No payload is executed.
const pwsh=process.env.PWSH||'pwsh'
test('PowerShell parses generated scripts and exercises the deployment branches',
  {skip:spawnSync(pwsh,['-NoProfile','-Command','exit 0']).error?.code==='ENOENT'?'PowerShell unavailable':false},()=>{
    const family=wizard(base+'draft().metadata='+JSON.stringify({
      ProductCode:product,UpgradeCode:upgrade,Publisher:'Contoso',Architecture:'x64'
    })+";resetIdentity();values['Detection method']='MSI upgrade code';values['Edition text']='(Pro)'")
    const patch=wizard(patchSetup+"draft().patchedVersion='2.2'")
    const installed=wizard(base+"removal().choice=1;draft().options['Success codes']='0, 42';Object.assign(ux.close,{on:true,scope:'Both',block:true,apps:[{name:'Editor',description:'Editor'}]})")
    assert.match(deployment(installed),/QuietUninstallStringFilePath\) -in @\('Editor.exe'\)/)
    const failure=deployment(installed).match(/\$failureCode = \$adtSession\.GetExitCode\(\)[\s\S]+?Close-ADTSession -ExitCode \$failureCode/)[0]
    const dword=wizard(base+String.raw`
      draft().stages[1].items.push({kind:'set',type:'DWord',key:'HKLM\\Software\\Contoso',name:'Ready',data:'4294967295'})
      useSuggestion()
    `)
    const x86=wizard(base+'draft().metadata='+JSON.stringify({
      ProductCode:product,UpgradeCode:upgrade,Publisher:'Contoso',Architecture:'x86'
    })+";resetIdentity();values['Detection method']='MSI upgrade code'")
    const related=wizard(base+'draft().metadata='+JSON.stringify({
      ProductCode:product,UpgradeCode:upgrade,Publisher:'Contoso'
    })+";resetIdentity();values['Detection method']='MSI upgrade code'")
    const update=wizard(base+'draft().metadata='+JSON.stringify({Version:'2.1',ProductCode:product}))
    const copy=wizard(base+String.raw`
      draft().method='copy';draft().destination='%PACKAGER_TEST_ROOT%\\files'
      draft().digest='${sha('sample')}'
      show(4)
    `)
    // Every dialog and action in one package, so the parameter check sees each toolkit command.
    const full=wizard(base+String.raw`
      Object.assign(ux.close,{on:true,scope:'Both',defer:true,block:true,apps:[{name:'Editor',description:'Editor'}]})
      Object.assign(ux.progress,{on:true,scope:'Both'});ux.notices.on=true;events.forEach(e=>e.on=true)
      values['Restart behaviour']='Managed by PSADT'
      draft().stages[1].items.push({kind:'folder',path:'C:\\Contoso'},{kind:'shortcut',path:'C:\\Contoso\\App.lnk',target:'C:\\Contoso\\App.exe'},
        {kind:'set',type:'String',key:'HKLM\\Software\\Contoso',name:'Ready',data:'1'})
      draft().stages[3].items.push({kind:'unset',key:'HKLM\\Software\\Contoso',name:'Ready'},{kind:'delete',path:'C:\\Contoso\\App.lnk'})
    `)
    assert.equal(full.issues.length,0,JSON.stringify(full.issues))
    const nsis=wizard(base+"removal().choice=1;removal().nsis='yes';Object.assign(ux.close,{on:true,scope:'Both',block:true,apps:[{name:'Editor',description:'Editor'}]})")
    const scripts=[family,patch,installed,nsis,dword,wizard(),x86,update,copy,full]
      .flatMap(s=>[s.detection,deployment(s)])
    const result=spawnSync(pwsh,['-NoProfile','-NonInteractive','-File','tests/lifecycle.ps1'],{
      input:JSON.stringify({
        module:text(template['PSAppDeployToolkit/PSAppDeployToolkit.psm1']),
        version:runWizard("readVersion('$installed')+' -ge [version]'+psLiteral(padVersion('1.2.3.0'))"),
        scripts,copy:copy.detection,installed:installed.detection,related:related.detection,product,failure,patch:runtime.installationLines(patch.settings).join('\n'),update:runtime.installationLines(update.settings).join('\n'),
        family:family.settings.removal.family.join('\n'),
        remove:runtime.removalLines(installed.settings.removal).join('\n'),
        nsis:runtime.removalLines(nsis.settings.removal).join('\n')
      }),encoding:'utf8'
    })
    assert.equal(result.status,0,result.stderr||result.stdout)
  })

test('installed app detection supports literal partial names without publisher or version',()=>{
  const setup=`addFiles([item('Reader.exe')])
    Object.assign(values,{'Name match':'Contains','Display name':'Reader [Pro]','Installed publisher':'','Version comparison':'Any version','Detection version':'333'})`
  const state=wizard(setup)
  assert.match(state.detection,/IndexOf\('Reader \[Pro\]',\[StringComparison\]::OrdinalIgnoreCase\)-ge 0\}\)\{'Detected'/)
  assert.doesNotMatch(state.detection,/DisplayVersion|Publisher|HKCU|\[version\]/)
  const strict=wizard(setup+";removal().choice=1;values['Installed publisher']='Vendor'")
  assert.match(strict.detection,/DisplayName -eq.*Publisher -eq'Vendor'/)
})

test('installed app detection accepts a version and architecture after the name',()=>{
  const setup=`addFiles([item('7z2603-x64.exe')])
    Object.assign(values,{Publisher:'Igor Pavlov',Version:'26.03','Display name':"7-Zip [x] O'Neil",'Installed publisher':'Igor Pavlov','Detection version':'26.03'})`
  const state=wizard(setup)
  assert.ok(state.detection.includes(String.raw`$_.DisplayName -match'^7-Zip \[x\] O''Neil(?:[\s-]+v?\d[\w.+-]*)?(?:\s*\(.*\))?$'-and$_.Publisher -eq'Igor Pavlov'`))
  assert.match(runWizard(setup+';detectionSummaryText()'),/Name with version: 7-Zip/)
  assert.match(runWizard(setup+";values['Display name']='7-Zip 26.03 (x64)';detectionReport()"),/includes the version/)
  assert.doesNotMatch(runWizard(setup+';detectionReport()'),/includes the version/)
  const exact=wizard(setup+";values['Name match']='Exact name'")
  assert.match(exact.detection,/DisplayName -eq'7-Zip/)
})

test('installed app detection matches the uninstall key from Installed app removal',()=>{
  const state=wizard(`addFiles([item('7z2603-x64.exe')])
    Object.assign(values,{Publisher:'Igor Pavlov',Version:'26.03','Display name':'7-Zip','Installed publisher':'Igor Pavlov','Detection version':'26.03'})
    Object.assign(removal(),{choice:1,key:'7-Zip'})`)
  assert.equal(state.issues.length,0,JSON.stringify(state.issues))
  assert.match(state.detection,/\|\?\{\$_\.PSChildName -eq'7-Zip'\}\)/)
  assert.doesNotMatch(state.detection,/DisplayName/)
})
test('an uninstall key needs no name or publisher for detection',()=>{
  const page=(publisher,key)=>runWizard(`addFiles([item('Setup.exe')])
    Object.assign(values,{Publisher:'${publisher}',Version:'1.5','Display name':'Setup'})
    Object.assign(removal(),{choice:1,key:'${key}'})
    ;({error:detectionError(),html:detection(),script:scriptText(),summary:detectionSummaryText()})`)
  for(const publisher of ['','GitHub']){
    const r=page(publisher,'GitHub Copilot')
    assert.equal(r.error,'')
    assert.match(r.script,/PSChildName -eq'GitHub Copilot'/)
    assert.match(r.html,/data-key="Uninstall key"[^>]*value="GitHub Copilot"/)
    assert.doesNotMatch(r.html,/data-key="(?:Display name|Installed publisher)"/)
    // The rule ignores the publisher. The summary must not claim otherwise.
    assert.match(r.html,/the uninstall key <b>GitHub Copilot<\/b> in the/)
    assert.doesNotMatch(r.summary,/GitHub(?! Copilot)/)
  }
  // Without a key both still identify the app.
  assert.match(page('','').error,/Enter the/)
  assert.match(page('GitHub','').html,/data-key="Display name"[\s\S]*data-key="Installed publisher"/)
})

test('detection explains version format and range separately',()=>{
  const error=version=>runWizard(base+`values['Detection version']='${version}';detectionError()`)
  assert.equal(error('333'),'')
  assert.match(error('2.x'),/Enter a version/)
  assert.doesNotMatch(error('2.x'),/214748/)
  assert.match(error('1.2147483648'),/2147483647/)
  assert.equal(error('5.2.1'),'')
})

test('detection versions compare as four parts on both sides',()=>{
  for(const comparison of ['Exact version','This version or newer']){
    const state=wizard(base+`Object.assign(values,{'Detection version':'2','Version comparison':'${comparison}'})`)
    const padded=`"$($_.DisplayVersion).0.0.0".Split('.')[0..3]-join'.'-as[version]`
    assert.ok(state.detection.includes(padded+(comparison==='Exact version'?'-eq':'-ge')+"'2.0.0.0'"))
  }
  problem(wizard(base+"values['Detection version']='1.2.3.4.5'"),4,/Enter a version/)
  const file=wizard(base+String.raw`Object.assign(values,{'Detection method':'File version','File path':'C:\\App\\app.exe'})`)
  assert.match(file.detection,/\.VersionInfo\.FileVersionRaw -ge'2\.1\.0\.0'/)
})

test('custom removal expands the quoted target in the deployment and settings',()=>{
  const setup=base+"removal().choice=4;files[0]='Editor Setup.msi';"
  problem(wizard(setup),3,/removal command/)
  const result=wizard(setup+"draft().uninstall.msi='msiexec /x {file} /qn'")
  const command='msiexec /x "Editor Setup.msi" /qn'
  assert.equal(result.settings.removal.command,command)
  assert(deployment(result).includes(command))
  assert(result.report.includes('Removal\t'+command))
})
const wingetFixture=name=>readFileSync(new URL('fixtures/winget/'+name,import.meta.url),'utf8')
const wingetPages=id=>({index:wingetFixture('index.v2.csv'),manifest:wingetFixture(id+'.installer.yaml')})
test('winget lookup matches packages by name and reads silent arguments from manifests',()=>{
  const {wingetRows,wingetCandidates,wingetManifest,wingetChoice,wingetManifestUrl}=new Function(read('winget.js')+
    '\nreturn {wingetRows,wingetCandidates,wingetManifest,wingetChoice,wingetManifestUrl}')()
  const rows=wingetRows(wingetFixture('index.v2.csv'))
  assert.deepEqual(rows[0],{id:'7zip.7zip',version:'26.06',name:'7-Zip'})
  const ids=(name,publisher,file)=>wingetCandidates(rows,{name,publisher,file}).map(r=>r.id)
  assert.equal(ids('SumatraPDF','Krzysztof Kowalczyk','SumatraPDF-3.6.1-64-install.exe')[0],'SumatraPDF.SumatraPDF')
  assert.equal(ids('7-Zip','Igor Pavlov','7z2606-x64.exe')[0],'7zip.7zip')
  assert.deepEqual(ids('Notepad++','Don HO don.h@free.fr','npp.8.9.9.1.Installer.x64.exe'),['Notepad++.Notepad++','ndd.Notepad--'])
  assert.deepEqual(ids('Microsoft Visual Studio Code','Microsoft Corporation','VSCodeSetup-x64.exe'),['Microsoft.VisualStudioCode'])
  const git=ids('Git','The Git Development Community','Git-2.56.1.2-64-bit.exe')
  // Microsoft.Git and a translated Git share the name. The package ID and publisher break the tie.
  assert.deepEqual(git.slice(0,2),['Git.Git','Microsoft.Git'])
  assert(!ids('Git','','Git-2.56.1.2-64-bit.exe').slice(0,2).includes('DuckStudio.ChineseGit'))
  assert(git.length>1&&git.length<=5)
  assert.equal(ids('','','Tools\\SumatraPDF-3.6.1-64-install.exe')[0],'SumatraPDF.SumatraPDF')
  assert.deepEqual(ids('Contoso Line of Business','Contoso','setup.exe'),[])
  assert.deepEqual(ids('','','7.exe'),[])
  // Generic installer names find nothing. A file name never matches by prefix.
  assert.deepEqual(ids('Contoso Line of Business','Contoso','Setup.exe'),[])
  assert.deepEqual(ids('','','Sumatra-3.6.1.exe'),[])
  assert.deepEqual(ids('','','Chrome-installer.exe'),['Google.Chrome'])
  assert.equal(ids('Zoom','Zoom Communications, Inc.','ZoomInstallerFull.exe')[0],'Zoom.Zoom')
  assert.equal(wingetManifestUrl('Notepad++.Notepad++','8.9.9.1'),
    'https://raw.githubusercontent.com/microsoft/winget-pkgs/master/manifests/n/Notepad%2B%2B/Notepad%2B%2B/8.9.9.1/Notepad%2B%2B.Notepad%2B%2B.installer.yaml')

  const pick=(name,file,system=true,arch='x64')=>wingetChoice(wingetManifest(wingetFixture(name+'.installer.yaml')),{file,arch,system})
  const sumatra='SumatraPDF.SumatraPDF'
  assert.deepEqual({...pick(sumatra,'SumatraPDF-3.6.1-64-install.exe')},
    {version:'3.6.1',args:'-s -allusers -install -with-preview',match:'file',name:'',publisher:'',key:'',scope:'machine',type:'exe'})
  assert.equal(pick(sumatra,'Tools\\sumatrapdf-3.6.1-64-INSTALL.exe',false).args,'-s -install -with-preview')
  const renamed=pick(sumatra,'Reader.exe',true,'ARM64')
  assert.equal(renamed.match,'name')
  assert.equal(renamed.args,'-s -allusers -install -with-preview')
  assert.equal(pick('7zip.7zip','7z2606-x64.exe').args,'/S')
  assert.equal(pick('7zip.7zip','7z2606-x64.exe').version,'26.06')
  // Nullsoft entries list no switches. winget supplies /S.
  assert.deepEqual({...pick('Notepad++.Notepad++','npp.8.9.9.1.Installer.x64.exe')},
    {version:'8.9.9.1',args:'/S',match:'file',name:'',publisher:'',key:'Notepad++',scope:'machine',type:'nullsoft'})
  // Claude installs per user only. Its product code is the uninstall key name.
  assert.deepEqual({...pick('Anthropic.Claude','Claude-be6e82c95ab7bafdada597dc61e8c231289b62a4.exe')},
    {version:'19.28495.1',args:'--silent',match:'file',name:'',publisher:'',key:'AnthropicClaude',scope:'user',type:'exe'})
  // The wizard writes ARM64, winget writes arm64.
  const arm=wingetManifest('Installers:\n- Architecture: x64\n  InstallerType: exe\n  ProductCode: x64\n- Architecture: arm64\n  InstallerType: exe\n  ProductCode: arm64')
  assert.equal(wingetChoice(arm,{file:'Reader.exe',arch:'ARM64',system:true}).key,'arm64')
  // Root switches apply to every installer.
  assert.equal(pick('Git.Git','Git-2.56.1.2-64-bit.exe').args,'/SP- /VERYSILENT /SUPPRESSMSGBOXES /NORESTART')

  const contoso=silent=>wingetChoice(wingetManifest([
    'PackageIdentifier: Contoso.App',"PackageVersion: '1.0'",'InstallerType: exe',
    'AppsAndFeaturesEntries:','  - DisplayName: Contoso App (x64)','    Publisher: Contoso Ltd',
    'Installers:','  - Architecture: x64','    InstallerUrl: https://example.com/dl/Contoso%20Setup.exe?arch=x64',
    ...silent,'  - Architecture: x64','    InstallerType: wix','    InstallerUrl: https://example.com/dl/Contoso.msi'
  ].join('\r\n')),{file:'Contoso Setup.exe',arch:'x64',system:true})
  assert.deepEqual({...contoso(['    InstallerSwitches:','      Silent: "/quiet"'])},
    {version:'1.0',args:'/quiet',match:'file',name:'Contoso App (x64)',publisher:'Contoso Ltd',key:'',scope:'',type:'exe'})
  // winget has no default for plain EXE installers.
  assert.equal(contoso([]).args,'')
  assert.equal(wingetChoice(wingetManifest('PackageVersion: 2\nInstallers:\n- InstallerType: zip\n  InstallerUrl: https://example.com/a.zip'),
    {file:'a.exe',arch:'x64',system:true}).args,'')
})
test('winget suggestion fills installation arguments and offers Installed app for removal',async()=>{
  assert(wizardPage.includes("default-src 'none'")&&wizardPage.includes("connect-src https://raw.githubusercontent.com https://stats.conditionalaccess.uk;"))
  assert(wizardSource.includes(read('winget.js')))
  const pages=wingetPages('SumatraPDF.SumatraPDF')
  const run=(body,installer='SumatraPDF-3.6.1-64-install.exe')=>runWizard(`
    const pages=${JSON.stringify(pages)},requests=[]
    let fail=false
    globalThis.fetch=async url=>{
      requests.push(url)
      if(fail)throw Error('offline')
      const found=!url.includes('/9.9/')
      return {ok:found,status:found?200:404,text:async()=>url.endsWith('.csv')?pages.index:pages.manifest}
    }
    clearSources()
    addFiles([item('${installer}')])
    selectTarget(0)
    values.Name='SumatraPDF'
    ;(async()=>{${body}})()`)
  const result=await run(`
    values.Version='9.9'
    page=2
    const idle=wingetField('Installation arguments')
    draft().args.exe='/mine'
    await wingetLookup()
    const filled=draft().args.exe,suggested=wingetField('Installation arguments')
    updateTarget('Installation arguments','/edited')
    const edited=wingetButton()[0]
    await wingetLookup()
    wingetAct()
    const undone=draft().args.exe,reset=wingetPanel()
    await wingetLookup()
    page=3
    const removalField=wingetField('Uninstallation arguments')
    wingetAct()
    return {idle,filled,suggested,edited,undone,reset,requests,removalField,choice:removal().choice}`)
  assert.match(result.idle,/data-key="Installation arguments"[\s\S]*aria-label="Ask WinGet for arguments"[^>]*>Ask WinGet<[\s\S]*id="winget"[^>]*><\/div>/)
  // One press fills the field. Undo returns the text that was there before the lookup.
  assert.equal(result.filled,'-s -allusers -install -with-preview')
  assert.match(result.suggested,/aria-label="Undo suggested arguments"[^>]*>Undo<[\s\S]*SumatraPDF\.SumatraPDF 3\.6\.1 on WinGet · file name matches/)
  assert.equal(result.edited,'Ask WinGet')
  assert.equal(result.undone,'/edited')
  assert.equal(result.reset,'')
  // The file's own version is tried first, then the index version. Later lookups reuse the index.
  assert.deepEqual([...result.requests].map(url=>url.split('/').slice(-2).join('/')).slice(0,5),[
    'main/index.v2.csv','9.9/SumatraPDF.SumatraPDF.installer.yaml','3.6.1/SumatraPDF.SumatraPDF.installer.yaml',
    '9.9/SumatraPDF.SumatraPDF.installer.yaml','3.6.1/SumatraPDF.SumatraPDF.installer.yaml'])
  assert.equal(result.requests.length,7)
  assert.match(result.removalField,/data-key="Uninstallation arguments"[\s\S]*>Use Installed app<[\s\S]*WinGet removes this app with the uninstaller it registers in Windows\. Installed app does the same\./)
  assert.equal(result.choice,1)

  const claude=await runWizard(`
    const pages=${JSON.stringify(wingetPages('Anthropic.Claude'))}
    globalThis.fetch=async url=>({ok:true,status:200,text:async()=>url.endsWith('.csv')?pages.index:pages.manifest})
    clearSources()
    addFiles([item('Claude-be6e82c95ab7bafdada597dc61e8c231289b62a4.exe')])
    selectTarget(0)
    values.Name='Claude'
    values.Publisher='Anthropic, PBC'
    ;(async()=>{
      page=2
      await wingetLookup()
      const system=wingetScopeNote()
      wingetUseUser()
      const changed=$('main').innerHTML
      const user=wingetScopeNote()+values['Install behaviour']+values['Installation scope']
      page=3
      wingetAct()
      return {system,changed,user,args:draft().args.exe,choice:removal().choice,key:removal().key,command:removeCommand()}
    })()`)
  assert.equal(claude.args,'--silent')
  assert.match(claude.system,/WinGet lists Anthropic\.Claude as a user install\. You have it set to System in Package Information<\/span><button [^>]*onclick="wingetUseUser\(\)">Change</)
  assert.match(claude.changed,/ux-success"[\s\S]*Package type changed to user install/)
  assert.equal(claude.user,'UserUser only')
  assert.equal(claude.choice,1)
  assert.equal(claude.key,'AnthropicClaude')
  assert.match(claude.command,/PSChildName -eq 'AnthropicClaude' -and \$_\.PSPath -like '\*Registry::HKEY_CURRENT_USER/)
  assert.match(claude.command,/\n\$removed = Uninstall-ADTApplication /)

  const missing=await run(`
    values.Name='Contoso Line of Business'
    page=2
    await wingetLookup()
    const none=wingetPanel()
    fail=true
    values.Name='SumatraPDF'
    await wingetLookup()
    return {none,failed:wingetPanel(),requests:requests.length}`,'Setup.exe')
  assert.match(missing.none,/^No WinGet package matches Contoso Line of Business\. Check the vendor’s documentation for silent arguments\.$/)
  assert.match(missing.failed,/The WinGet lookup failed\. Check your connection and try again\./)
  assert.equal(missing.requests,2)
})
const installerFixture=(type,extra)=>exeFixture(template['Invoke-AppDeployToolkit.exe'],type,extra)
const scanWorker=()=>new Function('self',getBlock('msiWorker')+'\nreturn {exeScan,exeMetadata,msiMetadata}')({})
const reader=b=>(offset,n)=>new DataView(b.buffer,b.byteOffset+offset,Math.max(0,Math.min(n,b.length-offset)))
const wide=s=>[...s].map(c=>c+'\0').join('')
test('file scan names the installer type from its structure',()=>{
  const {exeScan}=scanWorker()
  for(const type of ['','inno','nullsoft','burn']){
    const b=installerFixture(type)
    assert.equal(exeScan(b.length,reader(b)).type,type)
  }
  // A bundled installer's marker inside the payload says nothing about the outer file.
  const bundled=installerFixture('','\0'.repeat(600)+'\xef\xbe\xad\xdeNullsoftInst\0rDlPtS\0.wixburn')
  assert.equal(exeScan(bundled.length,reader(bundled)).type,'')
  assert.throws(()=>exeScan(4,reader(Buffer.from('text'))))
})
test('file scan lists readable switches and skips random bytes',()=>{
  const {exeScan}=scanWorker()
  const known=new Set(exeScan(installerFixture('').length,reader(installerFixture(''))).found)
  const scan=extra=>{const b=installerFixture('',extra);return [...exeScan(b.length,reader(b)).found].filter(x=>!known.has(x))}
  assert.deepEqual(scan('\0--channel\0--silent\0\x01'+wide('/InstallPath=')+'\x01\0Usage: app [-quiet] [--log-file=<path>]\r\n  /norestart  Skip the restart\r\n\0'),
    ['--silent','/InstallPath=','-quiet','/norestart','--channel','--log-file='])
  assert.deepEqual(scan('\0--Silent\0--silent\0'),['--Silent'])
  // Compressed data taken from real installers, beside short and mixed-case switches that are real.
  assert.deepEqual(scan('\0-JQ3j\0-kA=\0/z3JM\0-ZTRXfk\0/HSyW\0/T_H\0/log\0--exe\0/AllUsers\0/WantShortcut=\0-print-to\0/NOICONS\0'),
    ['/log','/AllUsers','/WantShortcut=','--exe','-print-to','/NOICONS'])
  assert.deepEqual(scan('\xff/quiet\xfe\0/a\0a/silent\0https://x/install\0'),[])
  // A switch across two blocks appears once and whole.
  const size=installerFixture('').length,block=8*1024*1024
  for(const shift of [1,3,8,9])assert.deepEqual(scan('\0'.repeat(block-size-shift)+wide('--silent')+'\0\0'),['--silent'])
})
const msiTablesFixture=()=>msiTables({
  Property:[['ProductName','INSTALLLEVEL','ALLUSERS','WELCOME','WIX_IS_NET_INSTALLED','SecureCustomProperties','OLDFOUND','AI_THEME','ARPNOMODIFY','REBOOT','FOLDERNAME'],
    ['Editor','3','1','Hello "you"','1','LICENSEKEY;OLDFOUND;SERVER','x','dark','1','Force','[AppDataFolder]x']],
  Feature:[['Main','Extra','Off'],['','Main',''],['Editor','Viewer tools',''],['','',''],[1,2,3],[1,4,0],['','',''],[0,0,0]],
  Upgrade:[['{A}'],[''],[''],[''],[1n],[''],['OLDFOUND']],
  Directory:[['TARGETDIR','INSTALLDIR','dirAbc'],['','TARGETDIR','INSTALLDIR'],['SourceDir','Editor','bin']]
})
test('file scan reads MSI features and public properties',()=>{
  const {msiMetadata}=scanWorker(),b=msiTablesFixture()
  assert.deepEqual(msiMetadata(b.length,reader(b)),{Name:'Editor'})
  assert.deepEqual(msiMetadata(b.length,reader(b),true),{
    features:[{name:'Main',title:'Editor',on:true},{name:'Extra',title:'Viewer tools',on:false},{name:'Off',title:'',on:false}],
    properties:[{name:'INSTALLLEVEL',value:'3'},{name:'ALLUSERS',value:'1'},{name:'WELCOME',value:'Hello "you"'},{name:'FOLDERNAME',value:''},
      {name:'LICENSEKEY',value:''},{name:'SERVER',value:''},{name:'INSTALLDIR',value:''}]
  })
  // Tables are optional in an MSI.
  const plain=msiFixture()
  assert.deepEqual(msiMetadata(plain.length,reader(plain),true),{features:[],properties:[]})
})
const scanPage=(name,result,body,pages=null)=>runWizard(`
  const pages=${JSON.stringify(pages)},requests=[]
  globalThis.fetch=async url=>{
    requests.push(url)
    if(!pages)throw Error('offline')
    return {ok:true,status:200,text:async()=>url.endsWith('.csv')?pages.index:pages.manifest}
  }
  let result=${JSON.stringify(result)}
  const posted=[]
  let pendingScan
  globalThis.URL={createObjectURL:()=>'',revokeObjectURL(){}}
  globalThis.Worker=class{
    postMessage(data){
      posted.push(data.scan?data.file.name+' scan':data.type)
      if(!data.scan)return
      const reply=()=>this.onmessage({data:result})
      if(pendingScan)pendingScan.reply=reply
      else Promise.resolve().then(reply)
    }
    terminate(){}
  }
  clearSources()
  addFiles([item('${name}')])
  selectTarget(0)
  metadataWorker=null
  page=2
  $('#removeMethod').focus=()=>{}
  const args=()=>draft().args[method()]||''
  const tick=label=>{const i=scanList().findIndex(x=>x.label===label);scanToggle(i,!scanChecked(scanList()[i]));return args()}
  function deferScan(){
    pendingScan={}
    return ()=>{
      const {reply}=pendingScan
      pendingScan=null
      reply()
    }
  }
  function deferManifest(){
    const response=Promise.withResolvers()
    const manifest=pages.manifest
    pages.manifest=response.promise
    return ()=>response.resolve(manifest)
  }
  const settle=()=>new Promise(done=>setTimeout(done))
  ;(async()=>{${body}})()`)
test('scanning an EXE fills an empty field for a known type and keeps typed arguments',async()=>{
  const found={type:'inno',found:['/DIR=','/ALLUSERS','/verysilent']}
  const r=await scanPage('Setup.exe',found,`
    const idle=installation()
    scanFile()
    const busy=scanStatus()
    await settle()
    const filled=args(),html=scanPanel()
    const off=tick('/SP- /VERYSILENT /SUPPRESSMSGBOXES /NORESTART')
    updateTarget('Installation arguments','/LOG="C:\\\\My  Logs\\\\a.txt"')
    const added=[tick('/ALLUSERS'),tick('/DIR=')]
    updateTarget('Installation arguments',args()+'"C:\\\\My App" /x')
    const checked=scanChecked(scanList().find(x=>x.label==='/DIR='))
    const removed=tick('/DIR=')
    scanFile()
    await settle()
    return {idle,busy,filled,html,off,added,checked,removed,kept:args(),posted}`)
  assert.match(r.idle,/id="scanFile"[^>]*>Scan Local File<\/button><button [^>]*id="wingetAct"[^>]*>Ask WinGet<[\s\S]*id="scanStatus"[^>]*><\/div><div id="winget"[^>]*><\/div>/)
  assert.equal(r.busy,'Scanning Setup.exe')
  assert.equal(r.filled,'/SP- /VERYSILENT /SUPPRESSMSGBOXES /NORESTART')
  assert.match(r.html,/<legend>Inno Setup silent arguments<[\s\S]*checked[\s\S]*<legend>Arguments found in the file</)
  // The standard arguments already cover this one.
  assert.doesNotMatch(r.html,/\/verysilent/)
  assert.equal(r.off,'')
  assert.deepEqual([...r.added],['/LOG="C:\\My  Logs\\a.txt" /ALLUSERS','/LOG="C:\\My  Logs\\a.txt" /ALLUSERS /DIR='])
  assert.equal(r.checked,true)
  assert.equal(r.removed,'/LOG="C:\\My  Logs\\a.txt" /ALLUSERS /x')
  assert.equal(r.kept,r.removed)
  assert.deepEqual([...r.posted],['exe','Setup.exe scan','Setup.exe scan'])
})
test('found switches are never filled in, and empty or failed scans say what to do',async()=>{
  const r=await scanPage('Setup.exe',{type:'',found:['--silent']},`
    scanFile()
    await settle()
    const found=[args(),scanStatus()]
    result={type:'',found:[]}
    scanFile()
    await settle()
    const none=scanStatus()
    result={}
    scanFile()
    await settle()
    return {found,none,failed:scanStatus()}`)
  assert.equal(r.found[0],'')
  assert.match(r.found[1],/bundled components\. Test/)
  assert.match(r.none,/^No arguments found in Setup\.exe\. Select Ask WinGet or check the vendor’s documentation\.$/)
  assert.match(r.failed,/role="alert"[\s\S]*The scan failed\. Replace the file in Source files, then scan again\./)
})
test('MSI features keep ADDLOCAL complete and properties pass validation',async()=>{
  const {msiMetadata}=scanWorker(),b=msiTablesFixture()
  const r=await scanPage('Editor.msi',msiMetadata(b.length,reader(b),true),`
    const html=installation()
    scanFile()
    await settle()
    const steps=[args(),tick('Extra'),tick('Main'),tick('Main'),tick('Extra')]
    updateTarget('Installation arguments','ADDLOCAL=ALL')
    steps.push(tick('Off'))
    updateTarget('Installation arguments','ADDLOCAL="Main,Custom"')
    steps.push(tick('Extra'))
    updateTarget('Installation arguments','ADDLOCAL=Main')
    const last=scanLocked(scanList()[0])
    updateTarget('Installation arguments','')
    steps.push(tick('WELCOME'),msiSwitchError(args()))
    return {html,steps,last,panel:scanPanel()}`)
  assert.match(r.html,/<details[^>]*id="installOptions"[\s\S]*id="scanFile"/)
  assert.deepEqual([...r.steps],['','ADDLOCAL=Main,Extra','ADDLOCAL=Extra','ADDLOCAL=Main,Extra','','ADDLOCAL=Main,Extra','ADDLOCAL=Main,Extra,Custom',
    'WELCOME="Hello ""you"""',''])
  // An empty ADDLOCAL would install the defaults again.
  assert.equal(r.last,true)
  assert.match(r.panel,/<legend>Features<[\s\S]*Viewer tools[\s\S]*<legend>Properties<[\s\S]*LICENSEKEY[\s\S]*Value required/)
})
test('Uninstallation scans the chosen uninstaller and never fills in install arguments',async()=>{
  const body=setup=>`
    draft().args.exe='/keep'
    ${setup}
    show(3)
    scanFile()
    await settle()
    const filled=removal().args[2]||'',status=scanStatus(),html=scanPanel()
    return {filled,status,html,ticked:scanList().some(x=>x.label==='--uninstall')?(tick('--uninstall'),removal().args[2]):'',install:draft().args.exe,posted:posted.at(-1)}`
  const inno=await scanPage('Setup.exe',{type:'inno',found:['--silent','--uninstall']},body(''))
  assert.equal(inno.filled,'')
  assert.equal(inno.status,'Inno Setup installs a separate uninstaller. Set Uninstall method to Installed app to run it.')
  // Removal terms lead the list here.
  assert.match(inno.html,/^<fieldset><legend>Arguments found in the file<[\s\S]*--uninstall[\s\S]*--silent/)
  assert.equal(inno.ticked,'--uninstall')
  assert.equal(inno.install,'/keep')
  const nsis=await scanPage('Setup.exe',{type:'nullsoft',found:[]},body(''))
  assert.equal(nsis.filled,'')
  const burn=await scanPage('Setup.exe',{type:'burn',found:[]},body(''))
  assert.equal(burn.filled,'/uninstall /quiet /norestart')
  const own=await scanPage('Setup.exe',{type:'nullsoft',found:[]},body("addFiles([item('uninst.exe')]);removal().files[2]=1"))
  assert.equal(own.filled,'/S')
  assert.equal(own.posted,'uninst.exe scan')
  const none=await scanPage('Setup.exe',{type:'',found:[]},"removal().files[2]=null;show(3);const html=$('main').innerHTML;scanFile();return {html,posted}")
  assert.match(none.html,/id="scanFile"[^>]* disabled/)
  assert.deepEqual([...none.posted],['exe'])
})
test('Uninstallation lists MSI properties without the install features',async()=>{
  const {msiMetadata}=scanWorker(),b=msiTablesFixture()
  const r=await scanPage('Editor.msi',msiMetadata(b.length,reader(b),true),`
    show(3)
    scanFile()
    await settle()
    show(3)
    const html=$('main').innerHTML
    tick('LICENSEKEY')
    return {html,remove:draft().removeArgs,install:draft().args.msi||''}`)
  assert.match(r.html,/id="removeOptions" open[\s\S]*id="scanFile"[\s\S]*<legend>Properties</)
  assert.doesNotMatch(r.html,/<legend>Features</)
  assert.equal(r.remove,'LICENSEKEY=')
  assert.equal(r.install,'')
})
test('a scan checks WinGet for a user install and stays silent otherwise',async()=>{
  const index=wingetFixture('index.v2.csv'),manifest=wingetFixture('Anthropic.Claude.installer.yaml')
  const body=(where,setup='')=>`
    values.Name='Claude'
    values.Publisher='Anthropic, PBC'
    ${setup}
    show(${where})
    scanFile()
    const during=wingetPanel()
    await settle()
    await settle()
    return {during,panel:wingetPanel(),button:wingetButton()[0],args:args(),requests:requests.length}`
  const found={type:'',found:[]},note=/WinGet lists Anthropic\.Claude as a user install\.[\s\S]*>Change</
  for(const where of [2,3]){
    const r=await scanPage('Claude Setup.exe',found,body(where),{index,manifest})
    assert.equal(r.during,'')
    assert.match(r.panel,note)
    // The lookup leaves the field and the WinGet button alone.
    assert.equal(r.button,'Ask WinGet')
    assert.equal(r.args,'')
    assert.equal(r.requests,2)
  }
  assert.equal((await scanPage('Claude Setup.exe',found,body(2,"values['Install behaviour']='User'"),{index,manifest})).panel,'')
  assert.equal((await scanPage('Claude Setup.exe',found,body(2),{index,manifest:manifest.replaceAll('Scope: user','Scope: machine')})).panel,'')
  assert.equal((await scanPage('Claude Setup.exe',found,body(2))).panel,'')
  // WinGet can answer first. The notice waits for the scan, even if the page is drawn again.
  const slow=await scanPage('Claude Setup.exe',found,`
    const complete=deferScan()
    values.Name='Claude'
    show(2)
    scanFile()
    await settle()
    await settle()
    show(2)
    const during=[scanStatus(),wingetPanel(),requests.length]
    complete()
    return {during,after:$('#winget').innerHTML}`,{index,manifest})
  assert.deepEqual([...slow.during],['Scanning Claude Setup.exe','',2])
  assert.match(slow.after,note)
  const msi='PackageVersion: 1.0\nInstallers:\n- Architecture: x64\n  InstallerType: wix\n  Scope: user\n  InstallerUrl: https://example.com/Claude.msi\n'
  assert.match((await scanPage('Claude.msi',{features:[],properties:[]},body(2),{index,manifest:msi})).panel,note)
})
test('explicit WinGet arguments beat scan defaults in either order and Undo restores the original field',async()=>{
  const pages=wingetPages('SumatraPDF.SumatraPDF')
  for(const timing of ['scan first','lookup first','undo first','clear','switch']){
    const r=await scanPage('SumatraPDF-3.6.1-64-install.exe',{type:'inno',found:[]},`
      values.Name='SumatraPDF'
      const complete=deferScan(),manifestDone=deferManifest()
      scanFile()
      const lookup=wingetLookup()
      const timing='${timing}'
      if(timing==='clear'){
        updateTarget('Installation arguments','/manual')
        updateTarget('Installation arguments','')
      }
      if(timing==='switch'){
        addFiles([item('other.exe')])
        selectTarget(1)
        selectTarget(0)
      }
      if(timing==='scan first')complete()
      manifestDone()
      await lookup
      if(timing==='undo first')wingetAct()
      if(timing!=='scan first')complete()
      const applied=args()
      if(wingetButton()[0]==='Undo')wingetAct()
      return {applied,after:args(),list:scanList().length,panel:wingetPanel()}`,pages)
    assert.equal(r.applied,['scan first','lookup first'].includes(timing)?'-s -allusers -install -with-preview':'',timing)
    assert.equal(r.after,'',timing)
    assert.ok(r.list)
    if(['clear','switch'].includes(timing))assert.match(r.panel,/-allusers/)
  }
})
test('a delayed WinGet reply preserves a cleared field after navigation and supports manual use and Undo',async()=>{
  const pages=wingetPages('SumatraPDF.SumatraPDF')
  const r=await scanPage('SumatraPDF.exe',{type:'inno',found:[]},`
    values.Name='SumatraPDF'
    const scanDone=deferScan(),manifestDone=deferManifest()
    scanFile()
    const lookup=wingetLookup()
    scanDone()
    const scannedArgs=args()
    updateTarget('Installation arguments','')
    show(4)
    manifestDone()
    await lookup
    show(2)
    const cleared=args(),before=requests.length
    useWingetArguments()
    const applied=args()
    wingetAct()
    return {scannedArgs,cleared,applied,afterUndo:args(),extraRequests:requests.length-before}`,pages)
  assert.equal(r.scannedArgs,'/SP- /VERYSILENT /SUPPRESSMSGBOXES /NORESTART')
  assert.equal(r.cleared,'')
  assert.equal(r.applied,'-s -allusers -install -with-preview')
  assert.equal(r.afterUndo,'')
  assert.equal(r.extraRequests,0)
})
test('clearing arguments during a local scan keeps the field empty on either step',async()=>{
  for(const step of [2,3]){
    const r=await scanPage('Setup.exe',{type:'burn',found:[]},`
      show(${step})
      scanFile()
      updateTarget(scanKey(),'/manual')
      updateTarget(scanKey(),'')
      await settle()
      return [scanArgs(),scanList()[0].standard]`)
    assert.deepEqual([...r],['',true])
  }
})
test('pending WinGet matches stay with the original installer across target switches',async()=>{
  const pages={index:wingetFixture('index.v2.csv'),claude:wingetFixture('Anthropic.Claude.installer.yaml'),
    sumatra:wingetFixture('SumatraPDF.SumatraPDF.installer.yaml')}
  for(const lookup of ['wingetLookup()','scanFile()']){
    const result=await scanPage('SumatraPDF.exe',{type:'',found:[]},`
      globalThis.fetch=async url=>({ok:true,text:async()=>url.endsWith('.csv')?pages.index:url.includes('Anthropic')?pages.claude:pages.sumatra})
      addFiles([item('Claude.exe')])
      values.Name='SumatraPDF'
      const pending=${lookup}
      selectTarget(1)
      await pending
      await settle()
      selectTarget(0)
      scanFile()
      await settle()
      return [wingetPanel(),removeCommand(),args()]`,pages)
    assert.doesNotMatch(result.join(' '),/Claude/)
    assert.equal(result[2],'')
  }
})
test('Burn removal uses a verified uninstall key in either completion order and respects manual arguments',async()=>{
  const pages=wingetPages('Anthropic.Claude')
  for(const order of ['scan first','lookup first','manual']){
    const r=await scanPage('Claude.exe',{type:'burn',found:[]},`
      values.Name='Claude'
      const complete=deferScan()
      show(3)
      scanFile()
      if('${order}'==='lookup first')await settle()
      complete()
      if('${order}'==='manual')updateTarget('Uninstallation arguments','/mine')
      await settle()
      return [removal().choice,removal().key,removal().args[2]||'']`,pages)
    assert.deepEqual([...r],order==='manual'?[2,undefined,'/mine']:[1,'AnthropicClaude',''],order)
  }
})
test('cached WinGet arguments remain available after navigation and Undo restores later edits',async()=>{
  const pages=wingetPages('SumatraPDF.SumatraPDF')
  const r=await scanPage('SumatraPDF.exe',{},`
    values.Name='SumatraPDF'
    const lookup=wingetLookup()
    show(4)
    await lookup
    show(2)
    const html=wingetPanel(),before=requests.length
    updateTarget('Installation arguments','/mine')
    if(html.includes('Use arguments'))useWingetArguments()
    const applied=args()
    if(wingetButton()[0]==='Undo')wingetAct()
    return [applied,args(),requests.length-before]`,pages)
  assert.deepEqual([...r],['-s -allusers -install -with-preview','/mine',0])
})
test('a new scan cannot apply a stale uninstall key after switching away and back',async()=>{
  const pages=wingetPages('Anthropic.Claude')
  const r=await scanPage('Claude.exe',{type:'',found:[]},`
    addFiles([item('other.exe')])
    values.Name='Claude'
    const complete=deferScan()
    const pending=wingetLookup()
    selectTarget(1)
    selectTarget(0)
    await pending
    globalThis.fetch=async()=>{throw Error('offline')}
    scanFile()
    complete()
    await settle()
    return [removal().choice,removeCommand(),wingetPanel()]`,pages)
  assert.equal(r[0],2)
  assert.doesNotMatch(r[1],/AnthropicClaude/)
  assert.match(r[2],/--silent/)
})
test('a late WinGet reply cannot overwrite typed arguments, a cleared field or a new target',async()=>{
  const pages=wingetPages('SumatraPDF.SumatraPDF')
  for(const edit of ["updateTarget('Installation arguments','/manual')","updateTarget('Installation arguments','/manual');updateTarget('Installation arguments','')","addFiles([item('other.exe')]);selectTarget(1)"]){
    const r=await scanPage('SumatraPDF-3.6.1-64-install.exe',{},`
      values.Name='SumatraPDF'
      show(2)
      const finish=deferManifest()
      const lookup=wingetLookup()
      await settle()
      ${edit}
      const before=args()
      finish()
      await lookup
      return {before,after:args(),panel:wingetPanel()}`,pages)
    assert.equal(r.after,r.before)
    if(edit.startsWith('update'))assert.match(r.panel,/-allusers/)
    else assert.equal(r.panel,'')
  }
})
test('an uninstall key from WinGet makes Installed app the default removal method',async()=>{
  const index=wingetFixture('index.v2.csv'),manifest=wingetFixture('Anthropic.Claude.installer.yaml')
  const run=(setup,then='',pages={index,manifest})=>scanPage('Claude Setup.exe',{type:'',found:[]},`
    values.Name='Claude'
    values.Publisher='Anthropic, PBC'
    ${setup}
    scanFile()
    await settle()
    await settle()
    ${then}
    const r=removal()
    return {choice:r.choice,key:r.key||'',error:removalError(),command:removeCommand(),args:r.args[2]||''}`,pages)
  const byScan=await run('show(2)')
  assert.equal(byScan.choice,1)
  assert.equal(byScan.key,'AnthropicClaude')
  assert.equal(byScan.error,'')
  assert.match(byScan.command,/PSChildName -eq 'AnthropicClaude'/)
  assert.equal((await run('show(3)')).choice,1)
  // Ask WinGet makes the same choice.
  assert.equal((await run('show(2);scanStates.set(sourceFiles[0],{step:"busy"});await wingetLookup();scanStates.delete(sourceFiles[0])')).choice,1)
  // The user's own choice always wins.
  assert.equal((await run("show(3);changeTarget({id:'removeMethod',value:'4'})")).choice,4)
  assert.equal((await run("show(3);changeTarget({id:'removeMethod',value:'2'})")).choice,2)
  const typed=await run("show(3);updateTarget('Uninstallation arguments','--uninstall')")
  assert.deepEqual([typed.choice,typed.args],[2,'--uninstall'])
  assert.equal((await run('show(2)',"show(3);changeTarget({id:'removeMethod',value:'2'});scanFile();await settle();await settle()")).choice,2)
  assert.equal((await run('show(2)',"updateTarget('Uninstall key','Mine');scanFile();await settle();await settle()")).key,'Mine')
  // No key, a doubtful match and an unreachable WinGet keep the previous default.
  assert.equal((await run('show(2)','',{index,manifest:manifest.replace(/ProductCode: .*/g,'')})).choice,2)
  assert.equal((await run("show(2);values.Name='Store Installer'",'',{index:index.replaceAll('Anthropic.Claude','Acme.Claude'),manifest})).choice,2)
  assert.equal((await run("show(2);values.Publisher=''",'',{index:index+'\n"Other.Claude","1.0","Claude"\n',manifest})).choice,2)
  assert.equal((await run('show(2)','',null)).choice,2)
  // Choosing a package confirms it. A package without a key takes the default back.
  const picked=await run('show(2);await wingetLookup()',`
    pages.manifest=pages.manifest.replace(/ProductCode: .*/g,'')
    await wingetLookup(0)`)
  assert.deepEqual([picked.choice,picked.key],[2,''])
  const msi=await scanPage('Claude.msi',{features:[],properties:[]},"values.Name='Claude';show(2);scanFile();await settle();await settle();return removal().choice",{index,
    manifest:'PackageVersion: 1.0\nInstallers:\n- Architecture: x64\n  InstallerType: wix\n  ProductCode: abc\n  InstallerUrl: https://example.com/Claude.msi\n'})
  assert.equal(msi,0)
})
test('NSIS apps without a silent uninstaller get /S and other installers do not',async()=>{
  const exe=metadata=>wizard(`addFiles([item('Editor.exe')])
    Object.assign(values,{Name:'Editor',Publisher:'Contoso',Version:'2.1','Display name':'Editor'})
    draft().metadata=${JSON.stringify(metadata)}
    removal().choice=1`)
  const nsis=deployment(exe({Installer:'nullsoft'}))
  assert.match(nsis,/\$removed = if \(\$app\.WindowsInstaller -or \$app\.QuietUninstallStringFilePath\) \{ [^{}]+ \} else \{ [^{}]+ -AdditionalArgumentList '\/S' \}/)
  for(const metadata of [{},{Installer:'inno'},{Installer:'burn'}]){
    const script=deployment(exe(metadata))
    assert.doesNotMatch(script,/AdditionalArgumentList '\/S'/)
    assert.match(script,/No silent uninstaller found/)
  }
  // WinGet names the type when the file is wrapped in another archive. A key the user enters belongs to another app.
  const index=wingetFixture('index.v2.csv'),manifest=wingetFixture('Notepad++.Notepad++.installer.yaml')
  const r=await scanPage('npp.exe',{type:'',found:[]},`
    values.Name='Notepad++'
    show(2)
    scanFile()
    await settle()
    await settle()
    page=3
    const found=[removal().key,removeCommand(),removalPreview()]
    updateTarget('Uninstall key','Other')
    return {found,edited:removeCommand()}`,{index,manifest})
  assert.equal(r.found[0],'Notepad++')
  assert.match(r.found[1],/AdditionalArgumentList '\/S'/)
  assert.match(r.found[2],/EZADT adds \/S if the app registers no silent uninstaller\./)
  assert.doesNotMatch(r.edited,/AdditionalArgumentList/)
})

// Saved projects, one fixture file per format number. Never edit or replace a saved file.
// When saved settings change, raise projectFormat in project.js, then run these tests once with SAVE_PROJECTS=1.
const plain=x=>JSON.parse(JSON.stringify(x))
const projectFormat=+wizardSource.match(/^const projectFormat=(\d+)$/m)?.[1]||1
const projectFile=n=>new URL('./fixtures/projects/'+n+'.json',import.meta.url)
const identified="Object.assign(values,{Name:'Editor',Publisher:'Contoso',Version:'2.1','Display name':'Editor'});"
const projectCases={
  msi:{files:['Editor.msi','Corp.mst','conf/app.ini'],setup:identified+String.raw`
    draft().metadata={Name:'Editor',Publisher:'Contoso',Version:'2.1',Architecture:'x64',ProductCode:'${product}',UpgradeCode:'${upgrade}'}
    resetIdentity()
    values['Detection method']='MSI upgrade code'
    values['Edition text']='(Pro)'
    draft().transform=1
    draft().args.msi='ALLUSERS=1'
    draft().stages[1].items.push({kind:'copy',command:'',destination:'%ProgramData%\\Editor',path:'',target:'',key:'',name:'',type:'',data:'',source:2})
  `},
  exe:{files:['Setup.exe'],setup:identified+String.raw`
    draft().args.exe='/S'
    Object.assign(removal(),{choice:1,key:'Editor',source:'user',args:{}})
    draft().options['Retry codes']='1618, 42'
    Object.assign(ux.close,{on:true,scope:'Both',defer:true,apps:[{name:'Editor',description:'Editor'}]})
    Object.assign(ux.brand,{on:true,style:'Classic',org:'Contoso'})
    ux.notices.on=true
    events[1].message='{AppName} is installed.'
    values['Restart behaviour']='Managed by PSADT'
  `},
  ps1:{files:['Install.ps1','Remove.ps1'],setup:String.raw`
    selectTarget(0)
    ${identified}
    Object.assign(draft().ps,{architecture:'32-bit',policy:'Bypass'})
    Object.assign(removal(),{choice:3,architecture:'64-bit',policy:'Inherit'})
    removal().files[3]=1
    values['Detection method']='Custom PowerShell'
    values['Custom script']="Write-Output 'Installed'\nexit 0"
  `},
  copy:{files:['policy.xml'],setup:String.raw`
    selectTarget(0)
    ${identified}
    draft().destination='%ProgramData%\\Contoso'
    values['File check']='File exists'
    syncSuggestedRule()
  `},
  custom:{files:['Tool.exe','Remove.cmd'],setup:String.raw`
    selectTarget(0)
    ${identified}
    draft().method='custom'
    resetIdentity()
    draft().custom='{file} /quiet'
    draft().uninstall.custom='Remove.cmd'
    values['Install behaviour']='User'
    values['Installation scope']='User only'
    draft().stages[1].items.push({kind:'set',command:'',destination:'',path:'',target:'',type:'DWord',key:'HKCU\\Software\\Contoso',name:'Ready',data:'1'})
    useSuggestion()
  `}
}
const itemList=files=>'['+files.map(f=>'item('+JSON.stringify(f)+')').join(',')+']'
// A file's position in the list can change, so compare actions by path.
const packaged=`({issues:downloadIssues(),settings:{...deploymentOptions(),stages:deploymentOptions().stages.map(s=>s.map(({source,...a})=>a))},detection:scriptText(),intune:intuneSettings(),project:projectSettings()})`
const saveCase=({files,setup})=>plain(runWizard(`addFiles(${itemList(files)});${setup};syncTarget();${packaged}`))
const savedLabels=()=>plain(runWizard('({methods,scopes,restartOptions,applyOptions,events:events.map(e=>e.label)})'))
// Open a project through the same reader callback as a real ZIP. later edits stand in for a future release.
function reopen({files,project},{setup='',later=s=>s}={}){
  return plain(runWizard(`${setup}
    packagingWorker=()=>({terminate(){},postMessage(){}})
    $('#replaceTarget').focus=()=>{}
    openProject({name:'Project.zip'})
    projectReader.onmessage({data:${JSON.stringify({project}).slice(0,-1)},items:${itemList(files.toReversed())}}})
    ;({tone:sourceTone,message:sourceMessage,count:active.length,...(active.length?${packaged}:{})})`,later))
}
const formatFile=projectFile(projectFormat)
if(process.env.SAVE_PROJECTS&&!existsSync(formatFile)){
  mkdirSync(new URL('.',formatFile),{recursive:true})
  writeFileSync(formatFile,JSON.stringify({labels:savedLabels(),
    projects:Object.entries(projectCases).map(([name,c])=>({name,files:c.files,project:saveCase(c).project}))},null,2)+'\n')
}
const savedProjects=n=>JSON.parse(readFileSync(projectFile(n),'utf8'))
const shape=x=>Array.isArray(x)?x.map(shape):x&&typeof x==='object'?Object.fromEntries(Object.entries(x).map(([k,v])=>[k,shape(v)])):null

test('a reopened project builds the same package',()=>{
  for(const [name,c] of Object.entries(projectCases)){
    const before=saveCase(c)
    assert.deepEqual(before.issues,[],name)
    const {tone,message,count,...after}=reopen({files:c.files,project:before.project})
    assert.equal(tone,'info',name+': '+message)
    assert.equal(count,c.files.length)
    assert.deepEqual(after,before,name)
  }
})
test('projects saved in every earlier format still open and save in the current format',()=>{
  for(let n=1;n<=projectFormat;n++)for(const saved of savedProjects(n).projects){
    const state=reopen(saved)
    assert.equal(state.tone,'info','format '+n+' '+saved.name+': '+state.message)
    assert.deepEqual(state.issues,[],saved.name)
    assert.equal(state.project.schema,projectFormat)
    assert.equal(state.project.target,saved.project.target)
    if(n===projectFormat){
      assert.equal(state.message,'Opened Project.zip')
      assert.deepEqual(state.project,saved.project)
    }
  }
})
test('a change to the saved settings needs a new project format',()=>{
  const help='Saved settings changed. Raise projectFormat in project.js and list renamed or removed settings there.'
  const {labels,projects}=savedProjects(projectFormat)
  assert.deepEqual(savedLabels(),labels,help)
  for(const {name,project} of projects)assert.deepEqual(shape(saveCase(projectCases[name]).project),shape(project),help+' '+name)
})
// A later release that adds one setting of each kind, rewords two choices and a setting, and removes an option.
const laterRelease=source=>{
  const edit=(from,to)=>{assert(source.includes(from),from);source=source.replace(from,to)}
  edit('const projectFormat='+projectFormat,'const projectFormat='+(projectFormat+1))
  edit('const renamedSettings={',"const renamedSettings={'Edition text':'Edition','Wait for child processes':null,")
  edit('const renamedChoices={',"const renamedChoices={'Detection method':{'MSI upgrade code':'Upgrade code'},label:{'Installation started':'Install started'},")
  edit("'Custom PowerShell','Registry value','MSI product code','MSI upgrade code']","'Custom PowerShell','Registry value','MSI product code','Upgrade code']")
  edit("['Installation started',","['Install started',")
  edit("'Restart behaviour':'Managed by Intune'}","'Restart behaviour':'Managed by Intune','Retry count':'3'}")
  edit("'Wait for child processes':'No','Timeout (minutes)':''}}","'Timeout (minutes)':'','Retry wait':'5'}}")
  edit("seconds:300,","seconds:300,sound:false,")
  return source
}
test('a later release opens earlier projects with defaults and new wording',()=>{
  const [msi,exe]=savedProjects(projectFormat).projects
  const later=project=>reopen(project,{later:laterRelease})
  const upgraded=later(msi)
  assert.equal(upgraded.message,'Opened Project.zip')
  assert.deepEqual(upgraded.issues,[])
  assert.equal(upgraded.project.schema,projectFormat+1)
  const {values,draft,ux,events}=upgraded.project
  assert.equal(values['Detection method'],'Upgrade code')
  assert.equal(values.Edition,'(Pro)')
  assert(!('Edition text' in values))
  assert.equal(values['Retry count'],'3')
  assert.equal(draft.options['Retry wait'],'5')
  assert(!('Wait for child processes' in draft.options))
  assert.equal(ux.close.sound,false)
  assert.equal(events[0].label,'Install started')
  // Typed text can match an old label. Only the renamed setting changes.
  const typed=structuredClone(msi)
  typed.project.values.Name='MSI upgrade code'
  assert.equal(later(typed).project.values.Name,'MSI upgrade code')
  // Saved choices win over the defaults.
  const saved=later(exe).project
  assert.deepEqual([saved.ux.close.on,saved.ux.close.apps[0].name,saved.events[1].message],[true,'Editor','{AppName} is installed.'])
  // An upgrade never hides damage. A project in the current format gets no defaults.
  for(const [damage,options] of [
    [p=>{delete p.values.Publisher},{}],
    [p=>{p.values=null},{later:laterRelease}],
    [p=>{p.draft.stages[0].items=[{kind:'unknown'}]},{later:laterRelease}],
    [p=>{p.ux.brand.light='https://example.com/logo.png'},{later:laterRelease}],
    [p=>{p.schema=0},{later:laterRelease}],
    [p=>{p.schema='1'},{later:laterRelease}]
  ]){
    const broken=structuredClone(msi)
    damage(broken.project)
    const state=reopen(broken,options)
    assert.deepEqual([state.tone,state.count],['error',0],String(damage))
    assert.match(state.message,/settings or files are invalid/)
  }
})
test('a project from a newer version asks for the latest version',()=>{
  const [saved]=savedProjects(projectFormat).projects
  saved.project.schema=projectFormat+1
  const state=reopen(saved)
  assert.deepEqual([state.tone,state.count],['error',0])
  assert.match(state.message,/newer version of EZADT/)
})
test('a transform or patch replaced under another method never blocks reopening',()=>{
  const files=['App.msi','Corp.mst','Fix.msp']
  for(const [option,index] of [['transform',1],['patch',2]]){
    const setup=`$('footer .primary').focus=()=>{};addFiles(${itemList(files)});selectTarget(0);${identified}draft().${option}=${index}
      draft().method='custom';draft().custom='{file} /q';draft().uninstall.custom='Remove.cmd';syncTarget();`
    const replace=`replaceSource(${index},new File(['x'],'settings.json'));`
    const state=plain(runWizard(setup+replace+identified+packaged))
    assert.deepEqual(state.issues,[])
    assert.equal(state.project.draft[option],null)
    // Selecting the MSI again must not pick up the replacement.
    assert.equal(runWizard(setup+replace+"draft().method='msi';draft()."+option),null)
    // Projects saved before the fix still hold the reference.
    const saved=structuredClone(state.project),names=files.with(index,'settings.json')
    saved.draft[option]='settings.json'
    const opened=reopen({files:names,project:saved})
    assert.equal(opened.tone,'info',opened.message)
    assert.deepEqual(opened.settings,state.settings)
    saved.draft.method='msi'
    saved.draft.removals.msi={choice:0,files:{},args:{}}
    assert.equal(reopen({files:names,project:saved}).tone,'error')
  }
})
test('opening Uninstallation after a build keeps the download',()=>{
  for(const [key,value] of [['Name','Editor Pro'],['Publisher','Contoso Ltd'],['Version','2.2']]){
    const kept=runWizard(`addFiles([item('Setup.exe')]);${identified}draft().args.exe='/S';removal().args[2]='/x'
      show(0);update({dataset:{key:'${key}'},value:'${value}'})
      show(7);downloads={signature:buildSignature(),sha256:'',size:1,script:''}
      clearBuild=()=>{downloads=null}
      show(3);show(7);[downloadIssues().length,!!downloads]`)
    assert.deepEqual(plain(kept),[0,true],key)
  }
})
test('marker cleanup matches however the registry key or path is typed',()=>{
  const blank={command:'',destination:'',path:'',target:'',key:'',name:'',type:'String',data:''}
  const marker=(made,removed,rule)=>plain(runWizard(`addFiles([item('Setup.exe')]);${identified}draft().args.exe='/S';removal().args[2]='/x'
    draft().stages[1].items.push(${JSON.stringify({...blank,...made})});draft().stages[3].items.push(${JSON.stringify({...blank,...removed})})
    Object.assign(values,${JSON.stringify(rule)});const issues=downloadIssues();draft().linkedRule={};({issues,cleanup:deploymentStages()[3].length})`))
  const value={kind:'set',key:'HKLM\\Software\\Contoso',name:'Ready',data:'1'}
  const valueRule={'Detection method':'Registry value','Registry key':value.key,'Value name':'Ready','Expected data':'1'}
  for(const key of ['HKLM\\Software\\Contoso','HKLM:\\Software\\Contoso','hklm\\SOFTWARE\\contoso'])
    assert.deepEqual(marker(value,{kind:'unset',key,name:'READY'},valueRule),{issues:[],cleanup:1},key)
  problem(marker(value,{kind:'unset',key:'HKLM\\Software\\Contoso2',name:'Ready'},valueRule),4,/marker will remain/)
  const link={kind:'shortcut',path:'C:\\Contoso\\App.lnk',target:'C:\\Contoso\\App.exe'}
  const linkRule={'Detection method':'File or folder','File or folder path':link.path}
  assert.deepEqual(marker(link,{kind:'delete',path:'c:\\contoso\\app.lnk'},linkRule),{issues:[],cleanup:1})
  problem(marker(link,{kind:'delete',path:'C:\\Contoso\\Other.lnk'},linkRule),4,/marker will remain/)
})
test('command previews escape typographic apostrophes like the generated script',()=>{
  const shown=runWizard(`addFiles([item('App\u2019s.xml')]);selectTarget(0);${identified}draft().destination='C:\\\\X';syncRemoval();removeCommand()`)
  assert.equal(shown,"Remove-ADTFile -LiteralPath 'C:\\X\\App\u2019\u2019s.xml'")
  const script=runWizard(`addFiles([item('In\u2019s.ps1')]);selectTarget(0);powerShellCommand()`)
  assert.match(script,/-File ".\\In\u2019\u2019s\.ps1"'$/)
})
