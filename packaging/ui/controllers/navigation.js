import { clearBuild } from './downloads.js'
import { readCopyHash } from './metadata.js'
import { $ } from '../dom.js'
import { titles } from '../render/html.js'
import { targetLabels } from '../render/install.js'
import { header, sidebar, content, footer } from '../render/screens.js'
import { warningMessages } from '../render/sources.js'
import { currentProject, view, rules, files, settings, method, draft, session, active } from '../session.js'

let timer
function toast(t){$('#toast').textContent=t;clearTimeout(timer);timer=setTimeout(()=>$('#toast').textContent='',2600)}
function closePanel(){$('dialog').close()}
function markUpdates(){
  $('#previousValue')?.remove()
  if(!currentProject.upgrade||view.page<1||view.page>4)return
  const warnings=rules.upgradeWarnings()
  const notices=$('#upgradeNotices')
  const html=warningMessages(warnings.filter(w=>w.step===view.page))
  if(notices&&notices.dataset.messages!==html){
    notices.innerHTML=html
    notices.dataset.messages=html
  }
  for(const el of document.querySelectorAll('main [data-key],main #packageName,main #targetFile,main #transformFile,main #patchFile,main #removeFile')){
    const key=el.dataset.key||targetLabels[el.id]||'Package name'
    const old=currentProject.upgrade.before[key],value=targetLabels[el.id]?files[el.value]:el.value
    const warning=warnings.find(w=>w.key===key)
    const changed=old!==undefined&&old!==value&&value===currentProject.upgrade.automatic[key]
    el.classList.toggle('file-updated',changed&&!warning)
    el.classList.toggle('file-check',!!warning)
    const text=[warning?.message,changed?'Previously '+(old||'empty'):''].filter(Boolean).join(' ')
    if(text){
      el.title=text
      el.setAttribute('aria-description',text)
    }else if(el.hasAttribute('aria-description')){
      el.removeAttribute('title')
      el.removeAttribute('aria-description')
    }
  }
}

// Native title text covers pointer hover. Show the same comparison on keyboard focus.
document.addEventListener('focusin',({target})=>{
  if(!currentProject.upgrade||!target.matches('main .file-updated:focus-visible,main .file-check:focus-visible')||!target.title)return
  const tip=document.createElement('div')
  tip.id='previousValue'
  tip.textContent=target.title
  tip.setAttribute('aria-hidden','true')
  document.body.append(tip)
  const box=target.getBoundingClientRect()
  tip.style.left=Math.max(4,Math.min(box.left,innerWidth-tip.offsetWidth-8))+'px'
  tip.style.top=(box.top>tip.offsetHeight+12?box.top-tip.offsetHeight-4:box.bottom+4)+'px'
})
document.addEventListener('focusout',()=>$('#previousValue')?.remove())
document.addEventListener('keydown',e=>{if(e.key==='Escape')$('#previousValue')?.remove()})
document.addEventListener('scroll',()=>$('#previousValue')?.remove(),true)
function docJump(event){
  event.preventDefault()
  const heading=$(event.currentTarget.getAttribute('href'))
  heading.focus({preventScroll:true})
  heading.scrollIntoView({block:'start'})
}
const theme=globalThis.ezadtTheme
function renderHeader(){
  $('header').innerHTML=header(document.documentElement.dataset.theme==='dark',theme.preference)
}
function setTheme(next){
  theme.set(next)
  renderHeader()
  $('#swapTheme').focus()
}
theme.observe(renderHeader)
let packageStep=0
// Search engines index the first screen, so it keeps the site title.
const siteTitle=document.title
function show(n){
  if(n===7&&view.job)return
  clearTimeout(timer)
  $('#toast').textContent=''
  if(view.job)clearBuild()
  if(n<8)packageStep=n
  settings.syncSuggestedRule()
  if(method()==='copy'&&[2,3,4,6,7].includes(n))readCopyHash()
  if(view.downloads&&(!draft()||rules.downloadIssues().length||session.buildSignature()!==view.downloads.plan.signature))clearBuild()
  if(n===3&&draft())settings.syncRemoval()
  view.page=n
  const ready=active.length>0
  renderHeader()
  $('aside').innerHTML=sidebar(n)
  $('main').innerHTML=content(n)
  markUpdates()
  $('footer').innerHTML=footer(n,packageStep)
  if(!ready){document.querySelectorAll('aside button').forEach((b,i)=>b.disabled=i>0&&i<8);if(!n)document.querySelectorAll('footer button').forEach(b=>b.disabled=true)}
  $('aside button.active')?.scrollIntoView?.({block:'nearest',inline:'nearest'})
  $('main').scrollTop=0;document.title=n?titles[n]+' | EZADT':siteTitle
}
document.addEventListener('input',markUpdates)

export { toast, closePanel, markUpdates, docJump, setTheme, show }
