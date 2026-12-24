import { icons } from '../assets.js'
import { values, rules } from '../session.js'

const I=n=>icons[n]||'', B=(label,action,c='',icon='')=>'<button class="'+c+'" onclick="'+action+'">'+I(icon)+label+'</button>', go=(label,n,c='',i)=>B(label,'EZADT.show('+n+')',c,i)
const titles=['Source files','Package information','Installation','Uninstallation','Detection','User experience','Package review','Download','Help','About'], symbols=['Folder','Apps','Box','Subtract Circle','Document Search','Person','Clipboard Task','Arrow Download','Question Circle','Info']
const esc=x=>String(x).replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('"','&quot;'), v=k=>esc(values[k]),app=()=>v('Name')+' '+v('Version')
function note(t){return '<div class=hint>'+I('Info')+t+'</div>'}
function table(h,rows,c=''){return '<table class="'+c+'"><thead><tr>'+h.map(s=>'<th>'+s+'</th>').join('')+'</tr></thead><tbody>'+rows.map(r=>'<tr>'+r.map(s=>'<td>'+s+'</td>').join('')+'</tr>').join('')+'</tbody></table>'}
function guidance(message,kind='info',action=''){
  return '<div class="hint ux-'+kind+'" role="'+(kind==='error'?'alert':'status')+'">'+I(kind==='error'?'Error Circle':kind==='warning'?'Warning':kind==='success'?'Checkmark Circle':'Info')+'<span>'+esc(message)+'</span>'+action+'</div>'
}
function highlightScript(source=rules.scriptText()){
  const token=/(?<comment><#[\s\S]*?#>|#[^\r\n]*)|(?<string>'(?:''|[^'])*'|"(?:\x60[\s\S]|[^"\x60])*")|(?<variable>\$(?:\{[^}\r\n]+\}|(?:\w+:)?[\w?]+))|(?<type>\[[\w.]+(?:\[\])?\]|\[[\w.]+(?=\())|(?<command>\b[a-z]+-[\w-]+)|(?<keyword>\b(?:param|function|return|if|else|elseif|exit|foreach|in|while|switch|default|break|continue|try|catch|finally|throw|begin|process|end|filter|class|using|trap|do)\b|-[a-z]\w*)|(?<number>(?<![\w.])\d+(?:\.\d+)?\b)|[<>&]/gi
  return source.replace(token,(...args)=>{
    const text=esc(args[0])
    const groups=args.at(-1)
    const kind=Object.keys(groups).find(k=>groups[k]!==undefined)
    return kind?'<span class="'+kind+'">'+text+'</span>':text
  })
}
function powerShellCode(source,tag='code'){
  return '<'+tag+' class="powershell">'+highlightScript(source)+'</'+tag+'>'
}
function showCommand(source,powerShell,tag){
  return powerShell?powerShellCode(source,tag):'<'+tag+'>'+esc(source)+'</'+tag+'>'
}
// A textarea cannot colour its text, so a highlighted copy sits on top of it.
function scriptEditor(attributes,source,oninput=''){
  return '<span class="script-editor"><textarea spellcheck="false" '+attributes+' oninput="EZADT.paintScript(this);'+oninput+'" onscroll="this.nextElementSibling.scrollTop=this.scrollTop">'+esc(source)+'</textarea>'+
    '<span class="powershell" aria-hidden="true">'+highlightScript(source)+'\n</span></span>'
}

export {
  note, table, guidance, highlightScript, powerShellCode, showCommand, scriptEditor, I, B, go,
  titles, symbols, esc, v, app
}
