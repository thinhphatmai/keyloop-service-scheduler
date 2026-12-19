import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test } from 'node:test'

test('loads only the env file for the selected environment', (t) => {
  const directory = mkdtempSync(join(tmpdir(), 'keyloop-env-'))
  t.after(() => rmSync(directory, { recursive: true, force: true }))

  writeFileSync(
    join(directory, '.env'),
    'PORT=3100\nKEYLOOP_ENV_TEST_ONLY=base\n',
  )
  writeFileSync(
    join(directory, '.env.development'),
    [
      'PORT=3101',
      'POSTGRES_USER=dev_user',
      'POSTGRES_PASSWORD=dev@pass%',
      'POSTGRES_PORT=5432',
      'POSTGRES_DB=keyloop_dev',
    ].join('\n'),
  )
  writeFileSync(
    join(directory, '.env.test'),
    [
      'PORT=3102',
      'POSTGRES_USER=test_user',
      'POSTGRES_PASSWORD=test/pass',
      'POSTGRES_PORT=5433',
      'POSTGRES_DB=keyloop_test',
    ].join('\n'),
  )

  const envModule = new URL('../src/config/env.ts', import.meta.url).href
  const tsxLoader = import.meta.resolve('tsx')
  const script = `import { env } from ${JSON.stringify(envModule)};
    console.log(JSON.stringify({ port: env.port, database_url: env.database_url, base_loaded: process.env.KEYLOOP_ENV_TEST_ONLY ?? null }));`

  const cases = [
    [
      'development',
      3101,
      'postgresql://dev_user:dev%40pass%25@127.0.0.1:5432/keyloop_dev?schema=public',
    ],
    [
      'test',
      3102,
      'postgresql://test_user:test%2Fpass@127.0.0.1:5433/keyloop_test?schema=public',
    ],
  ] as const

  for (const [nodeEnv, port, databaseUrl] of cases) {
    const output = execFileSync(
      process.execPath,
      ['--import', tsxLoader, '--input-type=module', '--eval', script],
      {
        cwd: directory,
        env: {
          NODE_ENV: nodeEnv,
          DATABASE_URL: 'postgresql://example.invalid/other',
        },
        encoding: 'utf8',
      },
    )

    assert.deepEqual(JSON.parse(output), {
      port,
      database_url: databaseUrl,
      base_loaded: null,
    })
  }
})
