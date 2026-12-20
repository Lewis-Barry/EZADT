// Build the deployment wizard and preserve the standalone raw packager.
import {createHash} from 'node:crypto';
import {readFileSync,writeFileSync,mkdirSync,existsSync} from 'node:fs';
const file=path=>new URL(path,import.meta.url);
const read=path=>readFileSync(file(path),'utf8');
const base=read('wizard.html');
const sourceIcons=JSON.parse(base.match(/^const icons=(.*);$/m)[1]);
const iconNames=['Box','Desktop','Folder','Arrow Download','Folder Open','Document','Shield Checkmark','Info','Weather Sunny','Weather Moon','Delete'];
const icons=Object.fromEntries(iconNames.map(name=>{
  if(!sourceIcons[name])throw Error(name);
  return [name,sourceIcons[name]];
}));
const license=base.match(/<!-- Microsoft Fluent UI System Icons[\s\S]*?-->/)[0];
const core=read('core.js');
const worker=[read('fflate-0.8.3.js'),core,read('worker.js')].join('\n;\n');
const page=read('shell.html')
  .replace('<!-- LICENSES -->',()=>license+'\n<!-- fflate 0.8.3\n'+read('fflate-LICENSE.txt')+'-->')
  .replace('/*ICONS*/',()=>'const icons='+JSON.stringify(icons)+';')
  .replace('/*CORE*/',()=>core)
  .replace('/*WORKER*/',()=>worker)
  .replace('/*APP*/',()=>read('app.js'));
mkdirSync(file('../docs/'),{recursive:true});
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
const wizard=base
  .replace('/*PSADT LIGHT*/',()=>wordmark('light'))
  .replace('/*PSADT DARK*/',()=>wordmark('dark'))
  .replace('<!-- MSI WORKER -->',()=>'<script id="msiWorker" type="text/plain">'+read('msi.js')+'</script>')
  .replace('<!-- DEPLOYMENT WORKER -->',()=>'<script id="deploymentWorker" type="text/plain">\n'+
    read('fflate-0.8.3.js')+'\n;\n'+core+'\n'+psadt+'\n'+read('worker.js')+'\n</script>')
  .replace('/*DEPLOYMENT CORE*/',()=>core)
  .replace('/*DEPLOYMENT UI*/',()=>read('wizard.js'))
  .replace('<!-- TOOLKIT ARCHIVE -->',()=>'<script id="toolkit" type="text/plain">'+archive.toString('base64')+'</script>')
  .replace('<!-- LICENSES -->',()=>'<!-- fflate 0.8.3\n'+read('fflate-LICENSE.txt')+'-->');
writeFileSync(file('../docs/index.html'),wizard);
writeFileSync(file('../docs/packager.html'),page);
writeFileSync(file('../docs/.nojekyll'),'');
