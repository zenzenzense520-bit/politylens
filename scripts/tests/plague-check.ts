import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { PATHOGEN_TRAITS, TRAIT_MAP, COUNTRY_POLICIES } from '../../src/plague/traitCatalog'
import {
  applyGodEvent,
  applyHumanityAiDecision,
  applyTraitDevolution,
  applyTraitEvolution,
  applyVirusAiDecision,
  canDevolveTrait,
  createPlagueGame,
  stepSimulationDays,
} from '../../src/plague/plagueEngine'
import { runHumanityAiDecision, runVirusAiDecision } from '../../src/plague/dualAiClient'
import { DEFAULT_LLM_SETTINGS } from '../../src/sandbox/llmClient'
import type { LoadedScenarioGeo } from '../../src/sandbox/scenarioLoader'

// 1. Verify Trait DAG integrity
for (const t of PATHOGEN_TRAITS) {
  assert(t.cost > 0, `Trait ${t.id} must have positive DNA cost`)
  for (const req of t.prereqs) {
    assert(TRAIT_MAP[req], `Trait ${t.id} references missing prereq ${req}`)
    assert.notEqual(req, t.id, `Trait ${t.id} cannot depend on itself`)
  }
}

// 2. Build a realistic LoadedScenarioGeo from real 2024 ClioPatria snapshot
const rawGeo = JSON.parse(readFileSync('public/data/cliopatria/snapshots/2020s/world_2024.geojson', 'utf8'))
const features: LoadedScenarioGeo['features'] = []
const adminStats: LoadedScenarioGeo['adminStats'] = {}

rawGeo.features.forEach((feat: any, idx: number) => {
  const p = feat.properties || {}
  const adminName = String(p.ADMIN_NAME || p.DISPLAY_NAME || `Polity_${idx}`)
  const displayName = String(p.DISPLAY_NAME || adminName)
  const area = Number(p.Area) || 20000
  // Rough centroid from first coordinate
  let lon = 0
  let lat = 0
  try {
    const ring = feat.geometry.type === 'Polygon' ? feat.geometry.coordinates[0] : feat.geometry.coordinates[0][0]
    lon = ring[0][0]
    lat = ring[0][1]
  } catch {
    lon = (idx * 37) % 360 - 180
    lat = ((idx * 19) % 120) - 60
  }
  const cx = ((lon + 180) / 360) * 1600
  const cy = ((85 - Math.max(-84, Math.min(84, lat))) / 169) * 740
  features.push({
    uid: `f_2024_${idx}`,
    adminName,
    displayName,
    initialOwner: adminName,
    owner: adminName,
    territorialStatus: String(p.TERRITORIAL_STATUS || 'sovereign'),
    integration: 'integrated',
    d: 'M0,0L1,1Z',
    cx,
    cy,
    area,
    leader: String(p.LEADER || ''),
    wikipediaUrl: '',
  })
  if (!adminStats[adminName]) {
    adminStats[adminName] = { area: 0, leader: String(p.LEADER || ''), statuses: new Set(['sovereign']), primaryDisplay: displayName, cx, cy }
  }
  adminStats[adminName].area += area
})

const geo: LoadedScenarioGeo = { year: 2024, features, adminStats }
const startAdmin = Object.keys(adminStats)[0]

const state = createPlagueGame({
  geo,
  patientZeroAdmin: startAdmin,
  pathogenName: 'Test-Plague-X',
  presetId: 'virus',
  worldRuleNote: '测试规则',
  aiConfig: {
    virusModel: '',
    humanModel: '',
    virusPersona: 'adaptive',
    humanPersona: 'fragmented',
    decisionIntervalDays: 15,
  },
  worldBank: null,
  vdemDataset: null,
  nmc: null,
})

assert(state.totalPopulation > 7_000_000_000, '2024 world population should be ~8B')
assert.equal(state.infectedCountryCount, 1)
assert(state.totalInfected > 0)

// 3. Test Trait DAG prereqs & dangling-devolve guard
assert.equal(applyTraitEvolution(state, 'air_2').ok, false, 'Cannot evolve air_2 without air_1')
state.pathogen.dna = 100
assert.equal(applyTraitEvolution(state, 'air_1').ok, true)
assert.equal(applyTraitEvolution(state, 'air_2').ok, true)
assert.equal(canDevolveTrait(state.pathogen, 'air_1'), false, 'Cannot devolve air_1 while air_2 depends on it')
assert.equal(canDevolveTrait(state.pathogen, 'air_2'), true)
assert.equal(applyTraitDevolution(state, 'air_2').ok, true)
assert.equal(canDevolveTrait(state.pathogen, 'air_1'), true)

// Test genetic_reshuffle rolls back cure progress
state.cureStarted = true
state.cureProgress = 60
assert.equal(applyTraitEvolution(state, 'drug_1').ok, true)
assert.equal(applyTraitEvolution(state, 'genetic_hardening').ok, true)
const reshuffleRes = applyTraitEvolution(state, 'genetic_reshuffle')
assert.equal(reshuffleRes.ok, true)
assert(state.cureProgress < 50, `Expected cure rollback below 50, got ${state.cureProgress}`)

// 4. Run 12 Dual-AI rounds in offline mode and verify invariants
async function runArenaSimulationTest() {
  const sim = createPlagueGame({
    geo,
    patientZeroAdmin: startAdmin,
    pathogenName: 'Arena-V3',
    presetId: 'bacteria',
    worldRuleNote: '',
    aiConfig: {
      virusModel: '',
      humanModel: '',
      virusPersona: 'stealth',
      humanPersona: 'coalition',
      decisionIntervalDays: 15,
    },
    worldBank: null,
    vdemDataset: null,
    nmc: null,
  })

  const offlineSettings = { ...DEFAULT_LLM_SETTINGS, offlineDemo: true }
  for (let round = 0; round < 14 && sim.outcome === 'running'; round++) {
    stepSimulationDays(sim, 15)
    if (sim.outcome !== 'running') break
    if (round === 3) {
      applyGodEvent(sim, 'bio_drop')
    }
    if (round === 6) {
      applyGodEvent(sim, 'lab_breakthrough')
    }
    const vDec = await runVirusAiDecision({ settings: offlineSettings, state: sim })
    applyVirusAiDecision(sim, vDec)
    const hDec = await runHumanityAiDecision({ settings: offlineSettings, state: sim })
    for (const act of hDec.country_actions) {
      assert(COUNTRY_POLICIES[act.policy], `Unknown policy ${act.policy}`)
    }
    applyHumanityAiDecision(sim, hDec)
  }

  assert(sim.day >= 30, 'Simulation must advance days')
  assert(sim.aiRoundCount >= 2, 'Dual-AI rounds must execute')
  assert(sim.pathogen.traits.length >= 2, `Virus AI should evolve traits, got ${sim.pathogen.traits.length}`)
  assert(sim.logs.some(l => l.speaker === 'virus_ai'), 'Must have virus_ai logs')
  assert(sim.logs.some(l => l.speaker === 'human_ai'), 'Must have human_ai logs')
  assert(sim.logs.some(l => l.speaker === 'god'), 'Must have god event logs')
  assert(Number.isFinite(sim.totalInfected) && sim.totalInfected >= 0)
  assert(Number.isFinite(sim.totalDead) && sim.totalDead >= 0)
  assert(Number.isFinite(sim.cureProgress) && sim.cureProgress >= 0 && sim.cureProgress <= 100)
  for (const c of Object.values(sim.countries)) {
    assert(c.susceptible >= 0 && c.infected >= 0 && c.dead >= 0 && c.cured >= 0, `Negative pop in ${c.adminName}`)
  }

  console.log(
    `plague-check PASSED: day=${sim.day}, rounds=${sim.aiRoundCount}, infectedCountries=${sim.infectedCountryCount}/${Object.keys(sim.countries).length}, traits=${sim.pathogen.traits.length}, cure=${sim.cureProgress}%, outcome=${sim.outcome}`,
  )
}

runArenaSimulationTest().catch(err => {
  console.error(err)
  process.exit(1)
})
