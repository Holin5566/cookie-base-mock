import { TMockRoute } from './types'
import { assertUniqueFixtureIds } from './utils/validate'

let registeredRoutes: TMockRoute[] = []

export const setMockRoutes = (routes: TMockRoute[]): void => {
	assertUniqueFixtureIds(routes)
	registeredRoutes = routes
}

// 累加式註冊：與既有 routes 合併並檢查 id 唯一性，供測試端多個 scenario 各自 register 使用
export const addMockRoutes = (routes: TMockRoute[]): void => {
	const merged = [...registeredRoutes, ...routes]
	assertUniqueFixtureIds(merged)
	registeredRoutes = merged
}

export const getMockRoutes = (): TMockRoute[] => registeredRoutes

export const getMockUrls = (): string[] => Array.from(new Set(registeredRoutes.map(route => route.url)))
