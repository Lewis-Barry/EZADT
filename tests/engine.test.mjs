import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import test from 'node:test'
import {transform} from 'esbuild'

// Load just the engine and shared archive checks, without a wizard or a mock DOM.
const read=path=>readFileSync(new URL('../'+path,import.meta.url),'utf8')
const plan=await transform(read('packaging/engine/plan.ts'),{loader:'ts',target:'es2022'})
const {ProjectSources,prepareBuild,deploymentRules,mapProjectFiles}=new Function(
  read('packaging/core.js')+'\n'+read('packaging/engine/rules.js')+'\n'+plan.code+
  '\nreturn {ProjectSources,prepareBuild,deploymentRules,mapProjectFiles}'
)()
const {projects}=JSON.parse(read('tests/fixtures/projects/1.json'))
const entry=path=>({path,file:new Blob([path])})

function restore({files,project}){
  const sources=new ProjectSources()
  sources.add(files.toReversed().map(entry))
  const {target,values,edited,roots,draft,customPackageName,extraPaths,ux,events}=structuredClone(project)
  const id=path=>path==null?null:sources.files.indexOf(path)
  mapProjectFiles(draft,id)
  const input={...sources,primary:id(target),values,draft,customPackageName,extraPaths,ux,events,
    selectedRoots:new Set(roots),editedAppFields:new Set(edited),metadataPending:false}
  return {sources,input}
}

for(const fixture of projects)test('independent build snapshot for '+fixture.name,()=>{
  const {input,sources}=restore(fixture)
  const rules=deploymentRules(input)
  const snapshot=prepareBuild(input,sources.revision,1)
  const {project,deployment,entries}=snapshot.request
  assert.deepEqual(JSON.parse(JSON.stringify(project)),fixture.project)
  assert.deepEqual(entries.map(e=>e.path),fixture.files.toReversed())
  assert.deepEqual(deployment,rules.deploymentOptions())
  assert.equal(snapshot.detector.text,rules.scriptText())
  assert.deepEqual(snapshot.app,rules.intuneAppFields())
  assert.deepEqual(snapshot.program,rules.programFields())
  assert.deepEqual(snapshot.codes,rules.returnCodeRows())
  const report=rules.settingsText('checksum')
  const file=sources.sourceFiles[input.primary]
  const path=sources.files[input.primary]
  const replace=sources.replacement(input.primary,path,new Blob([path]))
  assert.equal(replace(),true)
  assert.notEqual(prepareBuild(input,sources.revision,1).signature,snapshot.signature)
  input.values.Name='Changed'
  input.draft.args[input.draft.method]='/changed'
  input.ux.close.on=!input.ux.close.on
  input.events[0].title='New title'
  sources.clear()
  assert.equal(snapshot.report('checksum'),report)
  assert.deepEqual(JSON.parse(JSON.stringify(project)),fixture.project)
  assert.equal(entries.find(e=>e.path===path).file,file)
})

test('a removed transform stays missing when a file reuses the path',()=>{
  const {sources,input}=restore(projects.find(p=>p.name==='msi'))
  const transform=input.draft.transform
  sources.remove([transform])
  sources.add([entry('Corp.mst')])
  assert.equal(sources.sourceFiles[transform],null)
  assert.ok(!sources.active.includes(transform))
  assert.throws(()=>prepareBuild(input,sources.revision,1),/missing or empty/)
  input.draft.transform=sources.active.at(-1)
  assert.equal(prepareBuild(input,sources.revision,1).request.deployment.transform,'Corp.mst')
})

test('failed validation and stale metadata cannot replace a file',()=>{
  const {sources,input}=restore(projects.find(p=>p.name==='msi'))
  const id=input.primary,original=sources.sourceFiles[id],revision=sources.revision
  assert.throws(()=>sources.add([entry('new.txt'),entry('EDITOR.MSI')]),/share a Windows path/)
  assert.throws(()=>sources.replacement(id,'corp.MST',new Blob(['data'])),/share a Windows path/)
  assert.equal(sources.revision,revision)
  assert.equal(sources.active.length,3)
  const delayed=sources.replacement(id,'Changed.msi',new Blob(['data']))
  sources.add([entry('new.txt')])
  assert.equal(delayed(),false)
  assert.equal(sources.sourceFiles[id],original)
  assert.equal(sources.files[id],'Editor.msi')
})

test('only build inputs invalidate a revision',()=>{
  const {input,sources}=restore(projects.find(p=>p.name==='ps1'))
  const build=()=>prepareBuild(input,sources.revision,1)
  const signature=build().signature
  input.draft.ps.open=true
  input.draft.expanded=true
  assert.equal(build().signature,signature)
  input.values.Description='Edited'
  assert.notEqual(build().signature,signature)
  input.metadataPending=true
  assert.throws(build,/Wait for the file details/)
})

test('a late file hash affects only checksum detection',()=>{
  const {input,sources}=restore(projects.find(p=>p.name==='copy'))
  const build=()=>prepareBuild(input,sources.revision,1)
  const before=build()
  input.draft.digest='a'.repeat(64)
  assert.equal(build().signature,before.signature)
  input.values['File check']='SHA-256'
  const after=build()
  assert.notEqual(after.signature,before.signature)
  assert.ok(after.detector.text.includes(input.draft.digest))
  delete input.draft.digest
  assert.throws(build,/Wait for the file checksum/)
})
