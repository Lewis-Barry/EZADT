import {spawnSync} from 'node:child_process'
import {readdirSync} from 'node:fs'
import {createRequire} from 'node:module'

function fail(message) {
  console.error(message)
  process.exit(1)
}

if (Number(process.versions.node.split('.')[0]) < 22) fail('Install Node.js 22 or later.')
const python = process.platform === 'win32' ? 'python' : 'python3'
if (spawnSync(python, ['-c', 'import sys; sys.exit(sys.version_info.major != 3)']).status !== 0) {
  fail(`Install Python 3 and make sure ${python} is on PATH.`)
}

process.chdir(import.meta.dirname)
const require = createRequire(import.meta.url)
function tool(name) {
  try {
    return require.resolve(name)
  } catch {
    fail(`Missing ${name}. Run npm install --no-save --package-lock=false typescript@5.9.3 playwright@1.66.1`)
  }
}

function run(...args) {
  const command = 'node ' + args.join(' ')
  console.log('\n' + command)
  const result = spawnSync(process.execPath, args, {stdio: 'inherit'})
  if (result.status !== 0) {
    fail(`${command} failed (${result.error?.message ?? result.signal ?? result.status}).`)
  }
}

const compiler = tool('typescript/bin/tsc')
tool('playwright')
run(compiler, '-p', 'jsconfig.json')
run('packaging/build.mjs')
run('packaging/site.cjs')
const tests = readdirSync('tests').filter(name => name.endsWith('.test.mjs'))
run('--test', ...tests.map(name => 'tests/' + name))
for (const suite of ['site-browser', 'browser', 'lifecycle-browser', 'scan-browser']) {
  run('tests/' + suite + '.mjs')
}
