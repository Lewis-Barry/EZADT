import assert from 'node:assert/strict'
import {spawnSync} from 'node:child_process'
import {test} from 'node:test'

test('verification stops before building when Python is unavailable', () => {
  const result = spawnSync(process.execPath, ['check.mjs'], {
    cwd: new URL('../', import.meta.url),
    env: {PATH: ''},
    encoding: 'utf8'
  })
  assert.equal(result.status, 1)
  assert.match(result.stderr, /Install Python 3/)
})
