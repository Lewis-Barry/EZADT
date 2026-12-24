// Build the deployment wizard.
import {fileURLToPath} from 'node:url';
import {build} from 'esbuild';
import {createHash} from 'node:crypto';
import {readFileSync,existsSync} from 'node:fs';
const file=path=>new URL(path,import.meta.url);
const read=path=>readFileSync(file(path),'utf8');

export async function buildWizard(){
  const base=read('wizard.html');
  const psadt=read('psadt.js');
  // The official release is also embedded in the checked-in page. Reuse that copy
  // on clean checkouts to keep offline builds reproducible without a second 9 MiB binary.
  const local=file('PSAppDeployToolkit-4.1.8.zip');
  let archive;
  if(existsSync(local))archive=readFileSync(local);
  else if(existsSync(file('../docs/index.html'))){
    const embedded=read('../docs/index.html').match(/<script id="toolkit" type="text\/plain">([A-Za-z0-9+/=]+)<\/script>/);
    if(embedded)archive=Buffer.from(embedded[1],'base64');
  }
  if(!archive)throw Error('Place PSAppDeployToolkit_Template_v4.zip from release 4.1.8 at packaging/PSAppDeployToolkit-4.1.8.zip.');

  const digest=createHash('sha256').update(archive).digest('hex');
  if(!psadt.includes("const PSADT_SHA256 = '"+digest+"'"))throw Error('Unexpected PSADT template checksum.');
  const wordmark=theme=>readFileSync(file(`../docs/assets/psadt-${theme}-navheader.png`),'base64');
  const logo=readFileSync(file('../docs/assets/ezadt.svg'),'base64');
  const options={absWorkingDir:fileURLToPath(file('..')),bundle:true,write:false,format:'iife',target:'es2022',charset:'utf8'};
  const app=await build({...options,entryPoints:[fileURLToPath(file('ui/main.js'))]});
  // The page and its worker import the same Windows path and command helpers.
  const deployment=await build({...options,stdin:{
    resolveDir:fileURLToPath(file('.')),
    contents:`import {CONTENT, METADATA, MAX_FILES, MAX_ARCHIVE, MAX_PROJECT, checkFiles, checkSetup,
      psLiteral, readVersion, padVersion, terminationNames, msiProperties, installedAppUninstall,
      matchingMsiUninstall} from './core.js'
      ${psadt}
      ${read('project-zip.js')}
      ${read('worker.js')}`
  }});
  const wizard=base
    .replace('/*WIZARD THEME*/',()=>read('ui/theme.js'))
    .replace('/*WIZARD CSS*/',()=>read('ui/wizard.css'))
    .replace('/*WIZARD APP*/',()=>app.outputFiles[0].text)
    .replaceAll('/*EZADT LOGO*/',()=>logo)
    .replace('/*PSADT LIGHT*/',()=>wordmark('light'))
    .replace('/*PSADT DARK*/',()=>wordmark('dark'))
    .replace('<!-- MSI WORKER -->',()=>'<script id="msiWorker" type="text/plain">'+read('msi.js')+'\n'+read('metadata.js')+'</script>')
    .replace('<!-- DEPLOYMENT WORKER -->',()=>'<script id="deploymentWorker" type="text/plain">\n'+
      read('fflate-0.8.3.cjs')+'\n;\n'+deployment.outputFiles[0].text+'\n</script>')
    .replace('<!-- TOOLKIT ARCHIVE -->',()=>'<script id="toolkit" type="text/plain">'+archive.toString('base64')+'</script>');
  return wizard;
}
