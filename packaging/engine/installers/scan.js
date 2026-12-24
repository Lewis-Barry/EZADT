import { wingetDefaults } from './winget.js'

const scanTypes={inno:'Inno Setup',nullsoft:'NSIS',burn:'WiX Burn'}
// An item adds its text to the field. A key ending in = or : matches any value the user gives it.
function scanList(state,remove,sameFile){
  if(state?.step!=='done')return []
  const {type,found=[],features=[],properties=[]}=state.result
  const standard=scanSeparate(type,remove,sameFile)?'':(remove&&type==='burn'?'/uninstall ':'')+(wingetDefaults[type]||''),covered=new Set(standard.toLowerCase().split(' '))
  const choices=features.length>1&&!remove?features:[]
  const removes=x=>/uninstall|remove|delete/i.test(x)
  const listed=remove?[...found.filter(removes),...found.filter(x=>!removes(x))]:found
  return [
    ...(standard?[{standard:true,group:scanTypes[type]+' silent arguments',label:standard,add:standard,keys:standard.split(' ')}]:[]),
    ...listed.filter(x=>!covered.has(x.toLowerCase())).map(x=>({group:'Arguments found in the file',label:x,add:x,keys:[x],detail:/[=:]$/.test(x)?'Value required':''})),
    ...choices.map(x=>({group:'Features',label:x.name,feature:x,features:choices,detail:x.title===x.name?'':x.title})),
    ...properties.map(({name,value})=>({group:'Properties',label:name,keys:[name+'='],
      add:name+'='+(/[\s"]/.test(value)?'"'+value.replaceAll('"','""')+'"':value),detail:value?'Default '+value:'Value required'}))
  ]
}
// These installers write their uninstaller to the app folder. Their silent arguments would install the app again.
// NSIS also builds the uninstaller itself, so a separate NSIS file can take the standard arguments.
function scanSeparate(type,remove,sameFile){
  return remove&&(type==='inno'||type==='nullsoft'&&sameFile)
}
// Quoted values keep their spaces.
const scanToken=/\s*(?:[^\s"]|"[^"]*"?)+/g
const scanMatches=(token,key)=>/[=:]$/.test(key)?token.startsWith(key):token===key
// Without ADDLOCAL, Windows Installer installs the default features. With it, only the features it names.
function scanFeatures(features,args){
  const value=args.match(/(?:^|\s)ADDLOCAL=("[^"]*"|\S+)/)?.[1].replaceAll('"','')
  if(value==null)return features.filter(x=>x.on).map(x=>x.name)
  return value.toUpperCase()==='ALL'?features.map(x=>x.name):value.split(',').map(x=>x.trim()).filter(Boolean)
}
function scanChecked(item,args){
  if(item.feature)return scanFeatures(item.features,args).includes(item.feature.name)
  const tokens=(args.match(scanToken)||[]).map(x=>x.trim())
  return item.keys.every(key=>tokens.some(token=>scanMatches(token,key)))
}
// An empty ADDLOCAL would install the defaults, so the last feature stays selected.
const scanLocked=(item,args)=>!!item.feature&&scanChecked(item,args)&&scanFeatures(item.features,args).length===1

function toggleArgument(item,on,args){
  let {add,keys}=item
  if(item.feature){
    const chosen=new Set(scanFeatures(item.features,args))
    chosen[on?'add':'delete'](item.feature.name)
    const order=item.features.map(x=>x.name),defaults=item.features.filter(x=>x.on).map(x=>x.name)
    const list=[...order.filter(x=>chosen.has(x)),...[...chosen].filter(x=>!order.includes(x))].join(',')
    keys=['ADDLOCAL=']
    add='ADDLOCAL='+list
    on=list!==defaults.join(',')
  }
  const rest=args.replace(scanToken,token=>keys.some(key=>scanMatches(token.trim(),key))?'':token).trim()
  return on?(rest+' '+add).trim():rest
}

export { scanList, scanSeparate, scanTypes, scanChecked, scanLocked, toggleArgument }
