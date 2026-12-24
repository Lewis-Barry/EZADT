// Compare a trusted previous standalone release with the current page on localhost.
// Run with node tests/compare-wizard.mjs /path/to/previous.html.
import assert from 'node:assert/strict'
import {readFile} from 'node:fs/promises'
import {createServer} from 'node:http'
import {once} from 'node:events'
import {chromium} from 'playwright'
import {msiFixture} from './msi-fixture.mjs'
import zip from '../packaging/fflate-0.8.3.cjs'

const reference=await readFile(process.argv[2])
const current=await readFile(new URL('../docs/index.html',import.meta.url))
const {projects}=JSON.parse(await readFile(new URL('fixtures/projects/1.json',import.meta.url),'utf8'))
const server=createServer((req,res)=>{
  res.setHeader('Content-Type','text/html; charset=utf-8')
  res.end(req.url==='/old'?reference:current)
}).listen(0,'127.0.0.1')
await once(server,'listening')
const browser=await chromium.launch()
const errors=[]
const pages=await Promise.all(['old','new'].map(async name=>{
  const page=await browser.newPage({viewport:{width:1366,height:768}})
  page.setDefaultTimeout(10000)
  page.on('pageerror',e=>errors.push(e.message))
  await page.route('**/*',route=>new URL(route.request().url()).hostname==='127.0.0.1'?route.continue():route.abort())
  await page.goto('http://127.0.0.1:'+server.address().port+'/'+name)
  return page
}))
const click=(page,name)=>page.getByRole('button',{name,exact:true}).click()
const pick=async(page,name,files)=>{
  const [chooser]=await Promise.all([page.waitForEvent('filechooser'),click(page,name)])
  await chooser.setFiles(files)
}
const file=(name,buffer)=>({name,buffer,mimeType:'application/octet-stream'})
const both=fn=>Promise.all(pages.map(fn))
let comparisons=0
async function compare(label){
  const [a,b]=await both(async page=>{
    await page.mouse.move(0,0)
    return page.screenshot({animations:'disabled',caret:'hide'})
  })
  assert.ok(a.equals(b),label+' changed visually')
  comparisons++
}
async function archive(page){
  await click(page,'Package review')
  await click(page,'Create package')
  return download(page,'Download .zip')
}
async function download(page,name){
  const [result]=await Promise.all([page.waitForEvent('download',{timeout:30000}),click(page,name)])
  return readFile(await result.path())
}
async function reopen(page,bytes){
  await page.reload()
  await pick(page,'Open project',file('Project.zip',bytes))
  await page.locator('#replaceTarget:enabled').waitFor()
}
const unpack=data=>zip.unzipSync(data,{filter:e=>['ezadt.json','Invoke-AppDeployToolkit.ps1','Config/config.psd1'].includes(e.name)||e.name.startsWith('Files/')})
try{
  await compare('Empty source list')
  const identity={platform:'x64',product:'{23170F69-40C1-2702-2301-000001000000}',upgrade:'{23170F69-40C1-2702-0000-000004000000}'}
  await both(async page=>{
    await pick(page,'Add files',[file('Editor.msi',msiFixture({identity})),file('config.ini',Buffer.from('example'))])
    await page.locator('#replaceTarget:enabled').waitFor()
  })
  for(const width of [1366,390]){
    if(width===390)await both(async page=>{
      await page.setViewportSize({width,height:844})
      await page.locator('#swapTheme').click()
    })
    for(const name of ['Source files','Package information','Installation','Uninstallation','Detection','User experience','Package review','Download','Help','About']){
      await both(page=>click(page,name))
      await compare(width+' '+name)
    }
  }
  const archives=await both(archive)
  await both((page,i)=>reopen(page,archives[1-i]))
  const rebuilt=await both(archive)
  const expected=unpack(archives[0])
  for(const data of [...archives,...rebuilt])assert.deepEqual(unpack(data),expected)

  for(const {name,files,project} of projects){
    const bytes=Buffer.from(zip.zipSync({
      'ezadt.json':Buffer.from(JSON.stringify(project)),
      ...Object.fromEntries(files.toReversed().map(path=>['Files/'+path,Buffer.from(path)]))
    }))
    await both(page=>reopen(page,bytes))
    const [before,after]=await both(async page=>{
      const source=unpack(await archive(page))
      const detector=await download(page,'Download .ps1')
      const settings=(await download(page,'Download settings (.txt)')).toString()
      // Encryption keys change at each build. The lifecycle suite verifies the actual checksum.
      return {source,detector,settings:settings.replace(/Package SHA-256\t[0-9a-f]{64}/i,'Package SHA-256')}
    })
    assert.deepEqual(after,before,name+' changed output')
  }
  await both(async page=>{
    await page.reload()
    await pick(page,'Add files',file('Editor.exe',Buffer.from('fixture')))
    await page.locator('#replaceTarget:enabled').waitFor()
    await click(page,'Package information')
    await page.locator('#app-Publisher').fill('Contoso')
    await page.locator('#app-Version').fill('2.1')
  })
  for(const width of [390,1366]){
    if(width===1366)await both(async page=>{
      await page.setViewportSize({width,height:768})
      await page.locator('#swapTheme').click()
    })
    for(const [name,key,value] of [['Installation','Installation arguments','/S'],['Uninstallation','Uninstallation arguments','/uninstall /S']]){
      await both(async page=>{
        await click(page,name)
        await page.locator('[data-key="'+key+'"]').fill(value)
      })
      await compare(width+' EXE '+name)
    }
  }
  assert.deepEqual(errors,[])
  console.log(comparisons+' matching views. Source ZIPs reopen and rebuild in both versions. '+projects.length+' saved projects produce matching outputs.')
}finally{
  await browser.close()
  server.close()
}
