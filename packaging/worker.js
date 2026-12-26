// fflate is included locally in the worker. All encryption uses Web Crypto.
'use strict';
const b64 = bytes => btoa(String.fromCharCode(...new Uint8Array(bytes)));
// XML 1.0 forbids most control characters, even when escaped.
const xmlEscape = value => value.replace(/[\x00-\x08\x0b\x0c\x0e-\x1f\ufffe\uffff]/g,'').replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;')
  .replaceAll('"','&quot;').replaceAll("'",'&apos;');
function packageXml(setup, size, fields, appName) {
  const name = xmlEscape(appName?.trim() || setup.split('/').pop());
  const path = xmlEscape(setup.replaceAll('/', '\\'));
  // Match the ProfileVersion1 metadata layout. ToolVersion denotes format compatibility.
  return [
    '<?xml version="1.0" encoding="utf-8"?>',
    '<ApplicationInfo xmlns:xsd="http://www.w3.org/2001/XMLSchema" xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance" ToolVersion="1.8.7.0">',
    '  <Name>'+name+'</Name>',
    '  <UnencryptedContentSize>'+size+'</UnencryptedContentSize>',
    '  <FileName>IntunePackage.intunewin</FileName>',
    '  <SetupFile>'+path+'</SetupFile>',
    '  <EncryptionInfo>',
    ...Object.entries(fields).map(([key,value])=>'    <'+key+'>'+value+'</'+key+'>'),
    '  </EncryptionInfo>',
    '</ApplicationInfo>'
  ].join('\r\n');
}
async function compress(entries, total, progress) {
  // Add one file at a time. Nested paths are relative to the selected source root.
  const chunks = [];
  let complete = false, read = 0, percent = -1, size = 0;
  const zip = new fflate.Zip((err, data, final) => {
    if (err) throw err;
    if ((size += data.length) > MAX_ARCHIVE)
      throw Error('The compressed files exceed 2 GB. Remove unused files or use the Microsoft Win32 Content Prep Tool.');
    chunks.push(data);
    if (final) complete = true;
  });
  for (const {file, path} of entries) {
    const entry = new fflate.ZipDeflate(path,{level: 6});
    zip.add(entry);
    const chunkSize = 1024 * 1024;
    if (!file.size) entry.push(new Uint8Array(),true);
    for (let pos=0; pos<file.size; pos+=chunkSize) {
      const end = Math.min(file.size,pos+chunkSize);
      const bytes = new Uint8Array(await file.slice(pos,end).arrayBuffer());
      if (bytes.length !== end-pos) throw Error('A file changed while packaging. Choose your files again.');
      entry.push(bytes,end===file.size);
      read += bytes.length;
      const next = Math.floor(read/total*60);
      if (percent !== next) progress('Compressing files',percent=next);
    }
  }
  zip.end();
  if (!complete) throw Error('The archive is incomplete. Choose the files again.');
  return new Blob(chunks).arrayBuffer();
}
async function createPackage(entries, setup, progress=()=>{},{includeSource=false,appName}={}) {
  const total = checkFiles(entries,includeSource);
  checkSetup(entries,setup);
  if (!globalThis.crypto?.subtle) throw Error('Open this page over HTTPS or localhost to use browser encryption.');
  progress('Reading files',0);
  let plain = await compress(entries,total,progress);
  const size = plain.byteLength;
  const random = length => crypto.getRandomValues(new Uint8Array(length));
  const key = random(32), macKey = random(32), iv = random(16);
  const subtle = crypto.subtle;
  const cipher = await subtle.importKey('raw',key,'AES-CBC',false,['encrypt']);
  const signer = await subtle.importKey('raw',macKey,{name:'HMAC',hash:'SHA-256'},false,['sign']);
  progress('Checking file contents',62);
  const digest = await subtle.digest('SHA-256',plain);
  progress('Encrypting the archive',70);
  // Web Crypto applies PKCS#7 padding. The MAC covers the IV and ciphertext.
  let encrypted = await subtle.encrypt({name:'AES-CBC',iv},cipher,plain);
  const source=includeSource?plain:null;
  plain = null;
  const payload = new Uint8Array(48+encrypted.byteLength);
  payload.set(iv,32);
  payload.set(new Uint8Array(encrypted),48);
  encrypted = null;
  progress('Computing the integrity code',82);
  const mac = await subtle.sign('HMAC',signer,payload.subarray(32));
  payload.set(new Uint8Array(mac));
  const xml = packageXml(setup,size,{
    EncryptionKey:b64(key), MacKey:b64(macKey), InitializationVector:b64(iv), Mac:b64(mac),
    ProfileIdentifier:'ProfileVersion1', FileDigest:b64(digest), FileDigestAlgorithm:'SHA256'
  },appName);
  progress('Creating the package',92);
  const bytes = fflate.zipSync({[CONTENT]:payload,[METADATA]:new TextEncoder().encode(xml)},{level:0});
  progress('Calculating package checksum',97);
  const sha256 = Array.from(new Uint8Array(await subtle.digest('SHA-256',bytes)),v=>v.toString(16).padStart(2,'0')).join('');
  return {bytes,sha256,source};
}
self.onmessage = async ({data})=>{
  try {
    if(data.openProject){
      try{self.postMessage(await readArchive(data.openProject))}
      catch{self.postMessage({error:'Cannot read this ZIP. Choose the original PSADT source ZIP or add the extracted files.'})}
      return
    }
    const progress=(status,percent)=>self.postMessage({status,percent});
    progress('Checking the toolkit',0);
    const raw=atob(data.archive);
    const archive=new Uint8Array(raw.length);
    for(let i=0;i<raw.length;i++)archive[i]=raw.charCodeAt(i);
    const entries=await wrapDeployment(data.entries,data.deployment,archive);
    const result=await createPackage(entries,LAUNCHER,progress,{includeSource:true,appName:data.deployment.name});
    result.script=await entries.find(e=>e.path===FRONTEND).file.text();
    result.source=sourceArchive(result.source,data.project);
    self.postMessage(result,[result.bytes.buffer]);
  } catch(error) {
    self.postMessage({error:error.name==='NotReadableError'?'A file is no longer readable. Choose the files again.':error.message||'Packaging failed. Try a smaller folder.'});
  }
};
