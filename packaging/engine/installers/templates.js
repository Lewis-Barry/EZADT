function expandFileTemplate(template,file){
  return template.replaceAll('{file}',()=>'"'+file+'"')
}
function hasCommandText(template){
  return !!template.replaceAll('{file}','').replaceAll('"','').trim()
}

export { expandFileTemplate, hasCommandText }
