import { codeKeys, codeDefaults } from '../../engine/options.js'
import { draft, method, removal, rules } from '../session.js'
import { esc } from './html.js'

function powerShellSummary(){
  const ps=draft().ps
  return ps.architecture+' · '+(ps.policy==='Inherit'?'Inherit policy':'Bypass policy')
}

function customCodes(){
  return draft()&&method()!=='copy'&&codeKeys.some(k=>draft().options[k]!==codeDefaults[k])
}
function optionsSummary(){
  if(!draft()||method()==='copy')return ''
  const opts=draft().options,parts=[]
  if(rules.processTarget()&&opts['Wait for child processes']==='Yes')parts.push('Wait for child processes')
  if(opts['Timeout (minutes)'])parts.push(opts['Timeout (minutes)']+' min')
  if(customCodes())parts.push('Custom return codes')
  return esc(parts.join(' · '))
}

function removalIsPowerShell(){
  const choice=removal()?.choice
  return [1,3,5].includes(choice)||choice===0&&rules.familyRule()
}

export { powerShellSummary, customCodes, optionsSummary, removalIsPowerShell }
