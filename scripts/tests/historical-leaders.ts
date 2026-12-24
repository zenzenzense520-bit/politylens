import assert from 'node:assert/strict'
import { historicalLeaders } from '../../src/data/historicalLeaders'
import { leaderFor } from '../../src/data/leaders'

// 修改：核对七个年份中所有同属一个政权的面，防止更名、分治或年内交接导致误配。
interface Feature { properties: { ADMIN_NAME?: string; LEADER?: string; LEADER_SOURCE_URL?: string } }
export function checkHistoricalLeaders(snapshots: { year: number; geo: { features: Feature[] } }[]) {
  const expected = new Map(historicalLeaders)
  for (const year of [1966, 1995]) expected.set(year + ":People's Republic of China", leaderFor('china-' + year)!)
  assert.equal(expected.size, 84)
  for (const year of [1960, 1965, 1966, 1978, 1992, 1994, 1995]) {
    const features = snapshots.find(row => row.year === year)!.geo.features
    const keys = new Set<string>()
    for (const { properties } of features) {
      const key = year + ':' + properties.ADMIN_NAME
      const record = expected.get(key)
      if (!record) continue
      assert.match(record.sourceUrl, /^https:\/\//)
      assert.equal(properties.LEADER, record.leader, key)
      assert.equal(properties.LEADER_SOURCE_URL, record.sourceUrl, key)
      keys.add(key)
    }
    assert.equal(keys.size, 12, String(year))
  }
  assert.match(expected.get('1966:Federal Republic of Germany')!.leader, /艾哈德、基辛格/)
  assert.match(expected.get('1966:German Democratic Republic')!.leader, /乌布利希/)
  assert.match(expected.get('1994:South Africa')!.leader, /德克勒克、曼德拉/)
  assert.match(expected.get('1994:Ukraine')!.leader, /克拉夫丘克、库奇马/)
}
