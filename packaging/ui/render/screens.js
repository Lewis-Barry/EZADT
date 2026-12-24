import { toolkitVersion } from '../../engine/options.js'
import { intuneIcon } from '../assets.js'
import { detection } from './detection.js'
import { packageReview, downloadPage, reviewButton } from './download.js'
import { experience } from './experience.js'
import { guidance, table, esc, I, go, titles, symbols, B } from './html.js'
import { installation, uninstallation } from './install.js'
import { source, appInformation, upgradeNotices } from './sources.js'
import { rules } from '../session.js'

const repoURL='https://github.com/Lewis-Barry/EZADT'
const webLink=(text,url)=>'<a href="'+url+'" target="_blank" rel="noopener noreferrer" aria-label="'+text+' (opens in a new tab)">'+text+'</a>'
const docRows=rows=>'<dl class="doc-list">'+rows.map(([name,text])=>'<div><dt>'+name+'</dt><dd>'+text+'</dd></div>').join('')+'</dl>'
const docSection=(heading,body,id='')=>'<section class="doc-section"><h2'+(id?' id="'+id+'" tabindex="-1"':'')+'>'+heading+'</h2>'+body+'</section>'
// Leave the address alone. A fragment would add a Back step that changes nothing.
function helpPage(){
  const sections=[
    ['help-setup','Installer setup',`<ol class="doc-steps">
      <li><h3>Source files</h3><p>Add the installer and its supporting files. Keep the folder structure intact if the installer uses relative paths.</p></li>
      <li><h3>Installation and removal</h3><p>In <strong>Installation</strong>, choose the file to run. Check the silent arguments and set the removal method in <strong>Uninstallation</strong>.</p></li>
      <li><h3>Detection</h3><p>In <strong>Detection</strong>, choose a rule that matches the installed app. Test installation, detection and removal on a Windows device before rollout.</p></li>
    </ol>`+guidance('Hover over a field icon or focus it with Tab to see what the setting controls.')],
    ['help-updates','Package updates',`<h3>Saved projects</h3>
      <p>Save the PSADT source ZIP from <strong>Download</strong>. Drop it into <strong>Source files</strong> to reopen the project. Select <strong>Replace</strong> beside any file to update it.</p>
      <h3>Field colours</h3>`+docRows([
        ['<span class="field-key file-updated">Green</span>','Updated value'],
        ['<span class="field-key file-check">Amber</span>','Value to check before building']])+
      '<h3 class="doc-gap">Version comparison</h3><p><strong>Package review</strong> compares the old and new values.</p>'],
    ['help-troubleshooting','Troubleshooting',table(['Problem','Action'],[
      ['Missing settings','Open <strong>Download</strong> and select <strong>Edit</strong> beside each issue.'],
      ['Installation failure','In <strong>Package review</strong>, expand <strong>Logs and troubleshooting</strong> to find the log folder.'],
      ['Failed detection','Run the detection script under the account that installed the app. Check the version and paths against the device.']],'doc-table')],
    ['help-resources','Resources','<ul class="doc-links"><li>'+[
      webLink('EZADT technical guide',repoURL+'/blob/main/docs/README.md'),
      webLink('PSADT documentation','https://psappdeploytoolkit.com/docs/'),
      webLink('PSADT '+toolkitVersion+' source and licence','https://github.com/PSAppDeployToolkit/PSAppDeployToolkit/tree/'+toolkitVersion)].join('</li><li>')+'</li></ul>']]
  return '<div class="doc help"><nav class="doc-nav" aria-labelledby="help-nav"><h2 id="help-nav">On this page</h2><ul>'+
    sections.map(([id,heading])=>'<li><a href="#'+id+'" onclick="EZADT.docJump(event)">'+heading+'</a></li>').join('')+'</ul></nav><div class="doc-body">'+
    sections.map(([id,heading,body])=>docSection(heading,body,id)).join('')+'</div></div>'
}
function screen(n){let result=esc(rules.packageName())+'.intunewin'
switch(n){
case 0:return source()
case 1:return appInformation()
case 2:return installation()
case 3:return uninstallation()
case 4:return detection()
case 5:return experience()
case 6:return packageReview(result)
case 7:return downloadPage()
case 8:return helpPage()
case 9:return '<div class="doc about">'+
  '<div class="about-product"><img src="data:image/svg+xml;base64,/*EZADT LOGO*/" alt=""><div><h2>EZADT (Easy App Deployment Toolkit)</h2>'+
  '<p>EZADT uses PSAppDeployToolkit to build Win32 app packages for Microsoft Intune. It generates a PowerShell detection script and the commands to install and remove your app.</p></div></div>'+
  docSection('Product details',docRows([
    ['PSADT version',toolkitVersion],
    ['Output','.intunewin package, PowerShell detection script, install and uninstall commands'],
    ['Licence',webLink('LGPL-3.0-or-later',repoURL+'/blob/main/LICENSE')],
    ['Third-party components',webLink('Credits and licences',repoURL+'/blob/main/docs/ATTRIBUTIONS.md')],
    ['Source code',webLink('Lewis-Barry/EZADT on GitHub',repoURL)]]))+
  docSection('Built with','<div class="about-logos">'+
  '<div><a class="about-psadt" href="https://psappdeploytoolkit.com/" target="_blank" rel="noopener noreferrer" aria-label="PSAppDeployToolkit home (opens in a new tab)">'+
  '<img class="wordmark-light" src="data:image/png;base64,/*PSADT LIGHT*/" alt="PSAppDeployToolkit">'+
  '<img class="wordmark-dark" src="data:image/png;base64,/*PSADT DARK*/" alt="PSAppDeployToolkit"></a>'+
  '<p>Installs and removes the app on Windows devices.</p></div>'+
  '<div><a class="about-intune" href="https://learn.microsoft.com/intune/" target="_blank" rel="noopener noreferrer" aria-label="Microsoft Intune documentation on Microsoft Learn (opens in a new tab)">'+
  '<img src="'+intuneIcon+'" alt=""><span>Microsoft <br>Intune</span></a>'+
  '<p>Deploys the package as a Windows app (Win32).</p></div></div>')+
  docSection('Legal and credits','<p>EZADT is not affiliated with PSAppDeployToolkit (PSADT) or Microsoft.</p>'+'<div class="about-credit">Vibe coded by Lewis Barry'+
  '<a href="https://www.linkedin.com/in/lewis-barry/" target="_blank" rel="noopener noreferrer" aria-label="View Lewis Barry on LinkedIn (opens in a new tab)" title="View Lewis Barry on LinkedIn">'+
  '<svg aria-hidden="true" viewBox="0 0 24 24"><path d="M20.447 20.452h-3.554v-5.569c0-1.328-.027-3.037-1.852-3.037-1.853 0-2.136 1.445-2.136 2.939v5.667H9.351V9h3.414v1.561h.046c.477-.9 1.637-1.85 3.37-1.85 3.601 0 4.267 2.37 4.267 5.455v6.286zM5.337 7.433c-1.144 0-2.063-.926-2.063-2.065 0-1.138.92-2.063 2.063-2.063 1.14 0 2.064.925 2.064 2.063 0 1.139-.925 2.065-2.064 2.065zm1.782 13.019H3.555V9h3.564v11.452zM22.225 0H1.771C.792 0 0 .774 0 1.729v20.542C0 23.227.792 24 1.771 24h20.451C23.2 24 24 23.227 24 22.271V1.729C24 .774 23.2 0 22.222 0h.003z"/></svg></a></div>')+'</div>'
}}

function themeControls(dark,preference){
  const label=dark?'Switch to light mode':'Switch to dark mode'
  const restore='Use system theme'
  return '<button class="right theme-control" id="swapTheme" title="'+label+'" aria-label="'+label+'" onclick="EZADT.setTheme(\''+(dark?'light':'dark')+'\')">'+I(dark?'Weather Sunny':'Weather Moon')+'</button>'+
    '<button class="theme-control" id="systemThemeButton" title="'+restore+'" aria-label="'+restore+'" onclick="EZADT.setTheme(\'system\')" '+(preference==='system'?'hidden':'')+'>'+I('Desktop')+'</button>'
}

function header(dark,preference){
  return '<button class="home" title="Home" aria-label="Easy App Deployment Toolkit home" onclick="EZADT.show(0);window.scrollTo(0,0)"><img src="data:image/svg+xml;base64,/*EZADT LOGO*/" width="32" height="32" alt=""><b>Easy App Deployment Toolkit</b></button><small>PSADT 4.1.8</small>'+themeControls(dark,preference)+
    '<button aria-label="View help" onclick="EZADT.show(8)">'+I('Question Circle')+'View help</button>'+
    '<a class="repo-link" href="https://github.com/Lewis-Barry/EZADT" target="_blank" rel="noopener noreferrer" title="View repository on GitHub" aria-label="View repository on GitHub (opens in a new tab)">'+
    '<svg aria-hidden="true" viewBox="0 0 24 24"><path d="M12 .297c-6.63 0-12 5.373-12 12 0 5.303 3.438 9.8 8.205 11.385.6.113.82-.258.82-.577 0-.285-.01-1.04-.015-2.04-3.338.724-4.042-1.61-4.042-1.61C4.422 18.07 3.633 17.7 3.633 17.7c-1.087-.744.084-.729.084-.729 1.205.084 1.838 1.236 1.838 1.236 1.07 1.835 2.809 1.305 3.495.998.108-.776.417-1.305.76-1.605-2.665-.3-5.466-1.332-5.466-5.93 0-1.31.465-2.38 1.235-3.22-.135-.303-.54-1.523.105-3.176 0 0 1.005-.322 3.3 1.23.96-.267 1.98-.399 3-.405 1.02.006 2.04.138 3 .405 2.28-1.552 3.285-1.23 3.285-1.23.645 1.653.24 2.873.12 3.176.765.84 1.23 1.91 1.23 3.22 0 4.61-2.805 5.625-5.475 5.92.42.36.81 1.096.81 2.22 0 1.606-.015 2.896-.015 3.286 0 .315.21.69.825.57C20.565 22.092 24 17.592 24 12.297c0-6.627-5.373-12-12-12"/></svg></a>'
}

function sidebar(n){
  const nav=i=>go(titles[i],i,n===i?'active':'',symbols[i])
  return '<b>Package settings</b>'+[0,1,2,3,4,5,6,7].map(nav).join('')+'<hr>'+nav(8)+nav(9)+
    '<small class="rail-credit">by <a href="https://conditionalaccess.uk" target="_blank" rel="noopener noreferrer">Lewis Barry</a></small>'
}

function content(n){
  return '<h1>'+titles[n]+'</h1>'+upgradeNotices(n)+screen(n)
}

function footer(n,packageStep){
  return n>7?go('Return to package',packageStep,'outline'):
    n===7?go('Back to review',6,'outline')+B('Start over','EZADT.resetPreview()','link right'):
    (n?go('Go back',n-1,'outline'):'')+(n<6?(n===1?B('Continue','EZADT.continueFromApp()','primary'):go('Continue',n+1,'primary'))+go('Review package',6,'outline'):reviewButton())
}

export { screen, header, sidebar, content, footer }
