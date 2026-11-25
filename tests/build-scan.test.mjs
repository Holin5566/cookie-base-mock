import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { mkdtempSync, mkdirSync, rmSync, symlinkSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { test } from 'node:test'
import { fileURLToPath } from 'node:url'
import { brotliCompressSync, gzipSync } from 'node:zlib'

const script = fileURLToPath(new URL('../scripts/verify-prod-build.mjs', import.meta.url))

function build(t) {
	const root = mkdtempSync(join(tmpdir(), 'mock-build-'))
	t.after(() => rmSync(root, { recursive: true, force: true }))
	return {
		root,
		write(path, contents) {
			const file = join(root, path)
			mkdirSync(dirname(file), { recursive: true })
			writeFileSync(file, contents)
		},
		run: (...args) => spawnSync(process.execPath, [script, root, ...args], { encoding: 'utf8' }),
	}
}

test('clean server and client artifacts pass; root build cache is skipped', t => {
	const output = build(t)
	output.write('cache/compiler/chunk.js', 'MOCK_ENGINE_BUNDLE_CANARY')
	output.write('server/app/home.html', '<p>Hello</p>')
	output.write('static/chunks/app.js', 'export const clean = true;')
	const result = output.run()
	assert.equal(result.status, 0, result.stderr)
	assert.match(result.stdout, /Scanned 2 artifact/)
})

test('scan rejects engine, panel, fixture and test boundary markers including compressed output', t => {
	const output = build(t)
	output.write('server/app/home.rsc', 'MOCK_ENGINE_BUNDLE_CANARY')
	output.write('static/chunks/app.js.map', '{"source":"COOKIE_BASE_MOCK_UNMOCKED_REQUEST"}')
	output.write('static/chunks/app.js.gz', gzipSync('console.log("MOCK_PANEL_BUNDLE_CANARY")'))
	output.write('server/pages/test.html.br', brotliCompressSync('<p>FIXTURE_BUNDLE_CANARY</p>'))
	output.write('server/pages/hidden.json', '{"mock":"APP_SPECIFIC_SENTINEL"}')
	const result = output.run('--marker', 'APP_SPECIFIC_SENTINEL')
	assert.equal(result.status, 1)
	for (const path of ['home.rsc', 'app.js.map', 'app.js.gz', 'test.html.br', 'hidden.json']) {
		assert.ok(result.stderr.includes(path), result.stderr)
	}
})

test('an empty, missing or unverifiable build never passes', t => {
	const output = build(t)
	const empty = output.run()
	assert.equal(empty.status, 1)
	assert.match(empty.stderr, /No deployable text artifacts/)

	const missing = spawnSync(process.execPath, [script, join(output.root, 'missing')], { encoding: 'utf8' })
	assert.equal(missing.status, 1)
	assert.match(missing.stderr, /ENOENT/)

	output.write('bad.js.gz', 'not gzip')
	assert.equal(output.run().status, 1)
	rmSync(join(output.root, 'bad.js.gz'))

	output.write('clean.js', 'OK')
	symlinkSync('clean.js', join(output.root, 'linked.js'))
	const linked = output.run()
	assert.equal(linked.status, 1)
	assert.match(linked.stderr, /Cannot verify symbolic link/)
})

test('invalid command arguments fail closed', t => {
	const output = build(t)
	output.write('clean.js', 'OK')
	assert.equal(output.run('--marker', ' ').status, 1)
	assert.equal(output.run('--unknown').status, 1)
	assert.equal(output.run('extra-directory').status, 1)
})
