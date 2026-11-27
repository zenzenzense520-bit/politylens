import { driScore, capacityScore } from '../utils/scoring'
import { calculatePp } from '../utils/powerEquation'
import { eiuFor, type WorldBankDataset } from '../data/observations'
import { vdemFor, type VdemDataset } from '../data/vdem'
import { nmcFor, type NmcDataset } from '../api/nmc'
import { codingFor } from '../data/ppCoding'
import { leaderFor } from '../data/leaders'
import { regimes as historicalRegimes } from '../data/regimes'
import type {
  CampaignSnapshot,
  CampaignState,
  CapValues,
  DiploStatus,
  DriValues,
  IntegrationStatus,
  LawConfig,
  MapFeaturePath,
  NationalFocus,
  NationalSpirit,
  PolityState,
  TechCivicSlot,
  WonderProject,
} from './types'

export const MAP_WIDTH = 1600
export const MAP_HEIGHT = 740

export interface LoadedScenarioGeo {
  year: number
  features: MapFeaturePath[]
  adminStats: Record<string, { area: number; leader: string; statuses: Set<string>; primaryDisplay: string; cx: number; cy: number }>
}

const geoCache = new Map<number, LoadedScenarioGeo>()

const ADMIN_ISO_HINTS: Array<[RegExp, string]> = [
  [/^(People's Republic of China|Republic of China|Qing|China)/i, 'CHN'],
  [/^(United States|USA)/i, 'USA'],
  [/^(Soviet Union|USSR)/i, 'SUN'],
  [/^(Russian Federation|Russian Empire|Russia)/i, 'RUS'],
  [/^(German|Weimar|Nazi|West Germany|Federal Republic of Germany)/i, 'DEU'],
  [/^(Empire of Japan|Japan)/i, 'JPN'],
  [/^(United Kingdom|British Empire|Great Britain)/i, 'GBR'],
  [/^(French|France)/i, 'FRA'],
  [/^(India|British India|Republic of India)/i, 'IND'],
  [/^(South Korea|Republic of Korea)/i, 'KOR'],
  [/^(Brazil)/i, 'BRA'],
  [/^(South Africa|Union of South Africa)/i, 'ZAF'],
  [/^(Ukraine)/i, 'UKR'],
  [/^(Italy|Kingdom of Italy)/i, 'ITA'],
  [/^(Poland|Second Polish Republic)/i, 'POL'],
  [/^(Turkey|Ottoman)/i, 'TUR'],
  [/^(Spain)/i, 'ESP'],
  [/^(Canada)/i, 'CAN'],
  [/^(Australia)/i, 'AUS'],
  [/^(Mexico)/i, 'MEX'],
  [/^(Argentina)/i, 'ARG'],
  [/^(Iran|Persia)/i, 'IRN'],
  [/^(Saudi Arabia)/i, 'SAU'],
  [/^(Egypt)/i, 'EGY'],
  [/^(Indonesia)/i, 'IDN'],
]

function inferIso(adminName: string, year: number): string | null {
  for (const [re, iso] of ADMIN_ISO_HINTS) {
    if (re.test(adminName)) {
      if (iso === 'SUN' && (year < 1922 || year > 1991)) return 'RUS'
      return iso
    }
  }
  return null
}

function projectPoint(lon: number, lat: number): [number, number] {
  const clampedLat = Math.max(-84, Math.min(84, lat))
  const x = ((lon + 180) / 360) * MAP_WIDTH
  const y = ((85 - clampedLat) / 169) * MAP_HEIGHT
  return [x, y]
}

// Split rings that cross the ±180° antimeridian so SVG fill never stretches horizontally across the globe.
function splitAntimeridianRing(ring: number[][]): number[][][] {
  if (!ring.length) return []
  const segments: number[][][] = [[]]
  let current = segments[0]
  for (let i = 0; i < ring.length; i++) {
    const pt = ring[i]
    if (i > 0) {
      const prev = ring[i - 1]
      if (Math.abs(pt[0] - prev[0]) > 180) {
        current = []
        segments.push(current)
      }
    }
    current.push(pt)
  }
  return segments.filter(seg => seg.length >= 3)
}

function geometryToSvgPath(geometry: { type: string; coordinates: any }): { d: string; cx: number; cy: number } {
  if (!geometry || !geometry.coordinates) return { d: '', cx: 800, cy: 370 }
  const polygons = geometry.type === 'Polygon' ? [geometry.coordinates] : geometry.type === 'MultiPolygon' ? geometry.coordinates : []
  const parts: string[] = []
  let bestScore = -1
  let bestCx = 800
  let bestCy = 370

  for (const poly of polygons) {
    for (let rIdx = 0; rIdx < poly.length; rIdx++) {
      const subRings = splitAntimeridianRing(poly[rIdx])
      for (const seg of subRings) {
        let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity
        const cmds: string[] = []
        for (let i = 0; i < seg.length; i++) {
          const [x, y] = projectPoint(seg[i][0], seg[i][1])
          if (x < minX) minX = x
          if (x > maxX) maxX = x
          if (y < minY) minY = y
          if (y > maxY) maxY = y
          cmds.push(`${i === 0 ? 'M' : 'L'}${x.toFixed(1)},${y.toFixed(1)}`)
        }
        cmds.push('Z')
        parts.push(cmds.join(''))
        if (rIdx === 0) {
          const boxArea = (maxX - minX) * (maxY - minY)
          if (boxArea > bestScore) {
            bestScore = boxArea
            bestCx = (minX + maxX) / 2
            bestCy = (minY + maxY) / 2
          }
        }
      }
    }
  }

  return { d: parts.join(' '), cx: bestCx, cy: bestCy }
}

function mapStatusToIntegration(status: string): IntegrationStatus {
  if (status === 'colony') return 'colony'
  if (status === 'puppet') return 'puppet'
  if (status === 'de_facto_control') return 'unintegrated'
  return 'integrated'
}

export async function loadScenarioGeo(year: number): Promise<LoadedScenarioGeo> {
  const cached = geoCache.get(year)
  if (cached) return cached

  const decade = Math.floor(year / 10) * 10
  const url = `/data/cliopatria/snapshots/${decade}s/world_${year}.geojson`
  const resp = await fetch(url)
  if (!resp.ok) throw new Error(`无法加载 ${year} 年 ClioPatria 快照 (HTTP ${resp.status})`)
  const geo = await resp.json()

  const features: MapFeaturePath[] = []
  const adminStats: LoadedScenarioGeo['adminStats'] = {}

  geo.features.forEach((feat: any, idx: number) => {
    const p = feat.properties || {}
    const adminName = String(p.ADMIN_NAME || p.DISPLAY_NAME || p.NAME || `Polity_${idx}`)
    const displayName = String(p.DISPLAY_NAME || p.NAME || adminName)
    const territorialStatus = String(p.TERRITORIAL_STATUS || 'sovereign')
    const area = Number(p.Area) || 10000
    const leader = p.LEADER && p.LEADER !== '领导人资料待补充' ? String(p.LEADER) : ''
    const { d, cx, cy } = geometryToSvgPath(feat.geometry)
    if (!d) return

    const integration = mapStatusToIntegration(territorialStatus)
    features.push({
      uid: `f_${year}_${idx}`,
      adminName,
      displayName,
      initialOwner: adminName,
      owner: adminName,
      territorialStatus,
      integration,
      d,
      cx,
      cy,
      area,
      leader,
      wikipediaUrl: String(p.WIKIPEDIA_URL || ''),
    })

    if (!adminStats[adminName]) {
      adminStats[adminName] = { area: 0, leader, statuses: new Set(), primaryDisplay: displayName, cx, cy }
    }
    const stat = adminStats[adminName]
    stat.area += area
    stat.statuses.add(territorialStatus)
    if (!stat.leader && leader) stat.leader = leader
    if (territorialStatus === 'sovereign' || territorialStatus === 'metropole') {
      stat.primaryDisplay = displayName
      stat.cx = cx
      stat.cy = cy
    }
  })

  const loaded = { year, features, adminStats }
  geoCache.set(year, loaded)
  return loaded
}

function clamp(v: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, v))
}

function defaultDri(vdemVal: number | null, eiuScore: number | null): DriValues {
  const base = eiuScore !== null ? eiuScore : vdemVal !== null ? vdemVal * 10 : 4.2
  return {
    competition: Number(clamp(base * 0.98, 0.5, 9.8).toFixed(1)),
    pluralism: Number(clamp(base * 0.95, 0.5, 9.8).toFixed(1)),
    liberties: Number(clamp(base * 1.02, 0.5, 9.8).toFixed(1)),
    ruleOfLaw: Number(clamp(base * 0.96, 0.5, 9.8).toFixed(1)),
    checks: Number(clamp(base * 0.92, 0.5, 9.8).toFixed(1)),
    participation: Number(clamp(base * 1.05, 1.0, 9.8).toFixed(1)),
    localDemocracy: Number(clamp(base * 0.9, 0.5, 9.8).toFixed(1)),
    inclusion: Number(clamp(base * 0.98, 0.5, 9.8).toFixed(1)),
  }
}

function defaultCap(area: number, wgiGe: number | null): CapValues {
  const geBase = wgiGe !== null ? clamp((wgiGe + 2.5) * 2, 1.5, 9.5) : clamp(4.5 + Math.log10(Math.max(1000, area)) * 0.45, 3.2, 8.2)
  return {
    administration: Number(clamp(geBase, 1, 9.8).toFixed(1)),
    fiscal: Number(clamp(geBase * 0.95, 1, 9.8).toFixed(1)),
    law: Number(clamp(geBase * 0.93, 1, 9.8).toFixed(1)),
    integrity: Number(clamp(geBase * 0.88, 1, 9.8).toFixed(1)),
    services: Number(clamp(geBase * 0.94, 1, 9.8).toFixed(1)),
  }
}

function eraNameForYear(year: number): string {
  if (year < 1918) return '帝国与大战时代'
  if (year < 1939) return '战间期动荡时代'
  if (year < 1946) return '全面战争时代'
  if (year < 1991) return '冷战格局时代'
  if (year < 2015) return '全球化与多极时代'
  return '信息与地缘竞争时代'
}

function initialLawsFor(driScoreVal: number, year: number): LawConfig {
  const regimeType = driScoreVal >= 6.5 ? '宪政民主制' : driScoreVal >= 4 ? '威权半开放体制' : '高度集权体制'
  const conscription = year >= 1937 && year <= 1945 ? '广泛征兵' : '志愿兵役制'
  const economy = year >= 1938 && year <= 1945 ? '部分战争动员' : '平时民用经济'
  const trade = year >= 1995 ? '开放自由贸易' : '有限出口管制'
  return { regimeType, conscription, economy, trade }
}

function initialFocusesFor(adminName: string, year: number, ideology: string): NationalFocus[] {
  if (year <= 1945) {
    return [
      {
        id: 'focus-industry',
        name: '五年基建与重工业计划',
        description: `统筹 ${adminName} 的铁路、能源与基础冶金，夯实经济能力(E)与财政汲取(CAP)。`,
        duration: 3,
        progress: 0,
        completed: false,
        effects: '经济能力 E +8，财政汲取 +0.5，国库收入 +15%',
      },
      {
        id: 'focus-doctrine',
        name: '总参谋部现代化与国防整编',
        description: '更新陆空联合作战条令与军工产能，大幅强化军事威慑与动员上限。',
        duration: 3,
        progress: 0,
        completed: false,
        effects: '军事能力 M +10，战争支持度 +8%，全球紧张度 +4',
      },
      {
        id: 'focus-diplomacy',
        name: '地缘外交与安全条约网',
        description: '向周边关键大国派出特使，重塑地区均势与贸易协定。',
        duration: 2,
        progress: 0,
        completed: false,
        effects: '政治点数 +60，主要邻国关系 +12，战略意图 S +0.05',
      },
    ]
  }
  return [
    {
      id: 'focus-tech',
      name: '产业升级与数字/科研枢纽',
      description: `在 ${adminName} 集中财政与政策资源推进高附加值产业与前沿技术。`,
      duration: 3,
      progress: 0,
      completed: false,
      effects: '经济能力 E +7，科研速率 +25%，行政效能 +0.4',
    },
    {
      id: 'focus-reform',
      name: ideology.includes('民主') ? '公共治理与社会契约加固' : '行政体系垂直整合与反腐',
      description: '整肃官僚效率与公共服务供给，稳定社会基本盘。',
      duration: 2,
      progress: 0,
      completed: false,
      effects: '稳定度 +10%，国家能力 CAP 各维 +0.4，国家意志 W +0.05',
    },
    {
      id: 'focus-security',
      name: '战略自主与现代化防务建设',
      description: '建立不对称威慑与自主国防供应链，提升大国博弈底气。',
      duration: 3,
      progress: 0,
      completed: false,
      effects: '军事能力 M +8，战略意图 S +0.06，战争支持度 +5%',
    },
  ]
}

export function buildInitialCampaign(params: {
  geo: LoadedScenarioGeo
  playerAdmin: string
  customLeader: string
  worldRuleNote: string
  customOverrides?: Partial<{ stability: number; warSupport: number; treasury: number; c: number; e: number; m: number }>
  worldBank: WorldBankDataset | null
  vdemDataset: VdemDataset | null
  nmc: NmcDataset | null
}): CampaignState {
  const { geo, playerAdmin, customLeader, worldRuleNote, customOverrides, worldBank, vdemDataset, nmc } = params
  const year = geo.year

  const polities: Record<string, PolityState> = {}
  const territoryOwners: Record<string, { owner: string; integration: IntegrationStatus }> = {}

  for (const f of geo.features) {
    territoryOwners[f.uid] = { owner: f.owner, integration: f.integration }
  }

  for (const [adminName, stat] of Object.entries(geo.adminStats)) {
    const iso = inferIso(adminName, year)
    const matchedRegime = historicalRegimes.find(r => r.iso === iso && r.year === year) || historicalRegimes.find(r => r.iso === iso)
    const leaderRec = iso ? leaderFor(`${iso}-${year}`) || (matchedRegime ? leaderFor(matchedRegime.id) : undefined) : undefined
    const eiu = iso ? eiuFor(iso, year) || eiuFor(iso, 2024) : undefined
    const vdem = iso ? vdemFor(vdemDataset, iso, year) : undefined
    const nmcRec = iso ? nmcFor(nmc, iso, year) : undefined
    const coding = matchedRegime ? codingFor(matchedRegime.id) : iso ? codingFor(`${iso}-2024`) : undefined
    const wgiGe = iso && worldBank ? worldBank.records.find(r => r.iso === iso && r.year === Math.min(year, 2025) && r.code === 'GOV_WGI_GE.EST')?.value ?? null : null
    const wgiPv = iso && worldBank ? worldBank.records.find(r => r.iso === iso && r.year === Math.min(year, 2025) && r.code === 'GOV_WGI_PV.EST')?.value ?? null : null
    const gdpRaw = iso && worldBank ? worldBank.records.find(r => r.iso === iso && r.year === Math.min(year, 2024) && r.code === 'NY.GDP.MKTP.CD')?.value ?? null : null

    const dri: DriValues = matchedRegime && matchedRegime.year === year
      ? { ...matchedRegime.dri }
      : defaultDri(vdem?.values.v2x_polyarchy ?? null, eiu?.score ?? null)

    const cap: CapValues = matchedRegime && matchedRegime.year === year
      ? { ...matchedRegime.capacity }
      : defaultCap(stat.area, wgiGe)

    const driAvg = driScore({ dri }, { competition: 18, pluralism: 12, liberties: 15, ruleOfLaw: 15, checks: 12, participation: 10, localDemocracy: 8, inclusion: 10 }) ?? 4.5
    const capAvg = capacityScore({ capacity: cap }) ?? 5.0

    const areaFactor = clamp(Math.log10(Math.max(5000, stat.area)) * 11 - 32, 6, 82)
    const cem = {
      c: Number(clamp(nmcRec?.c ?? areaFactor * 0.88, 4, 98).toFixed(1)),
      e: Number(clamp(nmcRec?.e ?? areaFactor * 0.78, 4, 98).toFixed(1)),
      m: Number(clamp(nmcRec?.m ?? areaFactor * 0.72, 4, 98).toFixed(1)),
    }
    const sw = {
      s: Number((coding?.s ?? 0.55).toFixed(2)),
      w: Number((coding?.w ?? 0.55).toFixed(2)),
    }
    const ppRes = calculatePp({ C: cem.c, E: cem.e, M: cem.m, S: sw.s, W: sw.w })
    const ppScore = ppRes.status === 'calculated' && ppRes.value !== null ? Math.round(ppRes.value) : Math.round((cem.c + cem.e + cem.m) * (sw.s + sw.w))

    const stability = Math.round(clamp(wgiPv !== null ? 55 + wgiPv * 18 : 42 + capAvg * 4.5, 22, 92))
    const warSupport = Math.round(clamp(year >= 1937 && year <= 1945 ? 58 + sw.w * 20 : 28 + sw.s * 30, 15, 92))
    const gdpBn = gdpRaw ? Math.round(gdpRaw / 1e9) : Math.max(5, Math.round(cem.e * cem.c * 0.45))
    const personnel = nmcRec?.raw.milper ? Math.round(nmcRec.raw.milper * 1000) : Math.max(8000, Math.round(cem.m * 9500))

    const leader = adminName === playerAdmin && customLeader.trim()
      ? customLeader.trim()
      : stat.leader || leaderRec?.leader || `${adminName} 执政当局`

    const ideology = driAvg >= 6.5 ? '宪政民主' : driAvg >= 4.2 ? '混合威权' : year <= 1945 && /German|Italy|Japan/i.test(adminName) ? '军国/极权扩张' : '高度集权'

    const isPlayer = adminName === playerAdmin
    const diploStatus: DiploStatus = isPlayer
      ? 'self'
      : stat.statuses.has('puppet') && !stat.statuses.has('sovereign')
        ? 'neutral'
        : 'neutral'

    const dataOrigin = matchedRegime || nmcRec || vdem || eiu
      ? 'PolityLens 实测/核验档案 + ClioPatria 边界'
      : 'ClioPatria 边界 + 面积/时代基线估算'

    polities[adminName] = {
      adminName,
      iso,
      leader,
      ideology,
      stability: isPlayer && customOverrides?.stability !== undefined ? customOverrides.stability : stability,
      warSupport: isPlayer && customOverrides?.warSupport !== undefined ? customOverrides.warSupport : warSupport,
      gdpBn,
      personnel,
      cem: isPlayer && customOverrides ? {
        c: customOverrides.c ?? cem.c,
        e: customOverrides.e ?? cem.e,
        m: customOverrides.m ?? cem.m,
      } : cem,
      sw,
      ppScore: isPlayer && customOverrides
        ? Math.round(((customOverrides.c ?? cem.c) + (customOverrides.e ?? cem.e) + (customOverrides.m ?? cem.m)) * (sw.s + sw.w))
        : ppScore,
      dri,
      cap,
      driScore: Number(driAvg.toFixed(1)),
      capScore: Number(capAvg.toFixed(1)),
      relation: isPlayer ? 100 : 50,
      diploStatus,
      dataOrigin,
    }
  }

  const pState = polities[playerAdmin]
  const laws = initialLawsFor(pState.driScore, year)
  const focuses = initialFocusesFor(playerAdmin, year, pState.ideology)

  const spirits: NationalSpirit[] = [
    {
      id: 'spirit-era',
      name: `${year} 年历史基线`,
      description: pState.dataOrigin,
      tone: 'neutral',
    },
    {
      id: 'spirit-cap',
      name: pState.capScore >= 6.5 ? '高效官僚机器' : '治理能力瓶颈',
      description: pState.capScore >= 6.5 ? '行政与财政汲取较强，命令落地阻力小' : '基层执行与财政汲取有限，强行大动作易引发反弹',
      tone: pState.capScore >= 6.5 ? 'good' : 'bad',
    },
  ]

  const activeTech: TechCivicSlot = {
    name: year <= 1945 ? '机械化集群与无线电协同' : '人工智能与先进制造集群',
    description: '提升生产效率与国防现代化水平',
    progress: 1,
    cost: 4,
    completed: false,
  }
  const activeCivic: TechCivicSlot = {
    name: year <= 1945 ? '国家总动员体制与现代财政' : '数字治理与制度弹性改革',
    description: '解锁更高效的行政动员与外交手腕',
    progress: 1,
    cost: 4,
    completed: false,
  }

  const wonders: WonderProject[] = [
    {
      id: 'wonder-1',
      name: year <= 1945 ? '国家战略铁路大动脉' : '国家算力与清洁能源枢纽',
      description: '完成后永久提升经济能力 E +8 与国内稳定度 +6%',
      progress: 0,
      cost: 5,
      completed: false,
    },
  ]

  const dateIso = `${year}-01-01`
  const snapshot: CampaignSnapshot = {
    dateIso,
    year,
    month: 1,
    day: 1,
    turnCount: 0,
    politicalPower: 120,
    treasury: customOverrides?.treasury ?? Math.max(80, Math.round(pState.gdpBn * 0.25)),
    incomePerTurn: Math.max(15, Math.round(pState.cem.e * (pState.cap.fiscal / 5) * 1.4)),
    scienceRate: Math.round(12 + pState.cem.e * 0.4 + pState.dri.liberties * 1.2),
    cultureRate: Math.round(10 + pState.cap.services * 2.2 + pState.sw.w * 15),
    worldTension: year >= 1938 && year <= 1945 ? 48 : year >= 1960 && year <= 1989 ? 36 : 22,
    eraName: eraNameForYear(year),
    eraScore: 10,
    playerAdmin,
    playerLeader: pState.leader,
    worldRuleNote: worldRuleNote.trim(),
    laws,
    spirits,
    focuses,
    activeFocusId: focuses[0]?.id ?? null,
    activeTech,
    activeCivic,
    completedTechs: [],
    completedCivics: [],
    wonders,
    polities,
    territoryOwners,
  }

  const introText = [
    `【${year} 年 1 月 · 执政简报】你已执掌「${playerAdmin}」，最高领导人为 ${pState.leader}。`,
    `当前国家基线：综合国力 Pp = ${pState.ppScore}（物质 C=${pState.cem.c} / E=${pState.cem.e} / M=${pState.cem.m}；战略意志 S=${pState.sw.s} / W=${pState.sw.w}），国家能力 CAP = ${pState.capScore}/10，制度指数 DRI = ${pState.driScore}/10，稳定度 ${pState.stability}%，战争支持度 ${pState.warSupport}%。`,
    worldRuleNote.trim() ? `【自定义世界线规则】${worldRuleNote.trim()}` : '你可以结合钢铁雄心式国策/法案/军事外交与文明6式科研/市政/奇观，在下方自由输入任何政令、战略或脑洞指令来改写世界地图与历史走向。',
  ].join('\n\n')

  return {
    id: `wl_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
    title: `${year} · ${playerAdmin}`,
    scenarioYear: year,
    updatedAt: new Date().toISOString(),
    snapshot,
    previousSnapshot: null,
    turns: [
      {
        n: 0,
        role: 'engine',
        text: introText,
        dateLabel: `${year}年1月`,
      },
    ],
    previousTurnsCount: 0,
  }
}
