export type LlmProviderPreset = 'deepseek-chat' | 'deepseek-reasoner' | 'siliconflow' | 'openai' | 'custom'

export interface LlmSettings {
  preset: LlmProviderPreset
  baseUrl: string
  apiKey: string
  model: string
  temperature: number
  offlineDemo: boolean
}

export type IntegrationStatus = 'integrated' | 'unintegrated' | 'puppet' | 'colony'
export type DiploStatus = 'self' | 'ally' | 'friendly' | 'neutral' | 'tense' | 'war' | 'puppet' | 'overlord'
export type MapLayerMode = 'political' | 'diplomatic' | 'power'

export interface MapFeaturePath {
  uid: string
  adminName: string
  displayName: string
  initialOwner: string
  owner: string
  territorialStatus: string
  integration: IntegrationStatus
  d: string
  cx: number
  cy: number
  area: number
  leader: string
  wikipediaUrl: string
  changedThisTurn?: 'border' | 'tick'
}

export interface DriValues {
  competition: number
  pluralism: number
  liberties: number
  ruleOfLaw: number
  checks: number
  participation: number
  localDemocracy: number
  inclusion: number
}

export interface CapValues {
  administration: number
  fiscal: number
  law: number
  integrity: number
  services: number
}

export interface PolityState {
  adminName: string
  iso: string | null
  leader: string
  ideology: string
  stability: number // 0-100
  warSupport: number // 0-100
  gdpBn: number
  personnel: number
  cem: { c: number; e: number; m: number } // 0-100 each
  sw: { s: number; w: number } // 0-1 each
  ppScore: number
  dri: DriValues
  cap: CapValues
  driScore: number
  capScore: number
  relation: number // 0-100 toward player
  diploStatus: DiploStatus
  dataOrigin: string
  lastWhy?: string
  changedThisTurn?: boolean
}

export interface NationalSpirit {
  id: string
  name: string
  description: string
  tone: 'good' | 'bad' | 'neutral'
}

export interface NationalFocus {
  id: string
  name: string
  description: string
  duration: number
  progress: number
  completed: boolean
  effects: string
}

export interface TechCivicSlot {
  name: string
  description: string
  progress: number
  cost: number
  completed: boolean
}

export interface WonderProject {
  id: string
  name: string
  description: string
  progress: number
  cost: number
  completed: boolean
}

export interface LawConfig {
  regimeType: string
  conscription: string
  economy: string
  trade: string
}

export interface StatChangeLog {
  label: string
  from: string
  to: string
  better: boolean | null
  why: string
}

export interface TerritoryChangeLog {
  targetName: string
  fromOwner: string
  toOwner: string
  integration: IntegrationStatus
  note: string
}

export interface TurnEntry {
  n: number
  role: 'player' | 'engine'
  text: string
  dateLabel: string
  elapsedLabel?: string
  territoryChanges?: TerritoryChangeLog[]
  statChanges?: StatChangeLog[]
  crisis?: string
}

export interface CampaignSnapshot {
  dateIso: string
  year: number
  month: number
  day: number
  turnCount: number
  politicalPower: number
  treasury: number
  incomePerTurn: number
  scienceRate: number
  cultureRate: number
  worldTension: number // 0-100
  eraName: string
  eraScore: number
  playerAdmin: string
  playerLeader: string
  worldRuleNote: string
  laws: LawConfig
  spirits: NationalSpirit[]
  focuses: NationalFocus[]
  activeFocusId: string | null
  activeTech: TechCivicSlot | null
  activeCivic: TechCivicSlot | null
  completedTechs: string[]
  completedCivics: string[]
  wonders: WonderProject[]
  polities: Record<string, PolityState>
  territoryOwners: Record<string, { owner: string; integration: IntegrationStatus }>
}

export interface CampaignState {
  id: string
  title: string
  scenarioYear: number
  updatedAt: string
  snapshot: CampaignSnapshot
  previousSnapshot: CampaignSnapshot | null
  turns: TurnEntry[]
  previousTurnsCount: number
}
