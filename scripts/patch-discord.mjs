// GHSA-mrhx-c7xc-m3w5, adapted from colinhacks/zod@a0ebf97.
// v3 Map has no upper bound. Unbounded schemas still require input limits.
import { readFileSync, writeFileSync } from 'node:fs'
import { createHash } from 'node:crypto'
import { join } from 'node:path'

const sdk = 'node_modules/@discord/embedded-app-sdk'
const nested = 'node_modules/zod'
const read = (path) => readFileSync(join(sdk, path), 'utf8')
for (const [dir, version] of [
  ['.', '2.5.0'],
  [nested, '3.25.76'],
]) {
  if (JSON.parse(read(join(dir, 'package.json'))).version !== version)
    throw Error(
      'Discord security patch requires ' +
        dir +
        ' ' +
        version +
        ' under ' +
        sdk +
        '; review upstream before updating',
    )
}
const files = {
  'output/lib/zod/lib/index.mjs':
    '3030E5B032805870BB4A8674E36FD916885552832E52C6A0F2465A929ECEC231',
  'output/lib/zod/lib/index.cjs':
    'FEB2389D716AC303C1E7DF76DF1D7C4C4D7FB35D5AEF3456D43718B68CF46AA1',
  'node_modules/zod/v3/types.js':
    '9763A2938F0E7F983363EF4BF6530E7583E3F2D54F8A4A6684EFAD58FEBC6E8E',
  'node_modules/zod/v3/types.cjs':
    '06487CC05ED45C5DD29789BF0AA75734D1CE06592A7F2665BA4CA90A68E8A3E1',
}
const changes = Object.entries(files).map(([path, hash]) => {
  const source = read(path)
  const invalid = path.endsWith('types.cjs')
    ? 'parseUtil_js_1.INVALID'
    : 'INVALID'
  const edits = ['exactLength', 'maxLength', 'maxSize'].map((key) => {
    const before =
      'message: def.' +
      key +
      '.message,\n                });\n                status.dirty();'
    const after = before.replace(
      'status.dirty();',
      key === 'exactLength'
        ? 'if (tooBig) return ' + invalid + ';\n                status.dirty();'
        : 'return ' + invalid + ';',
    )
    return { before, after }
  })
  const original = edits.reduce((s, e) => s.replace(e.after, e.before), source)
  if (
    createHash('sha256').update(original).digest('hex').toUpperCase() !== hash
  )
    throw Error('Discord Zod integrity mismatch: ' + path)
  const patched = edits.reduce((s, e) => {
    if (s.split(e.before).length !== 2)
      throw Error('Unexpected Zod layout: ' + path)
    return s.replace(e.before, e.after)
  }, original)
  if (source !== original && source !== patched)
    throw Error('Partial Discord Zod patch: ' + path)
  return { path, source, patched }
})
for (const { path, source, patched } of changes) {
  if (process.argv.includes('--check')) {
    if (source !== patched)
      throw Error('Unpatched Discord dependency: ' + path + '; run npm ci')
  } else if (source !== patched) writeFileSync(join(sdk, path), patched)
}
