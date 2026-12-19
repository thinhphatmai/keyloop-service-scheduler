import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test } from 'node:test'

test('loads only the env file for the selected environment', (t) => {
  const directory = mkdtempSync(join(tmpdir(), 'keyloop-env-'))
  t.after(() => rmSync(directory, { recursive: true, force: true }))

  writeFileSync(join(directory, '.env'), 'PORT=3100\nKEYLOOP_ENV_TEST_ONLY=base\n')
  writeFileSync(join(directory, '.env.development'), 'PORT=3101\n')
  writeFileSync(join(directory, '.env.test'), 'PORT=3102\n')

  const envModule = new URL('../src/config/env.ts', import.meta.url).href
  const tsxLoader = import.meta.resolve('tsx')
  const script = `import { env } from ${JSON.stringify(envModule)};
    console.log(JSON.stringify({ port: env.port, baseLoaded: process.env.KEYLOOP_ENV_TEST_ONLY ?? null }));`

  for (const [nodeEnv, port] of [['development', 3101], ['test', 3102]] as const) {
    const output = execFileSync(
      process.execPath,
      ['--import', tsxLoader, '--input-type=module', '--eval', script],
      { cwd: directory, env: { NODE_ENV: nodeEnv }, encoding: 'utf8' },
    )

    assert.deepEqual(JSON.parse(output), { port, baseLoaded: null })
  }
})
