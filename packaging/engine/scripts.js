// An unclosed bracket or quote in an action stops the whole deployment script from loading.
// shortcut: checks brackets, quotes and continued lines only, use a PowerShell parser if other syntax errors matter.
function scriptIssue(source){
  const text=source.trim(),open=[]
  const comment=/<#[\s\S]*?#>|(?<![^\s;(){}|&,])#[^\r\n]*/y
  const literal=/@['\u2018-\u201b][ \t]*\r?\n(?:[\s\S]*?\n)?['\u2018-\u201b]@|@["\u201c-\u201e][ \t]*\r?\n(?:[\s\S]*?\n)?["\u201c-\u201e]@|['\u2018-\u201b](?:[^'\u2018-\u201b]|['\u2018-\u201b]{2})*['\u2018-\u201b]|\$\{[^}]*\}|`[\s\S]|(?<=\s)--%[^\r\n]*/y
  const quoted=/(?:[^"\u201c-\u201e`$]|`[\s\S]|["\u201c-\u201e]{2}|\$(?!\())*/y
  let i=0,last=''
  const skip=pattern=>{
    pattern.lastIndex=i
    const found=pattern.test(text)
    if(found)i=pattern.lastIndex
    return found
  }
  while(i<text.length){
    if(open.at(-1)==='"'){
      skip(quoted)
      if(text.startsWith('$(',i)){open.push(')');i+=2}
      else if(i<text.length&&text[i]!=='`'){open.pop();i++}
      else break
      continue
    }
    if(skip(comment))continue
    if(skip(literal)){last='';continue}
    const c=text[i]
    if(/['\u2018-\u201b]/.test(c)||text.startsWith('<#',i)||/[)}]/.test(c)&&open.pop()!==c)return scriptError
    if(/["\u201c-\u201e]/.test(c))open.push('"')
    else if(c==='(')open.push(')')
    else if(c==='{')open.push('}')
    if(c.trim())last=c
    i++
  }
  return open.length||/[`|,]/.test(last)?scriptError:''
}
const scriptError='Finish the command. A bracket, quotation mark or line is incomplete.'

export { scriptIssue }
