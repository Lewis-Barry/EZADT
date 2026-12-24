// Scan Local File runs the published worker on EXE and MSI files, by keyboard and on narrow screens.
import assert from 'node:assert/strict'
import {once} from 'node:events'
import {readFile} from 'node:fs/promises'
import {chromium} from 'playwright'
import {exeFixture} from './exe-fixture.mjs'
import {msiTables} from './msi-fixture.mjs'
import zip from '../packaging/fflate-0.8.3.cjs'
import preview from '../preview.cjs'

const html=await readFile(new URL('../docs/index.html',import.meta.url),'utf8')
const toolkit=Buffer.from(html.split('<script id="toolkit" type="text/plain">')[1].split('</script>')[0],'base64')
const name='Invoke-AppDeployToolkit.exe'
const launcher=zip.unzipSync(toolkit,{filter:f=>f.name===name})[name]
const github='https://raw.githubusercontent.com/'
const browser=await chromium.launch()
const server=preview().listen(0,'127.0.0.1')
try{
  await once(server,'listening')
  const url='http://127.0.0.1:'+server.address().port+'/EZADT/index.html'
  const page=await browser.newPage({viewport:{width:1366,height:768}})
  page.setDefaultTimeout(10000)
  const errors=[]
  page.on('pageerror',e=>errors.push(e.message))
  page.on('request',r=>{if(/^https?:/.test(r.url())&&r.url()!==url&&!r.url().startsWith(github))errors.push(r.url())})
  // WinGet is unreachable until a test turns it on. A scan must not mention that.
  let online=false,lookups=0
  const fixture=name=>readFile(new URL('fixtures/winget/'+name,import.meta.url),'utf8')
  const index=await fixture('index.v2.csv'),manifest=await fixture('Anthropic.Claude.installer.yaml')
  await page.route(github+'**',route=>{
    lookups++
    if(!online)return route.abort()
    return route.fulfill({headers:{'access-control-allow-origin':'*'},body:route.request().url().endsWith('.csv')?index:manifest})
  })
  const click=name=>page.getByRole('button',{name,exact:true}).click()
  const args=page.locator('[data-key="Installation arguments"]')
  const box=label=>page.locator('#scan label').filter({hasText:label}).locator('input')
  const shot=async name=>{
    if(process.env.SCREENSHOTS)await page.screenshot({path:process.env.SCREENSHOTS+'/'+name+'.png',fullPage:true})
  }
  const fits=async()=>assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth))
  async function open(name,buffer){
    await page.goto(url)
    const picker=page.waitForEvent('filechooser')
    await click('Add files')
    await (await picker).setFiles({name,buffer,mimeType:'application/octet-stream'})
    await click('Continue')
    await page.locator('#metadataStatus').filter({hasText:'Reading'}).waitFor({state:'hidden'})
    await click('Installation')
  }
  const switches=['--silent','--log-file=','--all-users','/InstallPath=','--accept-license','--desktop-shortcut','--channel=','--no-launch',
    '--update-check','--telemetry-level=','--portable','--proxy-server=','--repair-only','--very-long-switch-name-in-this-file']
  await open('Setup.exe',exeFixture(launcher,'inno','\0'+switches.join('\0')+'\0'))
  await shot('scan-idle')
  await args.focus()
  await page.keyboard.press('Tab')
  assert.equal(await page.evaluate(()=>document.activeElement.id),'scanFile')
  await page.keyboard.press('Enter')
  await page.getByRole('group',{name:'Inno Setup silent arguments'}).waitFor()
  await page.keyboard.press('Tab')
  assert.equal(await page.evaluate(()=>document.activeElement.id),'wingetAct')
  await page.keyboard.press('Shift+Tab')
  // Focus stays on the button. The known type fills the empty field.
  assert.equal(await page.evaluate(()=>document.activeElement.id),'scanFile')
  const standard='/SP- /VERYSILENT /SUPPRESSMSGBOXES /NORESTART'
  assert.equal(await args.inputValue(),standard)
  assert.match(await page.locator('#installPreview').innerText(),/\/VERYSILENT/)
  await box('--silent').focus()
  await page.keyboard.press('Space')
  assert.equal(await args.inputValue(),standard+' --silent')
  assert.equal(await page.evaluate(()=>document.activeElement.checked),true)
  await args.fill('--log-file=C:\\a.txt')
  assert.deepEqual([await box('--silent').isChecked(),await box('--log-file').isChecked(),await box('/VERYSILENT').isChecked()],[false,true,false])
  await shot('scan-exe')
  const filter=page.getByRole('searchbox',{name:'Filter scan results'})
  await filter.fill('PROXY')
  assert.deepEqual(await page.locator('#scan label:visible').allInnerTexts().then(x=>x.map(s=>s.trim().replace(/\s+/g,' '))),['--proxy-server= Value required'])
  await filter.fill('nothing')
  assert.equal(await page.locator('#scanEmpty').innerText(),'No results match. Clear the filter to see every result.')
  await filter.fill('')
  // The field is as wide as the lists around it. The buttons sit beside it, or below when space is short.
  async function aligned(other){
    for(const [width,beside] of [[1920,true],[1366,true],[1280,true],[1100,false],[800,false],[390,false]]){
      await page.setViewportSize({width,height:844})
      const [field,list,scan,ask]=await page.evaluate(s=>['.winget-input input',s,'#scanFile','#wingetAct'].map(q=>document.querySelector(q)?.getBoundingClientRect().toJSON()),other)
      assert.deepEqual([field.left,field.right].map(Math.round),[list.left,list.right].map(Math.round),other+' at '+width)
      assert.equal(scan.top<field.bottom,beside,'buttons at '+width)
      assert((ask||scan).right<=width,'button edge at '+width)
      // The message under the field needs room above and below it.
      const gaps=await page.evaluate(()=>{
        const box=q=>document.querySelector(q).getBoundingClientRect(),text=box('#scanStatus')
        const next=[...document.querySelectorAll('#winget,#scan')].map(e=>e.getBoundingClientRect()).find(r=>r.height)
        return text.height?[text.top-box('.winget-input').bottom,next?next.top-text.bottom:99]:[99,99]
      })
      assert(gaps.every(gap=>gap>=8),'message spacing at '+width+': '+gaps)
      // Buttons below the field must not push it into the row above or away from its label.
      assert(field.top-list.bottom>=15,'row spacing at '+width+': '+(field.top-list.bottom))
      if(width>850){
        const label=await page.evaluate(()=>document.querySelector('.field:has(>.winget-input)>label').getBoundingClientRect().toJSON())
        assert(Math.abs(label.top+label.bottom-field.top-field.bottom)<=4,'label level at '+width)
      }
      await fits()
    }
    await page.setViewportSize({width:1366,height:768})
  }
  await aligned('#installMethod')
  await args.fill(standard)
  assert(await args.evaluate(x=>x.scrollWidth<=x.clientWidth))
  await shot('scan-wide')
  await args.fill('--log-file=C:\\a.txt')
  // Results survive leaving the page.
  assert.equal(await page.locator('#winget').innerText(),'')
  await click('Uninstallation')
  await page.getByText('Inno Setup installs a separate uninstaller. Set Uninstall method to Installed app to run it.').waitFor()
  const removeArgs=page.locator('[data-key="Uninstallation arguments"]')
  assert.equal(await removeArgs.inputValue(),'')
  await aligned('#removeMethod')
  await box('--silent').check()
  assert.equal(await removeArgs.inputValue(),'--silent')
  assert.match(await page.locator('#removePreview').innerText(),/"\.\\Setup\.exe" --silent/)
  await shot('scan-uninstall')
  await page.locator('#removeFile').selectOption('')
  assert.equal(await page.locator('#scanFile').isDisabled(),true)
  await page.locator('#removeFile').selectOption({label:'Setup.exe'})
  await click('Installation')
  assert.equal(await args.inputValue(),'--log-file=C:\\a.txt')
  assert.equal(await box('--log-file').isChecked(),true)
  await page.setViewportSize({width:390,height:844})
  await shot('scan-exe-mobile')
  await fits()
  await page.setViewportSize({width:1366,height:768})
  await open('Empty.exe',Buffer.from('fixture'))
  await click('Scan Local File')
  await page.getByText('The scan failed. Replace the file in Source files, then scan again.').waitFor()
  await shot('scan-error')
  await open('Editor.msi',msiTables({
    Property:[['ProductName','Manufacturer','ProductVersion','ALLUSERS','SERVER_URL'],['Editor','Contoso','2.1','1','https://example.com']],
    Feature:[['Main','Viewer'],['',''],['Editor','Viewer tools'],['',''],[1,2],[1,4],['',''],[0,0]],
    Directory:[['TARGETDIR','INSTALLDIR'],['','TARGETDIR'],['SourceDir','Editor']]
  }))
  await page.getByText('Advanced installation settings').click()
  await click('Scan Local File')
  await page.getByRole('group',{name:'Features'}).waitFor()
  assert.equal(await args.inputValue(),'')
  assert.deepEqual([await box('Main').isChecked(),await box('Main').isDisabled(),await box('Viewer').isChecked()],[true,true,false])
  await box('Viewer').check()
  assert.equal(await args.inputValue(),'ADDLOCAL=Main,Viewer')
  assert.equal(await box('Main').isDisabled(),false)
  await box('INSTALLDIR').check()
  assert.match(await page.locator('#installPreview').innerText(),/Enter MSI properties/)
  await args.fill('ADDLOCAL=Main,Viewer INSTALLDIR="C:\\Apps\\Editor"')
  assert.equal(await box('INSTALLDIR').isChecked(),true)
  assert.match(await page.locator('#installPreview').innerText(),/ADDLOCAL=Main,Viewer INSTALLDIR="C:\\Apps\\Editor"/)
  await shot('scan-msi')
  await aligned('#installMethod')
  await page.setViewportSize({width:390,height:844})
  await shot('scan-msi-mobile')
  await fits()
  await page.setViewportSize({width:1366,height:768})
  await click('Uninstallation')
  await page.getByRole('group',{name:'Properties'}).waitFor()
  assert.equal(await page.getByRole('group',{name:'Features'}).count(),0)
  await box('SERVER_URL').check()
  assert.equal(await page.locator('[data-key="Uninstallation arguments"]').inputValue(),'SERVER_URL=https://example.com')
  await shot('scan-msi-uninstall')
  // The failed check during the scan stays silent and leaves a way to try again.
  assert.ok(lookups>0)
  assert.equal(await page.getByText('The WinGet lookup failed').count(),0)
  await click('Check install scope with WinGet')
  await page.getByText('The WinGet lookup failed. Check your connection and try again.').waitFor()
  assert.equal(await page.locator('[data-key="Uninstallation arguments"]').inputValue(),'SERVER_URL=https://example.com')
  assert.equal(await box('SERVER_URL').isChecked(),true)
  online=true
  for(const where of ['Installation','Uninstallation']){
    await open('Claude Setup.exe',exeFixture(launcher,'','\0--silent\0'))
    await click('Package information')
    await page.locator('[data-key="Name"]').fill('Claude')
    await page.locator('[data-key="Publisher"]').fill('')
    await page.locator('[data-key="Version"]').fill('1.0')
    await click(where)
    const before=lookups
    assert.match(await page.locator('#scanFile').getAttribute('title'),/sends the package ID and version to GitHub/)
    await click('Scan Local File')
    // On Uninstallation a certain match switches to Installed app, which has no scan results.
    if(where==='Installation')await page.locator('#scanStatus').filter({hasText:'Test them'}).waitFor()
    const notice=page.getByText('WinGet lists Anthropic.Claude as a user install.')
    await notice.waitFor()
    assert.ok(lookups>before)
    if(where==='Installation')assert.equal(await page.locator('#wingetAct').innerText(),'Ask WinGet')
    await shot('scan-user-'+where)
    await click('Change install behaviour to User')
    await page.getByText('Package type changed to user install').waitFor()
    assert.equal(await notice.count(),0)
    if(where==='Installation'){
      assert.equal(await box('--silent').count(),1)
      await click('Uninstallation')
    }
    // WinGet lists an uninstall key, so removal uses the registered uninstaller. Every method stays available.
    const method=page.locator('#removeMethod')
    assert.equal(await method.locator('option:checked').innerText(),'Installed app')
    assert.equal(await page.locator('[data-key="Uninstall key"]').inputValue(),'AnthropicClaude')
    assert.match(await page.locator('#keySource').innerText(),/From Anthropic\.Claude on WinGet/)
    // The installer lists no publisher. Detection must still work from the key.
    await click('Detection')
    assert.equal(await page.locator('[data-key="Uninstall key"]').inputValue(),'AnthropicClaude')
    assert.match(await page.locator('#report').innerText(),/looks for the uninstall key AnthropicClaude in the/)
    assert.equal(await page.getByRole('button',{name:'Copy script'}).isEnabled(),true)
    await shot('scan-detection')
    await click('Uninstallation')
    await method.selectOption({label:'Executable'})
    await click('Scan Local File')
    await page.locator('#scanStatus').filter({hasText:'Test them'}).waitFor()
    assert.equal(await method.locator('option:checked').innerText(),'Executable')
  }
  // NSIS shows in the file itself, before any scan. The saved script gets the /S fallback.
  online=false
  await open('Plain.exe',exeFixture(launcher,'nullsoft'))
  await click('Uninstallation')
  await page.locator('#removeMethod').selectOption({label:'Installed app'})
  await page.getByText('EZADT adds /S if the app registers no silent uninstaller.').waitFor()
  await shot('scan-nsis')
  // Scans and lookups contact WinGet's index and manifests only.
  assert.deepEqual(errors,[])
  console.log('File scan, uninstall scan, user install notice, keyboard use, filter and narrow layout passed.')
}finally{
  await browser.close()
  server.close()
}
