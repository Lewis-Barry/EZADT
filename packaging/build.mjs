// Build the deployment wizard.
import {createHash} from 'node:crypto';
import {readFileSync,writeFileSync,mkdirSync,existsSync} from 'node:fs';
const file=path=>new URL(path,import.meta.url);
const read=path=>readFileSync(file(path),'utf8');
const base=read('wizard.html');
const core=read('core.js');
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
const logo=readFileSync(file('../docs/assets/ezadt.svg'),'base64');
const wizard=base
  .replaceAll('/*EZADT LOGO*/',()=>logo)
  .replace('/*PSADT LIGHT*/',()=>wordmark('light'))
  .replace('/*PSADT DARK*/',()=>wordmark('dark'))
  .replace('<!-- MSI WORKER -->',()=>'<script id="msiWorker" type="text/plain">'+read('msi.js')+'\n'+read('metadata.js')+'</script>')
  .replace('<!-- DEPLOYMENT WORKER -->',()=>'<script id="deploymentWorker" type="text/plain">\n'+
    read('fflate-0.8.3.js')+'\n;\n'+core+'\n'+psadt+'\n'+read('project-zip.js')+'\n'+read('worker.js')+'\n</script>')
  .replace('/*DEPLOYMENT CORE*/',()=>core)
  .replace('/*DEPLOYMENT UI*/',()=>[read('documentation.js'),read('lifecycle.js'),read('wizard.js'),read('project.js'),read('winget.js'),read('scan.js')].join('\n'))
  .replace('<!-- TOOLKIT ARCHIVE -->',()=>'<script id="toolkit" type="text/plain">'+archive.toString('base64')+'</script>')
  .replace('<!-- LICENSES -->',()=>[
    '<!-- EZADT and PSAppDeployToolkit 4.1.8 (LGPL-3.0-or-later)',
    'PSAppDeployToolkit copyright © 2025 PSAppDeployToolkit Team',
    'https://github.com/Lewis-Barry/EZADT/blob/main/docs/ATTRIBUTIONS.md',
    read('../LICENSE'),read('../docs/GPL-3.0.txt'),
    'fflate 0.8.3',read('fflate-LICENSE.txt'),'-->'
  ].join('\n'));
writeFileSync(file('../docs/index.html'),wizard);
writeFileSync(file('../docs/.nojekyll'),'');
