import type { CapValues, DriValues, LlmSettings } from '../sandbox/types'

export type PathogenPresetId = 'bacteria' | 'virus' | 'fungus' | 'bioweapon' | 'cognitive_meme'

export type VirusAiPersona = 'stealth' | 'blitz' | 'adaptive'
export type HumanAiPersona = 'coalition' | 'economy_first' | 'fragmented'

export type TraitBranch = 'transmission' | 'symptom' | 'ability'

export interface PathogenTraitDef {
  id: string
  name: string
  branch: TraitBranch
  cost: number
  prereqs: string[]
  description: string
  effects: {
    infectivity?: number
    severity?: number
    lethality?: number
    cureResistance?: number
    coldResist?: number
    heatResist?: number
    drugResist?: number
    airBonus?: number
    seaBonus?: number
    landBonus?: number
    mutationBonus?: number
  }
}

export type CountryPolicyId =
  | 'close_airports'
  | 'close_borders'
  | 'lockdown_up'
  | 'fund_cure'
  | 'medical_surge'
  | 'information_control'
  | 'international_aid'
  | 'lift_restrictions'
  | 'martial_law'
  | 'public_hygiene'

export interface CountryPolicyDef {
  id: CountryPolicyId
  name: string
  shortLabel: string
  description: string
  stabilityDelta: number
  cureBoost: number
  transmissionReduction: number
}

export type ClimateZone = 'cold' | 'temperate' | 'hot'
export type WealthTier = 'rich' | 'developing' | 'poor'

export interface CountryPlagueState {
  adminName: string
  iso: string | null
  leader: string
  ideology: string
  cx: number
  cy: number
  area: number
  climate: ClimateZone
  wealth: WealthTier
  ppScore: number
  gdpBn: number
  cap: CapValues
  dri: DriValues
  capScore: number
  driScore: number
  stability: number // 0 - 100
  population: number // total initial population
  susceptible: number
  infected: number
  dead: number
  cured: number
  awareness: number // 0 - 100
  lockdownLevel: 0 | 1 | 2 | 3
  bordersOpen: boolean
  airportsOpen: boolean
  portsOpen: boolean
  cureFundingLevel: 0 | 1 | 2
  medicalSurge: boolean
  activePolicies: CountryPolicyId[]
  cureContribution: number
  discovered: boolean
  collapsed: boolean
  infectedOnDay: number | null
  changedThisTurn?: 'infected' | 'policy' | 'collapsed' | 'cured'
  lastActionNote?: string
}

export interface PathogenState {
  name: string
  presetId: PathogenPresetId
  presetLabel: string
  dna: number
  totalDnaEarned: number
  infectivity: number // 0 - 100
  severity: number // 0 - 100
  lethality: number // 0 - 100
  cureResistance: number // 0 - 100
  coldResist: number // 0 - 3
  heatResist: number // 0 - 3
  drugResist: number // 0 - 3
  airBonus: number
  seaBonus: number
  landBonus: number
  mutationRate: number // 0 - 1
  traits: string[]
  lastStrategyLabel: string
}

export interface TransmissionArc {
  id: string
  fromAdmin: string
  toAdmin: string
  fromX: number
  fromY: number
  toX: number
  toY: number
  mode: 'land' | 'air' | 'sea'
  day: number
}

export interface PlagueHistoryPoint {
  day: number
  dateIso: string
  infectedPct: number
  deadPct: number
  curedPct: number
  cureProgress: number
  dna: number
}

export type PlagueLogSpeaker = 'virus_ai' | 'human_ai' | 'news' | 'god' | 'system'

export interface PlagueLogEntry {
  id: string
  day: number
  dateLabel: string
  speaker: PlagueLogSpeaker
  title: string
  body: string
  badges?: Array<{ text: string; tone?: 'virus' | 'human' | 'warn' | 'good' | 'neutral' }>
  source?: 'llm' | 'offline' | 'engine'
  modelUsed?: string
}

export interface DualAiOverrides {
  virusModel: string
  humanModel: string
  virusPersona: VirusAiPersona
  humanPersona: HumanAiPersona
  decisionIntervalDays: number
}

export interface VirusAiDecision {
  evolve_trait_ids: string[]
  devolve_trait_ids?: string[]
  strategy_label: string
  reasoning: string
  monologue: string
  source: 'llm' | 'offline'
  modelUsed: string
}

export interface HumanityAiActionItem {
  country: string
  policy: CountryPolicyId
  reason: string
}

export interface HumanityAiDecision {
  country_actions: HumanityAiActionItem[]
  global_headline: string
  geopolitics_note: string
  source: 'llm' | 'offline'
  modelUsed: string
}

export type PlagueOutcome = 'running' | 'virus_win' | 'human_win'

export interface PlagueGameState {
  id: string
  scenarioYear: number
  startDateIso: string
  dateIso: string
  day: number
  outcome: PlagueOutcome
  outcomeSummary: string
  patientZeroAdmin: string
  worldRuleNote: string
  pendingGodEvent: string
  globalDiscovered: boolean
  cureStarted: boolean
  cureDeploying: boolean
  cureProgress: number // 0 - 100
  eraTravelFactor: number
  totalPopulation: number
  totalInfected: number
  totalDead: number
  totalCured: number
  totalHealthy: number
  infectedCountryCount: number
  collapsedCountryCount: number
  aiRoundCount: number
  lastAiDecisionDay: number
  pathogen: PathogenState
  countries: Record<string, CountryPlagueState>
  neighbors: Record<string, string[]>
  airHubs: string[]
  recentArcs: TransmissionArc[]
  history: PlagueHistoryPoint[]
  logs: PlagueLogEntry[]
  headlines: string[]
  aiConfig: DualAiOverrides
}

export interface DualAiRuntimeContext {
  settings: LlmSettings
  state: PlagueGameState
}
