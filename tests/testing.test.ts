import assert from 'node:assert/strict'
import { test } from 'node:test'
import { createMockScenario, createUnmockedRequestGuard, UnmockedRequestError } from '../testing'

const url = '/api/items'
const fixtures = { all: [1, 2], owned: [1] }

test('the harness selects a declared method, URL and shallow body by specificity', async () => {
	const guard = createUnmockedRequestGuard()
	const list = createMockScenario(guard, url, fixtures, 'POST')
	list().reply('all')
	list({ owned: true }).reply('owned')
	assert.deepEqual(await guard.intercept({ url, method: 'post', body: '{"owned":true,"page":1}' }), { data: [1] })
	assert.deepEqual(await guard.intercept({ url, method: 'POST', body: { owned: false } }), { data: [1, 2] })
	guard.assertNoUnmockedRequests()
})

test('the harness rejects undeclared URLs, methods and bodies before transport', async () => {
	const guard = createUnmockedRequestGuard()
	const list = createMockScenario(guard, url, fixtures, 'POST')
	list({ owned: true }).reply('owned')

	for (const request of [
		{ url: '/api/items/123', method: 'POST' },
		{ url: '/api/items?other=1', method: 'POST' },
		{ url: 'https://other.invalid/api/items', method: 'POST' },
		{ url, method: 'GET' },
		{ url, method: 'POST', body: { owned: false } },
	]) {
		await assert.rejects(guard.intercept(request), (error: unknown) =>
			error instanceof UnmockedRequestError &&
			error.message.includes(`${request.method} ${request.url}`) &&
			error.message.includes(`Declared endpoints: POST ${url}`))
	}
	assert.throws(() => guard.assertNoUnmockedRequests(), /Unmocked HTTP request/)
	assert.throws(() => guard.assertNoUnmockedRequests(), /body mismatch: owned/)
})

test('a consumer swallowing a miss still fails the teardown assertion', async () => {
	const guard = createUnmockedRequestGuard()
	const request = async () => {
		try {
			return (await guard.intercept({ url })).data
		} catch {
			return []
		}
	}
	assert.deepEqual(await request(), [])
	assert.throws(() => guard.assertNoUnmockedRequests(), /GET \/api\/items/)
})

test('scenarios require a reply, reject unknown fixture IDs, and scope state per guard', async () => {
	const first = createUnmockedRequestGuard()
	const second = createUnmockedRequestGuard()
	const list = createMockScenario(first, url, fixtures)
	list()
	await assert.rejects(first.intercept({ url }), /Declared endpoints: \(none\)/)
	first.clear()
	assert.throws(() => list().reply('toString' as keyof typeof fixtures), /Unknown fixture/)
	list().reply('all')
	createMockScenario(second, url, fixtures)().reply('owned')
	assert.deepEqual(await Promise.all([first.intercept({ url }), second.intercept({ url })]), [
		{ data: [1, 2] }, { data: [1] },
	])
	first.clear()
	await assert.rejects(first.intercept({ url }), UnmockedRequestError)
	assert.deepEqual(await second.intercept({ url }), { data: [1] })
	second.assertNoUnmockedRequests()
})

test('fluent modifiers support each network behavior; reset keeps the fixture and remove drops it', async () => {
	const guard = createUnmockedRequestGuard()
	const list = createMockScenario(guard, url, fixtures)
	const selected = list().reply('all').slow(1)
	assert.deepEqual(await guard.intercept({ url }), { data: [1, 2] })
	selected.reply('owned').httpError(503)
	await assert.rejects(guard.intercept({ url }), { name: 'MockHttpError', status: 503 })
	list().reply('owned').apiError(7, 'Closed')
	assert.deepEqual(await guard.intercept({ url }), { data: [1], errorCode: 7, message: 'Closed' })
	list().reset()
	assert.deepEqual(await guard.intercept({ url }), { data: [1] })
	guard.assertNoUnmockedRequests()
	list().remove()
	await assert.rejects(guard.intercept({ url }), UnmockedRequestError)
})
