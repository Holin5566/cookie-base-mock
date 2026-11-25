import assert from 'node:assert/strict'
import { afterEach, test } from 'node:test'
import { addMockRoutes, getMockRoutes, setMockRoutes } from '../registry'
import { executeMock, MockHttpError, resolveMock, resolveMockResponse } from '../resolver'
import { MOCK_COOKIE_NAME } from '../utils/cookie'
import { mockSelectionKey, serializeMockRequestBody } from '../utils/keys'

const url = '/api/items'
const routes = [
	{ id: 'default', url, response: 'default' },
	{ id: 'category', url, request: { category: 'books' }, response: 'books' },
	{ id: 'exact', url, request: { category: 'books', owned: true }, response: 'owned books' },
]
const wildcard = mockSelectionKey(url)
const selection = { [wildcard]: { behavior: 'normal' as const } }

afterEach(() => setMockRoutes([]))

test('runtime matches URL segment boundaries and chooses the most specific body pattern', () => {
	setMockRoutes(routes)
	assert.equal(resolveMock({ url, body: '{"owned":true,"category":"books","page":1}' }, selection)?.route.id, 'exact')
	assert.equal(resolveMock({ url: 'api/items/search', body: { category: 'books' } }, selection)?.route.id, 'category')
	assert.equal(resolveMock({ url, body: { category: 'books', owned: 'true' } }, selection)?.route.id, 'category')
	assert.equal(resolveMock({ url, body: 'not-json' }, selection)?.route.id, 'default')
	assert.equal(resolveMock({ url: '/api/items-other' }, selection), null)
	assert.equal(resolveMock({ url: '/prefix/api/items' }, selection), null)
	assert.equal(resolveMock({ url }, {}), null)
})

test('exact body and route body selections outrank wildcard fixture overrides', () => {
	setMockRoutes(routes)
	const pattern = mockSelectionKey(url, serializeMockRequestBody({ category: 'books' }))
	const exact = mockSelectionKey(url, serializeMockRequestBody({ page: 1, category: 'books' }))
	const configured = {
		[wildcard]: { behavior: 'normal', fixture: 'default' },
		[pattern]: { behavior: 'httpError', status: 503 },
		[exact]: { behavior: 'apiError', fixture: 'exact', errorCode: 123 },
	} as const

	assert.deepEqual(resolveMock({ url, body: { category: 'books', page: 2 } }, configured), {
		route: routes[1], selection: configured[pattern],
	})
	assert.deepEqual(resolveMock({ url, body: { category: 'books', page: 1 } }, configured), {
		route: routes[2], selection: configured[exact],
	})
	assert.equal(resolveMock({ url, body: { page: 1 } }, configured)?.route.id, 'default')
})

test('forced fixture stays within the configured route URL', t => {
	setMockRoutes([...routes, { id: 'child', url: '/api/items/details', response: 'child' }])
	const warn = t.mock.method(console, 'warn', () => {})
	const resolution = resolveMock({ url: '/api/items/details' }, {
		[wildcard]: { behavior: 'normal', fixture: 'child' },
	})
	assert.equal(resolution?.route.id, 'default')
	assert.equal(warn.mock.callCount(), 1)
})

test('registry rejects duplicate IDs on the same URL without changing registered routes', () => {
	setMockRoutes(routes)
	assert.throws(() => addMockRoutes([routes[0]]), /duplicate fixture/)
	assert.deepEqual(getMockRoutes(), routes)
	const elsewhere = { ...routes[0], url: '/api/other' }
	addMockRoutes([elsewhere])
	assert.deepEqual(getMockRoutes(), [...routes, elsewhere])
})

test('runtime returns null on an unselected request so caller can fall back', async () => {
	setMockRoutes(routes)
	const cookie = `other=value; ${MOCK_COOKIE_NAME}=${encodeURIComponent(JSON.stringify(selection))}`
	assert.deepEqual(await resolveMockResponse({ url }, cookie), { data: 'default' })
	assert.equal(await resolveMockResponse({ url: '/api/unregistered' }, cookie), null)
	assert.equal(await resolveMockResponse({ url }), null)
	assert.equal(await resolveMockResponse({ url }, `${MOCK_COOKIE_NAME}=%invalid`), null)
})

test('normal and slow return the fixture, with slow waiting for the configured delay', async () => {
	assert.deepEqual(await executeMock({ route: routes[0], selection: { behavior: 'normal' } }), { data: 'default' })
	const start = performance.now()
	const response = await executeMock({ route: routes[0], selection: { behavior: 'slow', delayMs: 25 } })
	assert.ok(performance.now() - start >= 20)
	assert.deepEqual(response, { data: 'default' })
})

test('HTTP errors reject with status, while API errors resolve with the business error', async () => {
	await assert.rejects(executeMock({ route: routes[0], selection: { behavior: 'httpError', status: 429 } }), {
		name: 'MockHttpError', status: 429, response: { status: 429, data: { errorCode: 429, message: 'Mocked HTTP 429' } },
	})
	await assert.rejects(executeMock({ route: routes[0], selection: { behavior: 'httpError' } }), (error: unknown) =>
		error instanceof MockHttpError && error.status === 500 && error.code === 'MOCK_ENGINE_BUNDLE_CANARY')
	assert.deepEqual(await executeMock({
		route: routes[0], selection: { behavior: 'apiError', errorCode: 22, message: 'Fixture rejected' },
	}), { data: 'default', errorCode: 22, message: 'Fixture rejected' })
	assert.deepEqual(await executeMock({ route: routes[0], selection: { behavior: 'apiError' } }), {
		data: 'default', errorCode: -1, message: '',
	})
})
