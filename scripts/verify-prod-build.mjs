import { lstat, readdir, readFile } from 'node:fs/promises'
import { extname, join, relative, resolve } from 'node:path'
import { parseArgs, promisify } from 'node:util'
import { brotliDecompress, gunzip } from 'node:zlib'

const defaultMarkers = [
	'MOCK_ENGINE_BUNDLE_CANARY',
	'MOCK_PANEL_BUNDLE_CANARY',
	'FIXTURE_BUNDLE_CANARY',
	'COOKIE_BASE_MOCK_UNMOCKED_REQUEST',
]
const textExtensions = new Set([
	'.js', '.cjs', '.mjs', '.jsx', '.ts', '.tsx', '.css', '.scss', '.html', '.htm',
	'.json', '.map', '.txt', '.rsc', '.body', '.meta', '.xml', '.svg',
])
const decompress = { '.gz': promisify(gunzip), '.br': promisify(brotliDecompress) }

async function* artifacts(directory, root = directory) {
	for (const entry of await readdir(directory, { withFileTypes: true })) {
		const path = join(directory, entry.name)
		if (entry.isSymbolicLink()) throw new Error(`Cannot verify symbolic link: ${relative(root, path)}`)
		if (entry.isDirectory()) {
			if (directory !== root || entry.name !== 'cache') yield* artifacts(path, root)
		} else if (entry.isFile()) {
			const encoding = extname(path).toLowerCase()
			const decode = Object.hasOwn(decompress, encoding) ? decompress[encoding] : undefined
			const extension = decode ? extname(path.slice(0, -encoding.length)).toLowerCase() : encoding
			if (textExtensions.has(extension)) yield { path, decode }
		}
	}
}

async function main() {
	const { values, positionals } = parseArgs({
		allowPositionals: true,
		options: { marker: { type: 'string', multiple: true }, help: { type: 'boolean' } },
	})

	if (values.help) {
		console.log('Usage: node scripts/verify-prod-build.mjs [build-directory] [--marker TEXT]...')
		return
	}
	if (positionals.length > 1 || values.marker?.some(marker => !marker.trim())) {
		throw new Error('Expected one build directory and nonempty --marker values.')
	}

	const root = resolve(positionals[0] ?? '.next')
	if (!(await lstat(root)).isDirectory()) throw new Error(`Not a build directory: ${root}`)
	const markers = [...new Set([...defaultMarkers, ...(values.marker ?? [])])]
	let scanned = 0
	let violations = 0

	for await (const { path, decode } of artifacts(root)) {
		const bytes = await readFile(path)
		const contents = decode ? await decode(bytes) : bytes
		scanned++
		for (const marker of markers) {
			if (!contents.includes(marker)) continue
			violations++
			console.error(`[verify:prod] ${relative(root, path)} contains marker ${JSON.stringify(marker)}`)
		}
	}

	if (!scanned) throw new Error(`No deployable text artifacts found in ${root}`)
	if (violations) {
		process.exitCode = 1
		return
	}
	console.log(`[verify:prod] Scanned ${scanned} artifact(s). No mock markers found.`)
}

main().catch(error => {
	console.error(`[verify:prod] ${error.message}`)
	process.exitCode = 1
})
