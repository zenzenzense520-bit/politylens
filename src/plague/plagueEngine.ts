import {
  buildInitialCampaign,
  MAP_HEIGHT,
  MAP_WIDTH,
  type LoadedScenarioGeo,
} from '../sandbox/scenarioLoader'
import type { WorldBankDataset } from '../data/observations'
import type { VdemDataset } from '../data/vdem'
import type { NmcDataset } from '../api/nmc'
import {
  COUNTRY_POLICIES,
  PATHOGEN_PRESETS,
  PATHOGEN_TRAITS,
  TRAIT_MAP,
} from './traitCatalog'
import type {
  ClimateZone,
  CountryPlagueState,
  CountryPolicyId,
  DualAiOverrides,
  HumanityAiDecision,
  PathogenPresetId,
  PathogenState,
  PathogenTraitDef,
  PlagueGameState,
  PlagueLogEntry,
  TransmissionArc,
  VirusAiDecision,
  WealthTier,
} from './types'

function clamp(v: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, v))
}

function addDaysToIso(dateIso: string, days: number): string {
  const [y, m, d] = dateIso.split('-').map(Number)
  const dt = new Date(Date.UTC(y || 2024, (m || 1) - 1, d || 1))
  dt.setUTCDate(dt.getUTCDate() + Math.max(0, Math.round(days)))
  const ny = dt.getUTCFullYear()
  const nm = dt.getUTCMonth() + 1
  const nd = dt.getUTCDate()
  const pad = (n: number) => (n < 10 ? `0${n}` : `${n}`)
  return `${ny}-${pad(nm)}-${pad(nd)}`
}

export function formatDateLabel(dateIso: string): string {
  const [y, m, d] = dateIso.split('-').map(Number)
  return `${y}年${m}月${d}日`
}

function eraWorldPopulation(year: number): number {
  if (year <= 1905) return 1_650_000_000
  if (year <= 1925) return 1_900_000_000
  if (year <= 1945) return 2_350_000_000
  if (year <= 1965) return 3_300_000_000
  if (year <= 1985) return 4_800_000_000
  if (year <= 2005) return 6_400_000_000
  return 8_050_000_000
}

function eraTravelMultiplier(year: number): number {
  if (year <= 1920) return 0.38
  if (year <= 1945) return 0.58
  if (year <= 1975) return 0.85
  if (year <= 2000) return 1.02
  return 1.22
}

function climateFromCy(cy: number): ClimateZone {
  const lat = Math.abs(85 - (cy / MAP_HEIGHT) * 169)
  if (lat >= 46) return 'cold'
  if (lat <= 23) return 'hot'
  return 'temperate'
}

function wealthFromPolity(capServices: number, gdpBn: number, ppScore: number): WealthTier {
  if (capServices >= 7.0 || gdpBn >= 1000 || ppScore >= 170) return 'rich'
  if (capServices >= 4.7 || gdpBn >= 120 || ppScore >= 65) return 'developing'
  return 'poor'
}

const ISO_POP_WEIGHTS: Record<string, number> = {
  CHN: 22,
  IND: 20,
  USA: 7.5,
  SUN: 6.2,
  RUS: 3.4,
  IDN: 4.5,
  BRA: 3.8,
  GBR: 3.2,
  DEU: 2.2,
  JPN: 2.6,
  FRA: 2.0,
  ITA: 1.5,
  TUR: 1.7,
  MEX: 2.2,
  EGY: 1.9,
  IRN: 1.6,
  KOR: 1.2,
  ESP: 1.1,
  POL: 1.0,
  UKR: 1.1,
  ARG: 1.0,
  CAN: 0.9,
  AUS: 0.7,
  ZAF: 1.2,
  SAU: 0.8,
}

function buildNeighborGraph(countries: Record<string, CountryPlagueState>): Record<string, string[]> {
  const list = Object.values(countries)
  const neighbors: Record<string, Set<string>> = {}
  for (const c of list) neighbors[c.adminName] = new Set()

  for (let i = 0; i < list.length; i++) {
    const a = list[i]
    const radiusA = Math.sqrt(Math.max(10000, a.area)) * 0.048
    const scored: Array<{ name: string; dist: number }> = []
    for (let j = 0; j < list.length; j++) {
      if (i === j) continue
      const b = list[j]
      const rawDx = Math.abs(a.cx - b.cx)
      const dx = Math.min(rawDx, MAP_WIDTH - rawDx)
      const dy = a.cy - b.cy
      const dist = Math.hypot(dx, dy)
      const radiusB = Math.sqrt(Math.max(10000, b.area)) * 0.048
      const threshold = Math.max(92, Math.min(270, 78 + radiusA + radiusB))
      if (dist <= threshold) {
        scored.push({ name: b.adminName, dist })
      }
    }
    scored.sort((x, y) => x.dist - y.dist)
    for (const s of scored.slice(0, 5)) {
      neighbors[a.adminName].add(s.name)
      neighbors[s.name].add(a.adminName)
    }
  }

  // Ensure isolated island nations still have at least 2 maritime/regional links
  for (const a of list) {
    if (neighbors[a.adminName].size > 0) continue
    const closest = list
      .filter(b => b.adminName !== a.adminName)
      .map(b => {
        const rawDx = Math.abs(a.cx - b.cx)
        const dx = Math.min(rawDx, MAP_WIDTH - rawDx)
        return { name: b.adminName, dist: Math.hypot(dx, a.cy - b.cy) }
      })
      .sort((x, y) => x.dist - y.dist)
      .slice(0, 2)
    for (const c of closest) {
      neighbors[a.adminName].add(c.name)
      neighbors[c.name].add(a.adminName)
    }
  }

  const result: Record<string, string[]> = {}
  for (const [k, set] of Object.entries(neighbors)) {
    result[k] = Array.from(set)
  }
  return result
}

export function recalcPathogenStats(pathogen: PathogenState): PathogenState {
  const preset = PATHOGEN_PRESETS.find(p => p.id === pathogen.presetId) || PATHOGEN_PRESETS[0]
  const base = preset.baseStats
  let infectivity = base.infectivity
  let severity = base.severity
  let lethality = base.lethality
  let cureResistance = base.cureResistance
  let coldResist = base.coldResist
  let heatResist = base.heatResist
  let drugResist = base.drugResist
  let airBonus = 0.25
  let seaBonus = 0.25
  let landBonus = 0.35
  let mutationRate = base.mutationRate

  for (const tid of pathogen.traits) {
    const def = TRAIT_MAP[tid]
    if (!def) continue
    const e = def.effects
    infectivity += e.infectivity || 0
    severity += e.severity || 0
    lethality += e.lethality || 0
    cureResistance += e.cureResistance || 0
    coldResist += e.coldResist || 0
    heatResist += e.heatResist || 0
    drugResist += e.drugResist || 0
    airBonus += e.airBonus || 0
    seaBonus += e.seaBonus || 0
    landBonus += e.landBonus || 0
    mutationRate += e.mutationBonus || 0
  }

  return {
    ...pathogen,
    infectivity: Number(clamp(infectivity, 1, 100).toFixed(1)),
    severity: Number(clamp(severity, 0, 100).toFixed(1)),
    lethality: Number(clamp(lethality, 0, 100).toFixed(1)),
    cureResistance: Number(clamp(cureResistance, 0, 95).toFixed(1)),
    coldResist: Number(clamp(coldResist, 0, 3.5).toFixed(2)),
    heatResist: Number(clamp(heatResist, 0, 3.5).toFixed(2)),
    drugResist: Number(clamp(drugResist, 0, 3.5).toFixed(2)),
    airBonus: Number(clamp(airBonus, 0.1, 3.5).toFixed(2)),
    seaBonus: Number(clamp(seaBonus, 0.1, 3.5).toFixed(2)),
    landBonus: Number(clamp(landBonus, 0.1, 3.5).toFixed(2)),
    mutationRate: Number(clamp(mutationRate, 0.01, 0.75).toFixed(2)),
  }
}

export function getAvailableTraits(pathogen: PathogenState): PathogenTraitDef[] {
  const owned = new Set(pathogen.traits)
  return PATHOGEN_TRAITS.filter(
    t => !owned.has(t.id) && t.prereqs.every(req => owned.has(req)),
  )
}

export function canEvolveTrait(pathogen: PathogenState, traitId: string): boolean {
  const def = TRAIT_MAP[traitId]
  if (!def) return false
  if (pathogen.traits.includes(traitId)) return false
  if (pathogen.dna < def.cost) return false
  return def.prereqs.every(req => pathogen.traits.includes(req))
}

export function canDevolveTrait(pathogen: PathogenState, traitId: string): boolean {
  if (!pathogen.traits.includes(traitId)) return false
  // Prevent dangling dependent traits
  for (const tid of pathogen.traits) {
    if (tid === traitId) continue
    const def = TRAIT_MAP[tid]
    if (def?.prereqs.includes(traitId)) return false
  }
  return true
}

export function applyTraitEvolution(
  state: PlagueGameState,
  traitId: string,
  freeMutation = false,
): { ok: boolean; trait?: PathogenTraitDef; cureRolledBack?: number } {
  const def = TRAIT_MAP[traitId]
  if (!def) return { ok: false }
  if (state.pathogen.traits.includes(traitId)) return { ok: false }
  if (!def.prereqs.every(req => state.pathogen.traits.includes(req))) return { ok: false }
  if (!freeMutation && state.pathogen.dna < def.cost) return { ok: false }

  if (!freeMutation) {
    state.pathogen.dna = Math.max(0, Math.round(state.pathogen.dna - def.cost))
  }
  state.pathogen.traits = [...state.pathogen.traits, traitId]
  state.pathogen = recalcPathogenStats(state.pathogen)

  let cureRolledBack = 0
  if (traitId === 'genetic_reshuffle' && state.cureProgress > 0 && !state.cureDeploying) {
    const before = state.cureProgress
    state.cureProgress = Number(Math.max(0, state.cureProgress - 14).toFixed(1))
    cureRolledBack = Number((before - state.cureProgress).toFixed(1))
  }
  return { ok: true, trait: def, cureRolledBack }
}

export function applyTraitDevolution(state: PlagueGameState, traitId: string): { ok: boolean; trait?: PathogenTraitDef; refund?: number } {
  if (!canDevolveTrait(state.pathogen, traitId)) return { ok: false }
  const def = TRAIT_MAP[traitId]
  const refund = Math.max(2, Math.floor(def.cost * 0.45))
  state.pathogen.traits = state.pathogen.traits.filter(id => id !== traitId)
  state.pathogen.dna += refund
  state.pathogen = recalcPathogenStats(state.pathogen)
  return { ok: true, trait: def, refund }
}

export function resolveCountryName(countries: Record<string, CountryPlagueState>, input: string): string | null {
  if (!input) return null
  if (countries[input]) return input
  const lower = input.trim().toLowerCase()
  const exactCi = Object.keys(countries).find(k => k.toLowerCase() === lower)
  if (exactCi) return exactCi
  const partial = Object.keys(countries).find(
    k => k.toLowerCase().includes(lower) || lower.includes(k.toLowerCase()),
  )
  return partial || null
}

function appendLog(state: PlagueGameState, entry: Omit<PlagueLogEntry, 'id'>): void {
  state.logs.push({
    ...entry,
    id: `plog_${state.day}_${state.logs.length}_${Math.random().toString(36).slice(2, 6)}`,
  })
  if (state.logs.length > 160) {
    state.logs = state.logs.slice(-160)
  }
}

function pushHeadline(state: PlagueGameState, headline: string): void {
  const clean = headline.trim()
  if (!clean) return
  if (state.headlines[0] === clean) return
  state.headlines.unshift(clean)
  if (state.headlines.length > 24) {
    state.headlines = state.headlines.slice(0, 24)
  }
}

function recomputeGlobals(state: PlagueGameState): void {
  let totalPop = 0
  let totalInf = 0
  let totalDead = 0
  let totalCured = 0
  let infCountries = 0
  let collapsedCountries = 0

  for (const c of Object.values(state.countries)) {
    totalPop += c.population
    totalInf += c.infected
    totalDead += c.dead
    totalCured += c.cured
    if (c.infected > 0) infCountries++
    if (c.collapsed) collapsedCountries++
  }

  state.totalPopulation = totalPop
  state.totalInfected = totalInf
  state.totalDead = totalDead
  state.totalCured = totalCured
  state.totalHealthy = Math.max(0, totalPop - totalInf - totalDead)
  state.infectedCountryCount = infCountries
  state.collapsedCountryCount = collapsedCountries
}

export function createPlagueGame(params: {
  geo: LoadedScenarioGeo
  patientZeroAdmin: string
  pathogenName: string
  presetId: PathogenPresetId
  worldRuleNote: string
  aiConfig: DualAiOverrides
  worldBank: WorldBankDataset | null
  vdemDataset: VdemDataset | null
  nmc: NmcDataset | null
}): PlagueGameState {
  const { geo, patientZeroAdmin, pathogenName, presetId, worldRuleNote, aiConfig, worldBank, vdemDataset, nmc } = params
  const baseCampaign = buildInitialCampaign({
    geo,
    playerAdmin: patientZeroAdmin,
    customLeader: '',
    worldRuleNote,
    worldBank,
    vdemDataset,
    nmc,
  })

  const polities = baseCampaign.snapshot.polities
  const targetWorldPop = eraWorldPopulation(geo.year)

  // Compute raw population weights per country
  const rawWeights: Record<string, number> = {}
  let sumWeight = 0
  for (const [adminName, p] of Object.entries(polities)) {
    const stat = geo.adminStats[adminName]
    const area = stat?.area || 15000
    const isoW = p.iso ? ISO_POP_WEIGHTS[p.iso] || 0 : 0
    const derived = isoW > 0
      ? isoW * (0.85 + p.cem.c / 140)
      : Math.max(0.08, Math.pow(p.cem.c / 16, 1.35) * Math.pow(area / 250000, 0.38))
    rawWeights[adminName] = derived
    sumWeight += derived
  }

  const countries: Record<string, CountryPlagueState> = {}
  for (const [adminName, p] of Object.entries(polities)) {
    const stat = geo.adminStats[adminName]
    const cx = stat?.cx ?? MAP_WIDTH / 2
    const cy = stat?.cy ?? MAP_HEIGHT / 2
    const area = stat?.area ?? 25000
    const pop = Math.max(120_000, Math.round((rawWeights[adminName] / Math.max(0.01, sumWeight)) * targetWorldPop))
    const climate = climateFromCy(cy)
    const wealth = wealthFromPolity(p.cap.services, p.gdpBn, p.ppScore)

    countries[adminName] = {
      adminName,
      iso: p.iso,
      leader: p.leader,
      ideology: p.ideology,
      cx,
      cy,
      area,
      climate,
      wealth,
      ppScore: p.ppScore,
      gdpBn: p.gdpBn,
      cap: { ...p.cap },
      dri: { ...p.dri },
      capScore: p.capScore,
      driScore: p.driScore,
      stability: p.stability,
      population: pop,
      susceptible: pop,
      infected: 0,
      dead: 0,
      cured: 0,
      awareness: 0,
      lockdownLevel: 0,
      bordersOpen: true,
      airportsOpen: true,
      portsOpen: true,
      cureFundingLevel: 0,
      medicalSurge: false,
      activePolicies: [],
      cureContribution: 0,
      discovered: false,
      collapsed: false,
      infectedOnDay: null,
    }
  }

  const pzName = countries[patientZeroAdmin] ? patientZeroAdmin : Object.keys(countries)[0]
  const pz = countries[pzName]
  const initialCases = Math.min(pz.population, Math.max(150, Math.round(pz.population * 0.00012)))
  pz.infected = initialCases
  pz.susceptible = Math.max(0, pz.population - initialCases)
  pz.infectedOnDay = 0
  pz.changedThisTurn = 'infected'

  const preset = PATHOGEN_PRESETS.find(p => p.id === presetId) || PATHOGEN_PRESETS[0]
  const pathogen: PathogenState = recalcPathogenStats({
    name: pathogenName.trim() || preset.defaultName,
    presetId: preset.id,
    presetLabel: preset.label,
    dna: preset.baseStats.dna,
    totalDnaEarned: preset.baseStats.dna,
    infectivity: preset.baseStats.infectivity,
    severity: preset.baseStats.severity,
    lethality: preset.baseStats.lethality,
    cureResistance: preset.baseStats.cureResistance,
    coldResist: preset.baseStats.coldResist,
    heatResist: preset.baseStats.heatResist,
    drugResist: preset.baseStats.drugResist,
    airBonus: 0.25,
    seaBonus: 0.25,
    landBonus: 0.35,
    mutationRate: preset.baseStats.mutationRate,
    traits: [],
    lastStrategyLabel: '潜伏初现',
  })

  const neighbors = buildNeighborGraph(countries)
  const airHubs = Object.values(countries)
    .sort((a, b) => (b.ppScore + b.gdpBn * 0.06) - (a.ppScore + a.gdpBn * 0.06))
    .slice(0, Math.min(26, Object.keys(countries).length))
    .map(c => c.adminName)

  const startDateIso = `${geo.year}-01-01`
  const state: PlagueGameState = {
    id: `plague_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
    scenarioYear: geo.year,
    startDateIso,
    dateIso: startDateIso,
    day: 0,
    outcome: 'running',
    outcomeSummary: '',
    patientZeroAdmin: pzName,
    worldRuleNote: worldRuleNote.trim(),
    pendingGodEvent: '',
    globalDiscovered: false,
    cureStarted: false,
    cureDeploying: false,
    cureProgress: 0,
    eraTravelFactor: eraTravelMultiplier(geo.year),
    totalPopulation: 0,
    totalInfected: 0,
    totalDead: 0,
    totalCured: 0,
    totalHealthy: 0,
    infectedCountryCount: 1,
    collapsedCountryCount: 0,
    aiRoundCount: 0,
    lastAiDecisionDay: 0,
    pathogen,
    countries,
    neighbors,
    airHubs,
    recentArcs: [],
    history: [],
    logs: [],
    headlines: [`${geo.year}年开局：未知病原体「${pathogen.name}」在 ${pzName} 悄悄出现零号样本，双 AI 博弈即将打响。`],
    aiConfig: { ...aiConfig },
  }

  recomputeGlobals(state)
  state.history.push({
    day: 0,
    dateIso: startDateIso,
    infectedPct: Number(((state.totalInfected / Math.max(1, state.totalPopulation)) * 100).toFixed(3)),
    deadPct: 0,
    curedPct: 0,
    cureProgress: 0,
    dna: pathogen.dna,
  })

  appendLog(state, {
    day: 0,
    dateLabel: formatDateLabel(startDateIso),
    speaker: 'system',
    title: `双 AI 瘟疫沙盘启动 · ${geo.year} 世界格局`,
    body: `病原体「${pathogen.name}」（${preset.label}）在 ${pzName}（${pz.leader}，CAP ${pz.capScore}/10，DRI ${pz.driScore}/10）出现首批 ${initialCases.toLocaleString()} 例隐匿感染。病毒 AI 将在背后主导演化，全球各国联盟 AI 将依据真实国力与制度能力组织抗疫。`,
    badges: [
      { text: `零号国：${pzName}`, tone: 'virus' },
      { text: `全球人口 ${(state.totalPopulation / 1e8).toFixed(1)} 亿`, tone: 'neutral' },
      { text: `时代交通系数 ×${state.eraTravelFactor.toFixed(2)}`, tone: 'human' },
    ],
    source: 'engine',
  })

  return state
}

function climateEfficiency(c: CountryPlagueState, p: PathogenState): number {
  if (c.climate === 'cold') return clamp(0.46 + p.coldResist * 0.28, 0.35, 1.25)
  if (c.climate === 'hot') return clamp(0.52 + p.heatResist * 0.26, 0.4, 1.25)
  return 1.0
}

function wealthEfficiency(c: CountryPlagueState, p: PathogenState): number {
  if (c.wealth === 'rich') return clamp(0.44 + p.drugResist * 0.3, 0.35, 1.25)
  if (c.wealth === 'developing') return clamp(0.78 + p.drugResist * 0.14, 0.7, 1.2)
  return 1.08
}

function infectCountry(
  state: PlagueGameState,
  from: CountryPlagueState,
  to: CountryPlagueState,
  mode: 'land' | 'air' | 'sea',
): void {
  if (to.infected > 0 || to.susceptible <= 0) return
  const seed = Math.min(to.susceptible, Math.max(80, Math.round(to.population * 0.00004)))
  to.infected += seed
  to.susceptible = Math.max(0, to.susceptible - seed)
  to.infectedOnDay = state.day
  to.changedThisTurn = 'infected'
  const dnaGain = to.ppScore >= 85 || to.wealth === 'rich' ? 2 : state.infectedCountryCount % 2 === 0 ? 1 : 0
  if (dnaGain > 0) {
    state.pathogen.dna += dnaGain
    state.pathogen.totalDnaEarned += dnaGain
  }

  const arc: TransmissionArc = {
    id: `arc_${state.day}_${from.adminName}_${to.adminName}_${Math.random().toString(36).slice(2, 5)}`,
    fromAdmin: from.adminName,
    toAdmin: to.adminName,
    fromX: from.cx,
    fromY: from.cy,
    toX: to.cx,
    toY: to.cy,
    mode,
    day: state.day,
  }
  state.recentArcs.push(arc)
  if (state.recentArcs.length > 26) {
    state.recentArcs = state.recentArcs.slice(-26)
  }
}

export interface StepResult {
  majorTrigger: string | null
  outcomeChanged: boolean
}

export function stepSimulationDays(state: PlagueGameState, days = 1): StepResult {
  if (state.outcome !== 'running') {
    return { majorTrigger: null, outcomeChanged: false }
  }

  let majorTrigger: string | null = null
  const prevInfectedCountries = state.infectedCountryCount
  const prevDiscovered = state.globalDiscovered
  const prevCureStarted = state.cureStarted
  const prevCureBucket = Math.floor(state.cureProgress / 25)
  const prevCollapsed = state.collapsedCountryCount
  const prevDeadBucket = Math.floor((state.totalDead / Math.max(1, state.totalPopulation)) * 10)
  const prevInfBucket = Math.floor((state.totalInfected / Math.max(1, state.totalPopulation)) * 10)

  const allCountries = Object.values(state.countries)
  const hasBirds = state.pathogen.traits.includes('bird_1')
  const hasRodent = state.pathogen.traits.includes('rodent_1')
  const hasNecrosis = state.pathogen.traits.includes('necrosis')
  const hasParanoia = state.pathogen.traits.includes('paranoia')

  for (let d = 0; d < days; d++) {
    if (state.outcome !== 'running') break
    state.day += 1
    state.dateIso = addDaysToIso(state.dateIso, 1)

    // Decay old arcs beyond 22 days
    state.recentArcs = state.recentArcs.filter(a => state.day - a.day <= 22)

    const p = state.pathogen
    let dailyCureAdded = 0

    // 1. Per-country internal SIR + deaths + cure contribution
    for (const c of allCountries) {
      if (d === 0 && c.changedThisTurn === 'infected' && c.infectedOnDay !== null && state.day - c.infectedOnDay > 12) {
        c.changedThisTurn = undefined
      }

      if (c.infected > 0) {
        const infRatio = c.infected / c.population
        const deadRatio = c.dead / c.population

        // Awareness rises with local infection and pathogen severity
        const awarenessJump =
          (infRatio > 0.002 ? 0.55 : 0.12) * (0.4 + p.severity / 18) +
          (deadRatio > 0.0005 ? 1.8 : 0)
        c.awareness = clamp(c.awareness + awarenessJump, 0, 100)
        if (!c.discovered && (c.awareness >= 16 || deadRatio >= 0.0004 || (state.globalDiscovered && infRatio >= 0.0008))) {
          c.discovered = true
        }

        // Lockdown & policy transmission damping
        const adminEff = 0.52 + c.cap.administration / 15
        let reduction = c.collapsed ? 0.05 : c.lockdownLevel * 0.21 * adminEff
        if (hasRodent && c.lockdownLevel <= 2) reduction *= 0.72
        if (c.activePolicies.includes('public_hygiene')) reduction += 0.11
        if (c.activePolicies.includes('information_control')) reduction -= 0.1
        reduction = clamp(reduction, -0.15, 0.84)

        const climMult = climateEfficiency(c, p)
        const wealthMult = wealthEfficiency(c, p)
        const baseBeta = (0.042 + p.infectivity * 0.0054) * climMult * wealthMult * (1 - reduction)

        // Necrosis keeps transmission alive from deceased ratio
        const sourcePool = hasNecrosis ? c.infected + c.dead * 0.22 : c.infected
        if (c.susceptible > 0) {
          const susceptibleFrac = c.susceptible / c.population
          let deltaInf = Math.round(sourcePool * baseBeta * susceptibleFrac)
          if (deltaInf === 0 && baseBeta > 0.02 && c.infected > 0 && Math.random() < baseBeta * 1.8) {
            deltaInf = Math.min(c.susceptible, Math.max(1, Math.round(c.infected * 0.08 + 12)))
          }
          deltaInf = clamp(deltaInf, 0, c.susceptible)
          c.infected += deltaInf
          c.susceptible -= deltaInf
        }

        // Deaths
        if (p.lethality > 0) {
          const careDamp = c.collapsed
            ? 1.35
            : clamp(1.12 - (c.cap.services / 18) - (c.medicalSurge ? 0.16 : 0), 0.45, 1.2)
          const overwhelmBoost = infRatio > 0.28 ? 1.35 : 1.0
          const deathRate = (p.lethality * 0.00058) * careDamp * overwhelmBoost
          let deltaDead = Math.round(c.infected * deathRate)
          if (deltaDead === 0 && p.lethality >= 4 && c.infected > 250 && Math.random() < deathRate * 40) {
            deltaDead = Math.min(c.infected, Math.max(1, Math.round(p.lethality * 0.5)))
          }
          deltaDead = clamp(deltaDead, 0, c.infected)
          c.infected -= deltaDead
          c.dead += deltaDead
        }

        // Stability erosion & Collapse check
        const nextDeadRatio = c.dead / c.population
        const nextInfRatio = c.infected / c.population
        if (nextDeadRatio > 0.015 || nextInfRatio > 0.22) {
          const stabLoss =
            nextDeadRatio * 1.9 +
            (nextInfRatio > 0.3 ? 0.22 : 0) +
            (hasParanoia ? 0.14 : 0) +
            (p.presetId === 'cognitive_meme' ? 0.16 : 0)
          c.stability = Number(clamp(c.stability - stabLoss, 0, 100).toFixed(1))
        }
        if (!c.collapsed && (nextDeadRatio >= 0.38 || (c.stability <= 6 && nextInfRatio + nextDeadRatio >= 0.34))) {
          c.collapsed = true
          c.lockdownLevel = 0
          c.cureFundingLevel = 0
          c.changedThisTurn = 'collapsed'
          c.lastActionNote = '医疗与社会秩序全面崩溃'
          pushHeadline(state, `【危机】${c.adminName} 公共秩序与医疗体系陷入全面崩溃！`)
        }

        // Cure deployment once cure hits 100%
        if (state.cureDeploying && c.infected > 0) {
          const cureSpeed = c.collapsed ? 0.045 : clamp(0.11 + c.cap.services * 0.016, 0.1, 0.28)
          let deltaCured = Math.round(c.infected * cureSpeed)
          if (deltaCured < 200 && c.infected > 0) {
            deltaCured = Math.min(c.infected, Math.max(80, Math.round(c.infected * 0.35)))
          }
          deltaCured = clamp(deltaCured, 0, c.infected)
          c.infected -= deltaCured
          c.cured += deltaCured
          c.changedThisTurn = 'cured'
        }
      }

      // Cure R&D contribution
      if (state.cureStarted && !state.cureDeploying && !c.collapsed) {
        const aliveHealthyFrac = (c.susceptible + c.cured + c.infected * 0.35) / c.population
        const fundingMult = 1 + c.cureFundingLevel * 0.95 + (c.activePolicies.includes('international_aid') ? 0.55 : 0)
        const panicPenalty = c.stability < 30 ? 0.55 : 1.0
        const researchPower = (c.cap.services / 10) * (0.35 + c.ppScore / 140) * fundingMult * aliveHealthyFrac * panicPenalty
        const awarenessScale = state.globalDiscovered ? Math.max(0.32, c.awareness / 100) : 0
        const contrib = researchPower * awarenessScale * 0.0155
        c.cureContribution += contrib
        dailyCureAdded += contrib
      }
    }

    // 2. Cross-border transmission (Land, Air, Sea)
    const infectedSources = allCountries.filter(c => c.infected > 600 && c.infected / c.population > 0.0005)
    for (const src of infectedSources) {
      const srcPressure = clamp(Math.sqrt(src.infected / src.population), 0.04, 1.0)

      // 2a. Land neighbors
      const nbrNames = state.neighbors[src.adminName] || []
      for (const nName of nbrNames) {
        const dst = state.countries[nName]
        if (!dst || dst.infected > 0 || dst.susceptible <= 0) continue
        const borderMult = src.bordersOpen && dst.bordersOpen ? 1.0 : hasBirds ? 0.36 : 0.06
        const landProb =
          0.0085 *
          srcPressure *
          (0.55 + p.infectivity / 45) *
          p.landBonus *
          borderMult *
          climateEfficiency(dst, p)
        if (Math.random() < landProb) {
          infectCountry(state, src, dst, 'land')
        }
      }

      // 2b. Air hub long-distance spread
      if ((src.airportsOpen || hasBirds) && state.airHubs.length > 1) {
        const isHub = state.airHubs.includes(src.adminName)
        const airGate = src.airportsOpen ? 1.0 : 0.22
        const airChance =
          (isHub ? 0.016 : 0.0065) *
          srcPressure *
          state.eraTravelFactor *
          p.airBonus *
          airGate *
          (0.45 + p.infectivity / 52)
        if (Math.random() < airChance) {
          const candidates = allCountries.filter(
            dst => dst.infected === 0 && dst.susceptible > 0 && (dst.airportsOpen || hasBirds),
          )
          if (candidates.length) {
            const target = candidates[Math.floor(Math.random() * candidates.length)]
            if (Math.random() < climateEfficiency(target, p) * wealthEfficiency(target, p)) {
              infectCountry(state, src, target, 'air')
            }
          }
        }
      }

      // 2c. Sea / port spread (bypasses airport closure!)
      if (src.portsOpen && p.seaBonus >= 0.4) {
        const seaChance = 0.0085 * srcPressure * p.seaBonus * (0.45 + p.infectivity / 55)
        if (Math.random() < seaChance) {
          const candidates = allCountries.filter(dst => dst.infected === 0 && dst.susceptible > 0 && dst.portsOpen)
          if (candidates.length) {
            const target = candidates[Math.floor(Math.random() * candidates.length)]
            if (Math.random() < climateEfficiency(target, p)) {
              infectCountry(state, src, target, 'sea')
            }
          }
        }
      }
    }

    // 3. Natural random mutation (Virus / high mutationRate)
    if (Math.random() < p.mutationRate * 0.016) {
      const candidates = getAvailableTraits(p).filter(t => t.branch === 'symptom')
      if (candidates.length) {
        const pick = candidates[Math.floor(Math.random() * candidates.length)]
        const res = applyTraitEvolution(state, pick.id, true)
        if (res.ok && res.trait) {
          appendLog(state, {
            day: state.day,
            dateLabel: formatDateLabel(state.dateIso),
            speaker: 'system',
            title: `随机基因突变：「${res.trait.name}」自然觉醒`,
            body: `病原体在宿主体内发生自发突变，免费演化出【${res.trait.name}】（严重性/致死性或传染性同步变动）。`,
            badges: [{ text: `自然突变：${res.trait.name}`, tone: 'virus' }],
            source: 'engine',
          })
          pushHeadline(state, `实验室测序发现「${state.pathogen.name}」自然突变出【${res.trait.name}】症状！`)
        }
      }
    }

    // 4. Update global cure & discovery milestones
    recomputeGlobals(state)
    const infPct = state.totalInfected / Math.max(1, state.totalPopulation)
    const deadPct = state.totalDead / Math.max(1, state.totalPopulation)

    if (
      !state.globalDiscovered &&
      (state.totalDead >= 600 ||
        (infPct >= 0.004 && p.severity >= 5) ||
        infPct >= 0.025 ||
        state.infectedCountryCount >= 6)
    ) {
      state.globalDiscovered = true
      pushHeadline(state, `【全球警报】世界卫生组织正式确认新型病原体「${p.name}」正在跨国蔓延！`)
      appendLog(state, {
        day: state.day,
        dateLabel: formatDateLabel(state.dateIso),
        speaker: 'system',
        title: '全球卫生警戒拉响：病原体已被人类发现',
        body: `随着 ${state.infectedCountryCount} 个国家出现确诊病例与临床特征，各国情报与医疗机构已正式立项追踪「${p.name}」。`,
        badges: [{ text: '人类已发现疫情', tone: 'human' }],
        source: 'engine',
      })
      majorTrigger = '全球首次发现疫情'
    }

    if (
      state.globalDiscovered &&
      !state.cureStarted &&
      (p.severity >= 6 || state.totalDead >= 2000 || infPct >= 0.04)
    ) {
      state.cureStarted = true
      pushHeadline(state, `【解药立项】多国科研联盟正式启动「${p.name}」特效解药联合攻关！`)
      appendLog(state, {
        day: state.day,
        dateLabel: formatDateLabel(state.dateIso),
        speaker: 'system',
        title: '全球解药研发计划正式启动',
        body: `主要强国依据医疗公共服务能力 (CAP.services) 与财政动员开启疫苗/特效药研发竞速。`,
        badges: [{ text: '解药研发启动', tone: 'human' }],
        source: 'engine',
      })
      majorTrigger = majorTrigger || '解药研发正式启动'
    }

    if (state.cureStarted && !state.cureDeploying) {
      const resistanceDivisor = 1 + p.cureResistance / 55
      const effectiveGain = clamp(dailyCureAdded / resistanceDivisor, 0, 2.2)
      state.cureProgress = Number(clamp(state.cureProgress + effectiveGain, 0, 100).toFixed(2))
      if (state.cureProgress >= 100) {
        state.cureProgress = 100
        state.cureDeploying = true
        pushHeadline(state, `【人类反攻】「${p.name}」全球解药研发 100% 完成，开始向各国大规模投放！`)
        appendLog(state, {
          day: state.day,
          dateLabel: formatDateLabel(state.dateIso),
          speaker: 'system',
          title: '解药 100% 完工！全球清零大反攻开始',
          body: '各国医疗网络开始全面分发特效解药，尚未崩溃的地区正高速治愈感染者。',
          badges: [{ text: '解药部署中', tone: 'good' }],
          source: 'engine',
        })
        majorTrigger = '解药研发完成并开始投放'
      }
    }

    // 5. Passive DNA trickle (so Virus AI stays tactical without flooding the full tree)
    if (state.day % 8 === 0 && state.totalInfected > 0) {
      const bonus = 1 + Math.min(3, Math.floor(state.infectedCountryCount / 35)) + (deadPct > 0.08 ? 1 : 0)
      state.pathogen.dna += bonus
      state.pathogen.totalDnaEarned += bonus
    }

    // 6. Check win/loss outcome
    const alive = state.totalPopulation - state.totalDead
    if (alive <= Math.max(1000, state.totalPopulation * 0.002) || (state.totalDead >= state.totalPopulation * 0.992 && state.totalInfected < 2000)) {
      state.outcome = 'virus_win'
      state.outcomeSummary = `第 ${state.day} 天（${formatDateLabel(state.dateIso)}）：「${state.pathogen.name}」突破全部人类防线，全球文明宣告终结，病毒 AI 赢得本场双 AI 博弈！`
      pushHeadline(state, `【终局 · 病毒胜】「${state.pathogen.name}」席卷全球，人类文明熄灭。`)
      appendLog(state, {
        day: state.day,
        dateLabel: formatDateLabel(state.dateIso),
        speaker: 'system',
        title: '终局判定：病毒 AI 获胜',
        body: state.outcomeSummary,
        badges: [{ text: 'VIRUS AI VICTORY', tone: 'virus' }],
        source: 'engine',
      })
      break
    } else if (state.totalInfected <= 0 && alive > 0) {
      state.outcome = 'human_win'
      const reason = state.cureDeploying
        ? '人类联盟成功完成并部署全球解药，将病原体彻底清零！'
        : '病原体致死过快或被各国严密封锁切断传播链，在感染全球前自行烧尽！'
      state.outcomeSummary = `第 ${state.day} 天（${formatDateLabel(state.dateIso)}）：${reason}（幸存人口 ${((alive / state.totalPopulation) * 100).toFixed(1)}%）`
      pushHeadline(state, `【终局 · 人类胜】${reason}`)
      appendLog(state, {
        day: state.day,
        dateLabel: formatDateLabel(state.dateIso),
        speaker: 'system',
        title: '终局判定：全球人类联盟 AI 获胜',
        body: state.outcomeSummary,
        badges: [{ text: 'HUMANITY AI VICTORY', tone: 'good' }],
        source: 'engine',
      })
      break
    }

    // Record daily history (every 2 days or on end/start to keep chart crisp)
    if (state.day % 2 === 0 || state.outcome !== 'running') {
      state.history.push({
        day: state.day,
        dateIso: state.dateIso,
        infectedPct: Number(((state.totalInfected / Math.max(1, state.totalPopulation)) * 100).toFixed(2)),
        deadPct: Number(((state.totalDead / Math.max(1, state.totalPopulation)) * 100).toFixed(2)),
        curedPct: Number(((state.totalCured / Math.max(1, state.totalPopulation)) * 100).toFixed(2)),
        cureProgress: Number(state.cureProgress.toFixed(1)),
        dna: state.pathogen.dna,
      })
      if (state.history.length > 360) {
        state.history = state.history.slice(-360)
      }
    }
  }

  // Detect milestone triggers for Slow AI loop
  const nextCureBucket = Math.floor(state.cureProgress / 25)
  const nextDeadBucket = Math.floor((state.totalDead / Math.max(1, state.totalPopulation)) * 10)
  const nextInfBucket = Math.floor((state.totalInfected / Math.max(1, state.totalPopulation)) * 10)

  if (!majorTrigger) {
    if (prevInfectedCountries === 1 && state.infectedCountryCount >= 2) {
      majorTrigger = '首次跨国传播'
    } else if (!prevDiscovered && state.globalDiscovered) {
      majorTrigger = '疫情被全球发现'
    } else if (!prevCureStarted && state.cureStarted) {
      majorTrigger = '解药研发启动'
    } else if (nextCureBucket > prevCureBucket && state.cureProgress >= 25) {
      majorTrigger = `解药突破 ${nextCureBucket * 25}%`
    } else if (state.collapsedCountryCount > prevCollapsed) {
      majorTrigger = '出现国家秩序崩溃'
    } else if (nextDeadBucket > prevDeadBucket) {
      const dnaBonus = 8
      state.pathogen.dna += dnaBonus
      state.pathogen.totalDnaEarned += dnaBonus
    } else if (nextInfBucket > prevInfBucket) {
      const dnaBonus = 6
      state.pathogen.dna += dnaBonus
      state.pathogen.totalDnaEarned += dnaBonus
    }
  }

  return { majorTrigger, outcomeChanged: state.outcome !== 'running' }
}

export function applyVirusAiDecision(state: PlagueGameState, decision: VirusAiDecision): void {
  const evolvedNames: string[] = []
  const devolvedNames: string[] = []
  let rolledBack = 0

  for (const tid of decision.devolve_trait_ids || []) {
    const res = applyTraitDevolution(state, tid)
    if (res.ok && res.trait) {
      devolvedNames.push(res.trait.name)
    }
  }

  for (const tid of decision.evolve_trait_ids || []) {
    const res = applyTraitEvolution(state, tid, false)
    if (res.ok && res.trait) {
      evolvedNames.push(res.trait.name)
      if (res.cureRolledBack) rolledBack += res.cureRolledBack
    }
  }

  state.pathogen.lastStrategyLabel = decision.strategy_label || '持续演化'

  const badges: PlagueLogEntry['badges'] = [
    { text: decision.strategy_label || '策略调整', tone: 'virus' },
  ]
  for (const n of evolvedNames) badges.push({ text: `+ 进化：${n}`, tone: 'virus' })
  for (const n of devolvedNames) badges.push({ text: `- 退化：${n}`, tone: 'warn' })
  if (rolledBack > 0) badges.push({ text: `解药倒退 -${rolledBack}%`, tone: 'virus' })
  if (!evolvedNames.length && !devolvedNames.length) {
    badges.push({ text: `囤积 DNA (${state.pathogen.dna})`, tone: 'neutral' })
  }

  const bodyParts = [decision.reasoning]
  if (decision.monologue) {
    bodyParts.push(`「${decision.monologue}」`)
  }

  appendLog(state, {
    day: state.day,
    dateLabel: formatDateLabel(state.dateIso),
    speaker: 'virus_ai',
    title: `病毒 AI · 第 ${state.aiRoundCount + 1} 轮演化决策`,
    body: bodyParts.filter(Boolean).join('\n'),
    badges,
    source: decision.source,
    modelUsed: decision.modelUsed,
  })
}

export function applyHumanityAiDecision(state: PlagueGameState, decision: HumanityAiDecision): void {
  const badges: PlagueLogEntry['badges'] = []
  const appliedLines: string[] = []

  for (const act of decision.country_actions || []) {
    const resolved = resolveCountryName(state.countries, act.country)
    if (!resolved) continue
    const c = state.countries[resolved]
    if (!c || c.collapsed) continue
    const policyDef = COUNTRY_POLICIES[act.policy]
    if (!policyDef) continue

    // PolityLens institution effect: high DRI countries suffer stronger pushback on harsh lockdowns
    const democraticPushback = c.driScore >= 6.5 ? -3 : 0
    let stabDelta = policyDef.stabilityDelta
    if (act.policy === 'lockdown_up' || act.policy === 'martial_law') {
      stabDelta += democraticPushback
    }

    switch (act.policy) {
      case 'close_airports':
        c.airportsOpen = false
        break
      case 'close_borders':
        c.bordersOpen = false
        c.portsOpen = false
        break
      case 'lockdown_up':
        c.lockdownLevel = Math.min(3, c.lockdownLevel + 1) as 0 | 1 | 2 | 3
        break
      case 'fund_cure':
        c.cureFundingLevel = Math.min(2, c.cureFundingLevel + 1) as 0 | 1 | 2
        if (state.globalDiscovered && !state.cureStarted) state.cureStarted = true
        break
      case 'medical_surge':
        c.medicalSurge = true
        break
      case 'martial_law':
        c.lockdownLevel = 3
        c.bordersOpen = false
        c.airportsOpen = false
        c.portsOpen = false
        break
      case 'lift_restrictions':
        c.lockdownLevel = Math.max(0, c.lockdownLevel - 1) as 0 | 1 | 2 | 3
        c.airportsOpen = true
        c.bordersOpen = true
        break
      case 'international_aid':
        if (state.globalDiscovered && !state.cureStarted) state.cureStarted = true
        if (state.cureStarted && !state.cureDeploying) {
          state.cureProgress = Number(clamp(state.cureProgress + 1.4 * (c.cap.services / 7), 0, 99.5).toFixed(2))
        }
        break
      case 'information_control':
      case 'public_hygiene':
        break
    }

    c.stability = Number(clamp(c.stability + stabDelta, 0, 100).toFixed(1))
    if (!c.activePolicies.includes(act.policy)) {
      c.activePolicies = [...c.activePolicies.slice(-4), act.policy]
    }
    c.changedThisTurn = 'policy'
    c.lastActionNote = `${policyDef.shortLabel}：${act.reason || policyDef.description}`

    badges.push({ text: `${c.adminName} · ${policyDef.shortLabel}`, tone: 'human' })
    appliedLines.push(`• ${c.adminName}（${policyDef.name}）：${act.reason || policyDef.description}`)
  }

  if (decision.global_headline) {
    pushHeadline(state, decision.global_headline)
  }

  const body = [
    decision.geopolitics_note,
    appliedLines.length ? appliedLines.join('\n') : '各国尚在观望局势，暂未颁布新的强制政策。',
  ].filter(Boolean).join('\n')

  appendLog(state, {
    day: state.day,
    dateLabel: formatDateLabel(state.dateIso),
    speaker: 'human_ai',
    title: `人类联盟 AI · 全球各国应对会议`,
    body,
    badges: badges.slice(0, 8),
    source: decision.source,
    modelUsed: decision.modelUsed,
  })

  state.aiRoundCount += 1
  state.lastAiDecisionDay = state.day
  // Consume any pending god event after both AIs saw it
  state.pendingGodEvent = ''
}

export function applyGodEvent(state: PlagueGameState, eventIdOrCustom: string, customText = ''): void {
  if (state.outcome !== 'running') return
  const all = Object.values(state.countries)
  let title = ''
  let body = ''
  let headline = ''

  if (eventIdOrCustom === 'global_summit') {
    const hubs = state.airHubs.slice(0, 8).map(n => state.countries[n]).filter(Boolean)
    hubs.forEach(h => {
      if (!h.collapsed) h.airportsOpen = true
    })
    const infectedSrc = all.find(c => c.infected > 100)
    const targets = hubs.filter(h => h.infected === 0).slice(0, 2)
    if (infectedSrc) {
      targets.forEach(t => infectCountry(state, infectedSrc, t, 'air'))
    }
    title = '⚡ 上帝干预：全球峰会与跨洲大迁徙'
    body = `主要枢纽国家重开国际航线，跨洲商旅激增${targets.length ? `，病原体趁隙传入 ${targets.map(t => t.adminName).join('、')}` : ''}。`
    headline = '【突发】全球国际峰会重启航线，跨洲客流骤增引发防疫专家担忧！'
    state.pendingGodEvent = '刚发生全球峰会与大迁徙，主要国际机场重开并出现跨境传播风险。'
  } else if (eventIdOrCustom === 'lab_breakthrough') {
    state.globalDiscovered = true
    state.cureStarted = true
    state.cureProgress = Number(clamp(state.cureProgress + 12, 0, 100).toFixed(1))
    if (state.cureProgress >= 100) state.cureDeploying = true
    title = '⚡ 上帝干预：联合实验室奇迹突破'
    body = `全球科研团队意外解析出关键蛋白靶点，解药研发进度跃升 +12%（当前 ${state.cureProgress.toFixed(1)}%）。`
    headline = `【科研捷报】跨国实验室取得突破性进展，解药进度飙升至 ${state.cureProgress.toFixed(0)}%！`
    state.pendingGodEvent = `人类实验室刚取得重大技术突破，解药进度突增至 ${state.cureProgress.toFixed(1)}%。`
  } else if (eventIdOrCustom === 'super_mutation') {
    state.pathogen.dna += 24
    state.pathogen.totalDnaEarned += 24
    const avail = getAvailableTraits(state.pathogen)
    let mutatedName = ''
    if (avail.length) {
      const pick = avail[Math.floor(Math.random() * avail.length)]
      const res = applyTraitEvolution(state, pick.id, true)
      if (res.ok && res.trait) mutatedName = res.trait.name
    }
    title = '⚡ 上帝干预：基因超级暴走'
    body = `病原体获得 +24 DNA 能量脉冲${mutatedName ? `，并当场自发演化出【${mutatedName}】` : ''}！`
    headline = `【高危变异】监测显示「${state.pathogen.name}」出现罕见跳跃式基因重组！`
    state.pendingGodEvent = `病毒刚刚经历超级基因暴走，获得大量 DNA${mutatedName ? `并觉醒了${mutatedName}` : ''}。`
  } else if (eventIdOrCustom === 'political_split') {
    const top5 = all.filter(c => !c.collapsed).sort((a, b) => b.ppScore - a.ppScore).slice(0, 5)
    top5.forEach(c => {
      c.stability = Number(clamp(c.stability - 12, 0, 100).toFixed(1))
      c.lockdownLevel = Math.max(0, c.lockdownLevel - 1) as 0 | 1 | 2 | 3
      c.changedThisTurn = 'policy'
      c.lastActionNote = '政治内斗导致封控松动'
    })
    title = '⚡ 上帝干预：大国政治扯皮与互撕'
    body = `${top5.map(c => c.adminName).join('、')} 陷入选举/派系争吵，稳定度 -12% 且被迫放松一级封控。`
    headline = '【地缘震荡】多国围绕防疫责任爆发激烈政治内耗，国际抗疫协作出现裂痕！'
    state.pendingGodEvent = '主要大国刚刚爆发严重政治内斗，民众反封锁情绪高涨，多国被迫放松管控。'
  } else if (eventIdOrCustom === 'bio_drop') {
    const uninfected = all.filter(c => c.infected === 0 && c.susceptible > 0).sort((a, b) => b.ppScore - a.ppScore)
    const src = all.find(c => c.infected > 0) || all[0]
    const picks = uninfected.slice(0, 2)
    picks.forEach(t => infectCountry(state, src, t, 'air'))
    title = '⚡ 上帝干预：空投神秘样本'
    body = picks.length
      ? `不明感染源突然空降 ${picks.map(p => p.adminName).join('、')}，打破当地零感染防线！`
      : '全球几乎所有国家均已被感染，空投未发现新的净土。'
    headline = picks.length ? `【神秘疫情】${picks[0].adminName} 等国惊现来源不明的聚集性疫情！` : '全球防线已无净土。'
    state.pendingGodEvent = picks.length ? `${picks.map(p => p.adminName).join('、')} 突然出现不明源头疫情爆发。` : ''
  } else if (eventIdOrCustom === 'global_lockdown') {
    state.globalDiscovered = true
    state.cureStarted = true
    const top6 = all.filter(c => !c.collapsed).sort((a, b) => b.ppScore - a.ppScore).slice(0, 6)
    top6.forEach(c => {
      c.awareness = 100
      c.airportsOpen = false
      c.cureFundingLevel = 2
      c.lockdownLevel = Math.max(c.lockdownLevel, 2) as 0 | 1 | 2 | 3
      c.changedThisTurn = 'policy'
      c.lastActionNote = '响应 WHO 全球戒严令'
    })
    title = '⚡ 上帝干预：WHO 全球戒严令'
    body = `前 6 大国全部进入二级以上封控、切断国际航班并拉满解药研发预算！`
    headline = '【最高警报】世界卫生组织宣布最高级别紧急状态，全球大国联合停航攻关！'
    state.pendingGodEvent = 'WHO 刚发布全球戒严令，主要大国全面停航并拉满解药资助。'
  } else {
    const text = customText.trim() || eventIdOrCustom
    title = '⚡ 上帝自定义世界事件'
    body = `你向双 AI 注入了全局变数：「${text}」（将在下一轮病毒 AI 与人类 AI 决策中生效）。`
    headline = `【天降异象】${text}`
    state.pendingGodEvent = text
  }

  recomputeGlobals(state)
  pushHeadline(state, headline)
  appendLog(state, {
    day: state.day,
    dateLabel: formatDateLabel(state.dateIso),
    speaker: 'god',
    title,
    body,
    badges: [{ text: '上帝之手', tone: 'warn' }],
    source: 'engine',
  })
}

export function applyCountryGodPoke(
  state: PlagueGameState,
  adminName: string,
  action: 'seed' | 'lockdown' | 'open',
): void {
  const c = state.countries[adminName]
  if (!c || state.outcome !== 'running') return
  if (action === 'seed' && c.infected === 0) {
    const src = Object.values(state.countries).find(x => x.infected > 0) || c
    infectCountry(state, src, c, 'air')
    recomputeGlobals(state)
    appendLog(state, {
      day: state.day,
      dateLabel: formatDateLabel(state.dateIso),
      speaker: 'god',
      title: `⚡ 定点投放：${adminName} 出现零号病例`,
      body: `你通过地图直接向 ${adminName} 投放了病原体样本。`,
      badges: [{ text: `定点投毒：${adminName}`, tone: 'virus' }],
      source: 'engine',
    })
  } else if (action === 'lockdown') {
    c.lockdownLevel = 3
    c.airportsOpen = false
    c.bordersOpen = false
    c.portsOpen = false
    c.changedThisTurn = 'policy'
    c.lastActionNote = '上帝强制全面封锁'
    appendLog(state, {
      day: state.day,
      dateLabel: formatDateLabel(state.dateIso),
      speaker: 'god',
      title: `⚡ 定点指令：${adminName} 强制全面封锁`,
      body: `${adminName} 所有机场、边境与港口已强制关闭，封控等级升至最高。`,
      badges: [{ text: `强制封锁：${adminName}`, tone: 'human' }],
      source: 'engine',
    })
  } else if (action === 'open') {
    c.lockdownLevel = 0
    c.airportsOpen = true
    c.bordersOpen = true
    c.portsOpen = true
    c.changedThisTurn = 'policy'
    c.lastActionNote = '上帝强制全面解封'
    appendLog(state, {
      day: state.day,
      dateLabel: formatDateLabel(state.dateIso),
      speaker: 'god',
      title: `⚡ 定点指令：${adminName} 强制全面解封`,
      body: `${adminName} 全部交通口岸重新开放。`,
      badges: [{ text: `强制解封：${adminName}`, tone: 'warn' }],
      source: 'engine',
    })
  }
}
