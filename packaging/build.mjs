// Build the standalone static page. The optional bridge lets the original single-file
// mockup server present the same page at /#packager without changing its root route.
import {readFileSync,writeFileSync,mkdirSync} from 'node:fs';
const file=path=>new URL(path,import.meta.url);
const read=path=>readFileSync(file(path),'utf8');
const preview=read('../Intune-Mockup.html');
const base=preview.split('<!-- BEGIN PACKAGING TEST -->')[0].trimEnd().replace(/<\/html>$/i,'');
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
writeFileSync(file('../docs/index.html'),page);
writeFileSync(file('../docs/.nojekyll'),'');
if(process.argv.includes('--preview')){
  const bridge=[
    '<!-- BEGIN PACKAGING TEST -->',
    '<script>',
    ';(function(){',
    '  if(typeof location==="undefined"||!window.addEventListener)return;',
    '  function mount(){',
    '    if(location.hash!=="#packager"){if(document.getElementById("localPackageTest"))location.reload();return;}',
    '    if(document.getElementById("localPackageTest"))return;',
    '    const frame=document.createElement("iframe");',
    '    frame.title=document.title="Intune App Packager | Packaging test";',
    '    frame.id="localPackageTest";',
    '    frame.style.cssText="position:fixed;inset:0;width:100%;height:100%;border:0";',
    '    frame.srcdoc='+JSON.stringify(page).replaceAll('<','\\u003c')+';',
    '    document.body.replaceChildren(frame);',
    '  }',
    '  window.addEventListener("hashchange",mount);mount();',
    '})();',
    '</script></html>',''
  ].join('\n');
  writeFileSync(file('../Intune-Mockup.html'),base+'\n'+bridge);
}
