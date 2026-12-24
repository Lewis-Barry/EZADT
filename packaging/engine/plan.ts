import { deploymentRules } from './rules.js'
import { type Sources, entriesFor } from './sources.ts'
import { serializeProject } from '../project.js'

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

export { revisionKey, prepareBuild }
