// Shared by the browser UI, its dedicated worker and the Node interoperability test.
'use strict';
const MAX_FILES = 4000;
const MAX_ARCHIVE = 2e9; // Edge cannot read a Blob close to 2 GiB into memory for encryption.
const CONTENT = 'IntuneWinPackage/Contents/IntunePackage.intunewin';
const METADATA = 'IntuneWinPackage/Metadata/Detection.xml';

function validSegment(segment) {
  return segment.length > 0 && segment.length <= 255 &&
    !/[\\\/:*?"<>|\x00-\x1f\ufffe\uffff]|[. ]$|[\ud800-\udfff]/u.test(segment) &&
    !/^(?:con|prn|aux|nul|com[1-9¹²³]|lpt[1-9¹²³])(?:[ .]|$)/i.test(segment);
}
// NTFS compares one character at a time, so ß and SS stay separate.
const windowsKey = path => path.normalize('NFC').replace(/./gs, c => {
  const lower = c.toLowerCase();
  return lower.toUpperCase() === c.toUpperCase() ? lower : c;
});
// The package stores source files under Files/, which takes six characters of the path.
function checkFiles(entries,wrapped=false) {
  if (!entries.length) throw Error('Add a file or choose a folder.');
  if (entries.length > MAX_FILES + (wrapped?256:0)) throw Error('Choose up to 4,000 files.');
  const paths = new Set(), folders = new Set();
  let size = 0;
  for (const {path, file} of entries) {
    if (!path.split('/').every(validSegment) || path.length > (wrapped?1024:1018))
      throw Error('Rename this file or shorten its Windows path. ' + path);
    if (!(file instanceof Blob)) throw Error('Choose the source files again.');
    // ZIP32 stores each size in 32 bits. A larger file would record the wrong size.
    if (file.size > 0xffffffff) throw Error('This file is over 4 GB. Remove it or use the Microsoft Win32 Content Prep Tool. ' + path);
    const key = windowsKey(path);
    if (paths.has(key) || folders.has(key)) throw Error('Two items share a Windows path. Rename one of them. ' + path);
    for (let i = key.indexOf('/'); i >= 0; i = key.indexOf('/', i + 1)) {
      const parent = key.slice(0, i);
      if (paths.has(parent)) throw Error('A file and a folder share a name. Rename one of them. ' + path);
      folders.add(parent);
    }
    paths.add(key);
    size += file.size;
  }
  return size;
}
function checkSetup(entries, setup) {
  const entry = entries.find(e => e.path === setup);
  if (!entry) throw Error('Select a setup file.');
  if (!entry.file.size) throw Error('The setup file is empty. Choose a different file.');
  return entry;
}
// Detect-<name>.ps1 and <name>-Intune.txt add 11 characters, and Windows allows 255.
function outputName(name) {
  const base = name.trim().replace(/(?:\.intunewin)+$/i, '');
  if (!validSegment(base) || base.length > 244) throw Error('Enter a valid Windows filename without a folder path.');
  return base + '.intunewin';
}
function chooseSetup(entries) {
  const launcher = entries.find(e => /^Invoke-AppDeployToolkit\.exe$/i.test(e.path));
  if (launcher) return launcher.path;
  const root = entries.filter(e => !e.path.includes('/') && /\.(exe|msi|cmd|bat|ps1)$/i.test(e.path));
  return entries.length === 1 ? entries[0].path : root.length === 1 ? root[0].path : '';
}
// Windows PowerShell also recognises typographic apostrophes as string delimiters.
function psLiteral(text) {
  return "'" + String(text).replace(/['\u2018-\u201b]/g, c => c+c) + "'";
}

// System.Version ranks 1.2.3 below 1.2.3.0, so compare four parts on both sides.
const padVersion = version => version + '.0'.repeat(Math.max(0, 4 - version.split('.').length));
// Kept short for the detection script. Use only as the left side of a comparison.
const readVersion = property => `"$(${property}).0.0.0".Split('.')[0..3]-join'.'-as[version]`;

function terminationNames(input) {
  const names = new Map();
  for (const entry of input.split(/[,;\r\n]+/)) {
    const file = entry.trim();
    if (!file) continue;
    const name = file.replace(/\.exe$/i, '');
    if (!validSegment(name) || /[\[\]]/.test(name)) return [];
    const key = name.toLowerCase();
    if (!names.has(key)) names.set(key, name);
  }
  return [...names.values()];
}

function msiProperties(args) {
  return args?.trim()?' -AdditionalArgumentList '+psLiteral(args.trim()):'';
}
// Shared by the wizard preview and the generated script, so the preview shows what runs.
function installedAppUninstall(r) {
  const hive=r.scope==='User'?'HKEY_CURRENT_USER':'HKEY_LOCAL_MACHINE';
  const uninstall="Uninstall-ADTApplication -InstalledApplication $app -PassThru -IgnoreExitCodes '*' -ErrorAction Stop";
  return {
    // An uninstall key name is exact. Display names and publishers vary between releases.
    find:'$matchesFound = @(Get-ADTApplication '+(r.key?'':'-Name '+psLiteral(r.name)+' -NameMatch Exact ')+'-IncludeUpdatesAndHotfixes'+
      ' | Where-Object { '+(r.key?'$_.PSChildName -eq '+psLiteral(r.key)+' -and ':r.vendor?'$_.Publisher -eq '+psLiteral(r.vendor)+' -and ':'')+
      '$_.PSPath -like '+psLiteral('*Registry::'+hive+'\\*')+' })',
    select:'$app = $matchesFound[0]',
    // Many NSIS apps register no silent uninstaller. Theirs still accept /S.
    run:'$removed = '+(r.nsis?'if ($app.WindowsInstaller -or $app.QuietUninstallStringFilePath) { '+uninstall+' } else { '+uninstall+" -AdditionalArgumentList '/S' }":uninstall)
  };
}
function matchingMsiUninstall(args) {
  return 'Start-ADTMsiProcess -Action Uninstall -ProductCode $matchedProducts[0]'+msiProperties(args)+' -ErrorAction Stop';
}
