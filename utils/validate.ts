import { TMockRoute } from '../types'

export const assertUniqueFixtureIds = (routes: TMockRoute[]): void => {
	const result = routes.reduce(
		(acc, route) => {
			const key = `${route.url}::${route.id}`
			if (acc.seen.has(key)) {
				return {
					seen: acc.seen,
					duplicates: [...acc.duplicates, key],
				}
			}
			acc.seen.add(key)
			return acc
		},
		{
			seen: new Set<string>(),
			duplicates: [] as string[],
		}
	)

	if (result.duplicates.length > 0) {
		throw new Error(`[mock] duplicate fixture id(s): ${result.duplicates.join(', ')}`)
	}
}
