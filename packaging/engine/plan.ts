// IDs are stable until the project is closed. Retain the names of removed
// dependencies for validation, but release their Blobs and never reuse their IDs.
type SourceEntry = { path: string; file: Blob }
type Sources = { files: string[]; active: number[]; sourceFiles: (Blob | null)[] }

function entriesFor({active, files, sourceFiles}: Sources): SourceEntry[] {
  return active.map(id => ({path: files[id].replaceAll('\\', '/'), file: sourceFiles[id]!}))
}

class ProjectSources implements Sources {
  readonly files: string[] = []
  readonly sourceFiles: (Blob | null)[] = []
  readonly active: number[] = []
  revision = 0

  add(items: SourceEntry[]) {
    checkFiles([...entriesFor(this), ...items])
    for (const {path, file} of items) {
      this.active.push(this.files.length)
      this.files.push(path.replaceAll('/', '\\'))
      this.sourceFiles.push(file)
    }
    this.revision++
  }

  // Check for collisions before reading metadata. Commit only when the reader
  // succeeds and the calling view still has the same target and file revision.
  replacement(id: number, path: string, file: Blob) {
    const entries = entriesFor(this)
    const index = this.active.indexOf(id)
    if (index < 0) throw Error('The file was removed. Add it again in Source files.')
    entries[index] = {path: path.replaceAll('\\', '/'), file}
    checkFiles(entries)
    const revision = this.revision
    return () => {
      if (revision !== this.revision) return false
      this.files[id] = path
      this.sourceFiles[id] = file
      this.revision++
      return true
    }
  }

  remove(ids: number[]) {
    const removed = new Set(ids)
    const keep = this.active.filter(id => !removed.has(id))
    this.active.splice(0, this.active.length, ...keep)
    for (const id of ids) this.sourceFiles[id] = null
    this.revision++
  }

  clear() {
    this.files.length = this.sourceFiles.length = this.active.length = 0
    this.revision++
  }
}

type Installer = 'msi' | 'msp' | 'exe' | 'ps1' | 'cmd' | 'copy' | 'custom'
type Draft = {
  method: Installer
  digest?: string
  args: Partial<Record<Installer, string>>
  removals: Partial<Record<Installer, {choice: number}>>
  stages: {items: unknown[]; editing: unknown}[]
}
type ProjectInputs = Sources & {
  values: Record<string, string>
  editedAppFields: Set<string>
  primary: number | null
  selectedRoots: Set<string>
  extraPaths: string[]
  customPackageName: string
  ux: {close: {on: boolean; interval: number}}
  events: unknown[]
  metadataPending: boolean
  draft?: Draft
  upgrade?: unknown
}

// Navigation, focus and expanded panels never participate in build identity.
function revisionKey(revision: number, project: ReturnType<typeof serializeProject>, digest?: string) {
  return JSON.stringify([revision, project, digest])
}

// Clone editable data once. Immutable Blobs can be shared with the worker.
// The deployment, saved settings and downloads must all describe this revision.
function prepareBuild(state: ProjectInputs, revision: number, format: number) {
  const {sourceFiles, upgrade, ...editable} = state
  const input = {...structuredClone(editable), sourceFiles: sourceFiles.slice()}
  const rules = deploymentRules(input)
  const [issue] = rules.downloadIssues()
  if (issue) throw Error(issue.reason)
  const entries = entriesFor(input)
  const settings = serializeProject(input, format)
  const deployment = rules.deploymentOptions()
  const inputSize = entries.reduce((total, entry) => total + entry.file.size, 0)
  return {
    signature: revisionKey(revision, settings, rules.verifyCopy() ? input.draft?.digest : undefined),
    request: {entries, deployment, project: settings},
    name: rules.packageName(),
    detector: {name: rules.scriptName(), text: rules.scriptText()},
    app: rules.intuneAppFields(),
    program: rules.programFields(),
    codes: rules.returnCodeRows(),
    close: input.ux.close,
    report: rules.settingsText,
    projectSize: inputSize + new Blob([JSON.stringify(settings)]).size
  }
}
