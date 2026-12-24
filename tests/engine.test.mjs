import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import test from 'node:test'
import {buildSync} from 'esbuild'
import {fileURLToPath} from 'node:url'

const read=path=>readFileSync(new URL('../'+path,import.meta.url),'utf8')
// Run the same modules as the standalone page without loading its UI.
const engine=buildSync({
  entryPoints:[fileURLToPath(new URL('../packaging/state/session.js',import.meta.url))],
  bundle:true,write:false,format:'cjs',platform:'node'
})
const {createProject}=
  new Function('module',engine.outputFiles[0].text+'\nreturn module.exports')({})
const {projects}=JSON.parse(read('tests/fixtures/projects/1.json'))
const entry=path=>({path,file:new Blob([path])})

function restore({files,project}){
  const session=createProject()
  session.restore(files.toReversed().map(entry),project)
  return session
}

for(const fixture of projects)test('independent build snapshot for '+fixture.name,()=>{
  const session=restore(fixture)
  const other=restore(fixture)
  const {rules,state:input}=session
  const snapshot=session.build()
  assert.equal(snapshot.signature,session.buildSignature())
  const {project,deployment,entries}=snapshot.request
  assert.deepEqual(JSON.parse(JSON.stringify(project)),fixture.project)
  assert.deepEqual(entries.map(e=>e.path),fixture.files.toReversed())
  assert.deepEqual(deployment,rules.deploymentOptions())
  assert.equal(snapshot.detector.text,rules.scriptText())
  assert.deepEqual(snapshot.app,rules.intuneAppFields())
  assert.deepEqual(snapshot.program,rules.programFields())
  assert.deepEqual(snapshot.codes,rules.returnCodeRows())
  const report=rules.settingsText('checksum')
  const file=input.sourceFiles[input.primary]
  const path=input.files[input.primary]
  const replace=session.files.replacement(input.primary,new File([path],path.split('\\').pop()))
  assert.equal(replace(input.draft.metadata||{}).tone,'info')
  assert.notEqual(session.build().signature,snapshot.signature)
  session.settings.editField('Name','Changed')
  session.settings.editField('Installation arguments','/changed')
  session.settings.toggleUX('close')
  session.settings.saveExperience('event',0,{...input.events[0],title:'New title'})
  session.clear()
  assert.equal(other.build().signature,snapshot.signature)
  assert.deepEqual(JSON.parse(JSON.stringify(other.projectSettings())),fixture.project)
  assert.equal(snapshot.report('checksum'),report)
  assert.deepEqual(JSON.parse(JSON.stringify(project)),fixture.project)
  assert.equal(entries.find(e=>e.path===path).file,file)
})

test('a removed transform stays missing when a file reuses the path',()=>{
  const {files:sources,state:input,settings,build}=restore(projects.find(p=>p.name==='msi'))
  const transform=input.draft.transform
  sources.remove([transform])
  sources.add([entry('Corp.mst')])
  assert.equal(input.sourceFiles[transform],null)
  assert.ok(!input.active.includes(transform))
  assert.throws(build,/missing or empty/)
  settings.selectTransform(input.active.at(-1))
  assert.equal(build().request.deployment.transform,'Corp.mst')
})

test('failed validation and stale metadata cannot replace a file',()=>{
  const {files:sources,state:input}=restore(projects.find(p=>p.name==='msi'))
  const id=input.primary,original=input.sourceFiles[id],revision=sources.revision
  assert.throws(()=>sources.add([entry('new.txt'),entry('EDITOR.MSI')]),/share a Windows path/)
  assert.equal(sources.revision,revision)
  assert.equal(input.active.length,3)
  const delayed=sources.replacement(id,new File(['data'],'Changed.msi'))
  sources.add([entry('Other.msi')])
  assert.throws(()=>sources.replacement(id,new File(['data'],'OTHER.MSI')),/share a Windows path/)
  assert.equal(delayed(input.draft.metadata).tone,'warning')
  assert.equal(input.sourceFiles[id],original)
  assert.equal(input.files[id],'Editor.msi')
})

test('only build inputs invalidate a revision',()=>{
  const {state:input,files,settings,build}=restore(projects.find(p=>p.name==='ps1'))
  const signature=build().signature
  input.draft.ps.open=true
  input.draft.expanded=true
  assert.equal(build().signature,signature)
  settings.editField('Description','Edited')
  assert.notEqual(build().signature,signature)
  files.setMetadataPending(true)
  assert.throws(build,/Wait for the file details/)
})

test('a late file hash affects only checksum detection',async()=>{
  const {files,settings,build}=restore(projects.find(p=>p.name==='copy'))
  const hash='a'.repeat(64)
  settings.editField('File check','SHA-256',true)
  assert.throws(build,/Wait for the file checksum/)
  const pending=files.hashCopy(async()=>hash)
  settings.editField('File check','File exists',true)
  const before=build()
  await pending
  assert.equal(build().signature,before.signature)
  settings.editField('File check','SHA-256',true)
  const after=build()
  assert.notEqual(after.signature,before.signature)
  assert.ok(after.detector.text.includes(hash))
})
