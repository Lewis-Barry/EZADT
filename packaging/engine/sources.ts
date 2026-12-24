import { checkFiles } from '../core.js'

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

export { entriesFor, type Sources, ProjectSources }
