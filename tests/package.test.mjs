import {test} from 'node:test';
import {runInNewContext} from 'node:vm';
import assert from 'node:assert/strict';
import {readFileSync,mkdirSync,writeFileSync} from 'node:fs';
import {createHash,createHmac,createDecipheriv,randomBytes} from 'node:crypto';
import {spawnSync} from 'node:child_process';
import {createRequire} from 'node:module';
const read = path=>readFileSync(new URL('../packaging/'+path,import.meta.url),'utf8');
const zip=createRequire(import.meta.url)('../packaging/fflate-0.8.3.js');
const {createPackage,chooseSetup,checkFiles,outputName,sampleEntries}=new Function('fflate','self',
  read('core.js')+'\n'+read('worker.js')+'\nreturn {createPackage,chooseSetup,checkFiles,outputName,sampleEntries}')(zip,{});

// Verify only freshly produced fixtures, using unrelated ZIP, XML and crypto APIs.
const sha=bytes=>createHash('sha256').update(bytes).digest('hex');
function python(program,bytes) {
  const run=spawnSync('python3',['-c','import zipfile,io,sys,json,hashlib,xml.etree.ElementTree as ET\nz=zipfile.ZipFile(io.BytesIO(sys.stdin.buffer.read()))\n'+program],
    {input:bytes,maxBuffer:Math.max(1000000,bytes.length*2)});
  assert.equal(run.status,0,run.stderr.toString());
  return run.stdout;
}
async function verify(entries,setup,engine=createPackage,save=false){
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
  assert.equal(info.Name,setup.split('/').pop());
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
  assert.equal(+info.UnencryptedContentSize,plain.length);
  assert.equal(key('FileDigest').toString('hex'),sha(plain));
  const unpacked=JSON.parse(python('assert z.testzip() is None\nprint(json.dumps([[n,hashlib.sha256(z.read(n)).hexdigest()] for n in z.namelist()]))',plain));
  const expected=await Promise.all(entries.map(async ({path,file})=>[path,sha(Buffer.from(await file.arrayBuffer()))]));
  assert.deepEqual(unpacked.sort(),expected.sort());
  if(save){
    const dir=new URL('../example/',import.meta.url);
    mkdirSync(new URL('source/Files/',dir),{recursive:true});
    for(const {path,file} of entries)writeFileSync(new URL('source/'+path,dir),new Uint8Array(await file.arrayBuffer()));
    writeFileSync(new URL('IntuneAppPackager-Test.intunewin',dir),bytes);
    writeFileSync(new URL('SHA256SUMS',dir),sha256+'  IntuneAppPackager-Test.intunewin\n');
  }
  return sha256;
}
const item=(path,data='text')=>({path,file:new File([data],path.split('/').pop())});
test('sample package round trips, each build is unique',async()=>{
  const entries=sampleEntries();
  assert.notEqual(await verify(entries,'Install.cmd'),await verify(entries,'Install.cmd'));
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
if (process.env.LARGE) test('128 MiB incompressible file, then over the limit',async()=>{
  const f=item('setup.exe',randomBytes(128*1024*1024));
  assert.throws(()=>checkFiles([f,item('extra.txt')]),/128 MiB/);
  await verify([f],f.path);
});
test('standalone Pages build runs the bundled worker without external scripts',async()=>{
  const page=readFileSync(new URL('../docs/index.html',import.meta.url),'utf8');
  assert(!/<(?:link|script|img)\b[^>]*(?:src|href)=/i.test(page));
  assert(page.includes("connect-src 'none'"));
  const body=page.match(/<script id="worker" type="text\/plain">([\s\S]*?)<\/script>/)[1];
  assert(body.includes(read('worker.js'))&&body.includes(read('core.js')));
  assert(page.includes(read('app.js')));
  const engine=async(entries,setup,progress)=>{
    let result;
    const self={postMessage(v){if(v.status)progress(v.status,v.percent);else result=v;}};
    Object.assign(self,{self,crypto,Blob,File,TextEncoder,Uint8Array,ArrayBuffer,btoa});
    runInNewContext(body,self);
    await self.onmessage({data:{entries,setup}});
    assert.equal(result.error,undefined);
    return result;
  };
  await verify(sampleEntries(),'Install.cmd',engine,process.env.SAVE_SAMPLE==='1');
});
