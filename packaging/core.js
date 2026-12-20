// Shared by the browser UI, its dedicated worker and the Node interoperability test.
'use strict';
const MAX_BYTES = 128 * 1024 * 1024;
const MAX_FILES = 4000;
const CONTENT = 'IntuneWinPackage/Contents/IntunePackage.intunewin';
const METADATA = 'IntuneWinPackage/Metadata/Detection.xml';

function validSegment(segment) {
  return segment.length > 0 && segment.length <= 255 &&
    !/[\\\/:*?"<>|\x00-\x1f\ufffe\uffff]|[. ]$|[\ud800-\udfff]/u.test(segment) &&
    !/^(?:con|prn|aux|nul|com[1-9¹²³]|lpt[1-9¹²³])(?:[ .]|$)/i.test(segment);
}
function checkFiles(entries,wrapped=false) {
  if (!entries.length) throw Error('Add a file or choose a folder.');
  if (entries.length > MAX_FILES + (wrapped?256:0)) throw Error('Choose up to 4,000 files.');
  const paths = new Set(), folders = new Set();
  let size = 0;
  for (const {path, file} of entries) {
    if (!path.split('/').every(validSegment) || path.length > 1024)
      throw Error('Rename this file or shorten its Windows path. ' + path);
    if (!(file instanceof Blob)) throw Error('Choose the source files again.');
    const key = path.normalize('NFC').toUpperCase();
    if (paths.has(key) || folders.has(key)) throw Error('Two items share a Windows path. Rename one of them. ' + path);
    for (let i = key.indexOf('/'); i >= 0; i = key.indexOf('/', i + 1)) {
      const parent = key.slice(0, i);
      if (paths.has(parent)) throw Error('A file and a folder share a name. Rename one of them. ' + path);
      folders.add(parent);
    }
    paths.add(key);
    size += file.size;
    if (size > MAX_BYTES + (wrapped?32*1024*1024:0)) throw Error('Choose files totalling 128 MiB or less.');
  }
  return size;
}
function checkSetup(entries, setup) {
  const entry = entries.find(e => e.path === setup);
  if (!entry) throw Error('Select a setup file.');
  if (!entry.file.size) throw Error('The setup file is empty. Choose a different file.');
  return entry;
}
function outputName(name) {
  const base = name.trim().replace(/(?:\.intunewin)+$/i, '');
  if (!validSegment(base) || base.length > 245) throw Error('Enter a valid Windows filename without a folder path.');
  return base + '.intunewin';
}
function chooseSetup(entries) {
  const launcher = entries.find(e => /^Invoke-AppDeployToolkit\.exe$/i.test(e.path));
  if (launcher) return launcher.path;
  const root = entries.filter(e => !e.path.includes('/') && /\.(exe|msi|cmd|bat|ps1)$/i.test(e.path));
  return entries.length === 1 ? entries[0].path : root.length === 1 ? root[0].path : '';
}
function sampleEntries() {
  // Explicit manual test fixture. The browser never executes these files.
  const marker = '%ProgramData%\\IntuneAppPackager-PoC\\installed-v1.txt';
  const data = {
    'Install.cmd': [
      '@echo off','setlocal','set "dest=' + marker + '"',
      'if not exist "%ProgramData%\\IntuneAppPackager-PoC\\" mkdir "%ProgramData%\\IntuneAppPackager-PoC" || exit /b 1',
      'if not exist "%dest%" copy /y "%~dp0Files\\marker.txt" "%dest%" >nul',
      'fc /b "%dest%" "%~dp0Files\\marker.txt" >nul 2>&1 || exit /b 1','exit /b 0'
    ],
    'Uninstall.cmd': [
      '@echo off','setlocal','set "dest=' + marker + '"','if not exist "%dest%" exit /b 0',
      'fc /b "%dest%" "%~dp0Files\\marker.txt" >nul 2>&1 || exit /b 1',
      'del "%dest%"','if exist "%dest%" exit /b 1','exit /b 0'
    ],
    'Files/marker.txt': ['Intune App Packager local package test v1']
  };
  return Object.entries(data).map(([path,lines])=>({path,file:new File([lines.join('\r\n')+'\r\n'],path.split('/').pop())}));
}

// Windows PowerShell also recognises typographic apostrophes as string delimiters.
function psLiteral(text) {
  return "'" + String(text).replace(/['\u2018-\u201b]/g, c => c+c) + "'";
}
