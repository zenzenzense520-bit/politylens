import { calculatePp } from '../utils/powerEquation'
import { weightedScore, capacityScore } from '../utils/scoring'
import type { LlmTurnResponse } from './llmClient'
import type {
  CampaignSnapshot,
  CampaignState,
  CapValues,
  DriValues,
  IntegrationStatus,
  LawConfig,
  NationalFocus,
  StatChangeLog,
  TerritoryChangeLog,
  TurnEntry,
} from './types'

const CAMPAIGNS_KEY = 'politylens_sandbox_campaigns_v1'
const DRI_WEIGHTS = { competition: 18, pluralism: 12, liberties: 15, ruleOfLaw: 15, checks: 12, participation: 10, localDemocracy: 8, inclusion: 10 }

function clamp(v: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, v))
}

function deepClone<T>(obj: T): T {
  return JSON.parse(JSON.stringify(obj))
}

function addDaysToIso(dateIso: string, days: number): { dateIso: string; year: number; month: number; day: number; label: string } {
  const [y, m, d] = dateIso.split('-').map(Number)
  const dt = new Date(Date.UTC(y || 2024, (m || 1) - 1, d || 1))
  dt.setUTCDate(dt.getUTCDate() + Math.max(1, Math.round(days)))
  const ny = dt.getUTCFullYear()
  const nm = dt.getUTCMonth() + 1
  const nd = dt.getUTCDate()
  const pad = (n: number) => (n < 10 ? `0${n}` : `${n}`)
  return {
    dateIso: `${ny}-${pad(nm)}-${pad(nd)}`,
    year: ny,
    month: nm,
    day: nd,
    label: `${ny}年${nm}月${nd}日`,
  }
}

function formatElapsed(days: number): string {
  if (days >= 360) return `+${Math.round(days / 365)} 年`
  if (days >= 28) return `+${Math.round(days / 30)} 个月`
  return `+${days} 天`
}

function resolveAdminName(polities: Record<string, any>, input: string): string | null {
  if (!input) return null
  if (polities[input]) return input
  const lower = input.trim().toLowerCase()
  const exactCi = Object.keys(polities).find(k => k.toLowerCase() === lower)
  if (exactCi) return exactCi
  const partial = Object.keys(polities).find(k => k.toLowerCase().includes(lower) || lower.includes(k.toLowerCase()))
  return partial || null
}

export function applyTurnResponse(
  campaign: CampaignState,
  playerOrderText: string,
  res: LlmTurnResponse,
): CampaignState {
  const prevSnap = deepClone(campaign.snapshot)
  const prevTurnsCount = campaign.turns.length
  const next = deepClone(campaign.snapshot)

  // Clear previous turn pulse markers
  Object.values(next.polities).forEach(p => {
    p.changedThisTurn = false
    p.lastWhy = undefined
  })

  const player = next.polities[next.playerAdmin]
  const d = res.deltas || {}
  const statChanges: StatChangeLog[] = []

  const recordStat = (label: string, before: number, after: number, unit = '', higherBetter: boolean | null = true) => {
    if (Math.abs(after - before) < 0.01) return
    const up = after > before
    statChanges.push({
      label,
      from: `${Number.isInteger(before) ? before : before.toFixed(1)}${unit}`,
      to: `${Number.isInteger(after) ? after : after.toFixed(1)}${unit}`,
      better: higherBetter === null ? null : up === higherBetter,
      why: res.why_summary || '本回合推演变动',
    })
  }

  // Advance calendar
  const days = clamp(Number(res.days_elapsed) || 30, 1, 730)
  const cal = addDaysToIso(next.dateIso, days)
  next.dateIso = cal.dateIso
  next.year = cal.year
  next.month = cal.month
  next.day = cal.day
  next.turnCount += 1

  // PP, Treasury, Stability, War Support, Tension, Era Score
  const oldPP = next.politicalPower
  next.politicalPower = Math.round(clamp(oldPP + clamp(Number(d.political_power) || 12, -120, 120), 0, 2000))
  recordStat('政治点数 PP', oldPP, next.politicalPower, '', true)

  const oldTreas = next.treasury
  next.treasury = Math.round(oldTreas + clamp(Number(d.treasury) ?? next.incomePerTurn, -800, 1200))
  recordStat('国库资金', oldTreas, next.treasury, '', true)

  const oldStab = player.stability
  player.stability = Math.round(clamp(oldStab + clamp(Number(d.stability) || 0, -25, 25), 0, 100))
  recordStat('稳定度', oldStab, player.stability, '%', true)

  const oldWar = player.warSupport
  player.warSupport = Math.round(clamp(oldWar + clamp(Number(d.war_support) || 0, -25, 25), 0, 100))
  recordStat('战争支持度', oldWar, player.warSupport, '%', null)

  const oldTension = next.worldTension
  next.worldTension = Math.round(clamp(oldTension + clamp(Number(d.world_tension) || 0, -20, 30), 0, 100))
  recordStat('全球紧张度', oldTension, next.worldTension, '%', null)

  next.eraScore = Math.max(0, next.eraScore + Math.round(clamp(Number(d.era_score) || 1, -5, 10)))

  // CEM & SW -> Deterministic Pp recalculation
  const oldPp = player.ppScore
  player.cem.c = Number(clamp(player.cem.c + clamp(Number(d.c) || 0, -10, 10), 1, 100).toFixed(1))
  player.cem.e = Number(clamp(player.cem.e + clamp(Number(d.e) || 0, -12, 12), 1, 100).toFixed(1))
  player.cem.m = Number(clamp(player.cem.m + clamp(Number(d.m) || 0, -12, 15), 1, 100).toFixed(1))
  player.sw.s = Number(clamp(player.sw.s + clamp(Number(d.s) || 0, -0.2, 0.2), 0.05, 1).toFixed(2))
  player.sw.w = Number(clamp(player.sw.w + clamp(Number(d.w) || 0, -0.2, 0.2), 0.05, 1).toFixed(2))
  const ppCalc = calculatePp({ C: player.cem.c, E: player.cem.e, M: player.cem.m, S: player.sw.s, W: player.sw.w })
  player.ppScore = ppCalc.status === 'calculated' && ppCalc.value !== null ? Math.round(ppCalc.value) : player.ppScore
  player.gdpBn = Math.max(2, Math.round(player.gdpBn * (1 + clamp(Number(d.e) || 0, -10, 12) * 0.012)))
  player.personnel = Math.max(2000, Math.round(player.personnel * (1 + clamp(Number(d.m) || 0, -10, 15) * 0.018)))
  recordStat('综合国力 Pp', oldPp, player.ppScore, '', true)

  // CAP & DRI deterministic updates
  const oldCap = player.capScore
  if (d.cap) {
    ;(Object.keys(player.cap) as Array<keyof CapValues>).forEach(k => {
      const delta = clamp(Number(d.cap?.[k]) || 0, -1.5, 1.5)
      player.cap[k] = Number(clamp(player.cap[k] + delta, 0.5, 10).toFixed(1))
    })
  }
  player.capScore = Number((capacityScore({ capacity: player.cap }) ?? player.capScore).toFixed(1))
  recordStat('国家能力 CAP', oldCap, player.capScore, '/10', true)

  const oldDri = player.driScore
  if (d.dri) {
    ;(Object.keys(player.dri) as Array<keyof DriValues>).forEach(k => {
      const delta = clamp(Number(d.dri?.[k]) || 0, -1.5, 1.5)
      player.dri[k] = Number(clamp(player.dri[k] + delta, 0, 10).toFixed(1))
    })
  }
  player.driScore = Number((weightedScore(player.dri, DRI_WEIGHTS) ?? player.driScore).toFixed(1))
  recordStat('制度指数 DRI', oldDri, player.driScore, '/10', null)

  // Update per-turn fiscal/science/culture yield
  next.incomePerTurn = Math.max(10, Math.round(player.cem.e * (player.cap.fiscal / 5) * 1.4))
  next.scienceRate = Math.round(12 + player.cem.e * 0.4 + player.dri.liberties * 1.2)
  next.cultureRate = Math.round(10 + player.cap.services * 2.2 + player.sw.w * 15)

  // HOI4 Focus Progress
  const fDelta = Math.max(0, Math.round(Number(res.focus_progress_delta ?? 1)))
  if (next.activeFocusId) {
    const f = next.focuses.find(x => x.id === next.activeFocusId)
    if (f && !f.completed) {
      f.progress = Math.min(f.duration, f.progress + fDelta)
      if (f.progress >= f.duration) {
        f.completed = true
        next.politicalPower += 35
        next.eraScore += 3
        statChanges.push({ label: `国策完成：${f.name}`, from: '进行中', to: '已完成 (+35 PP)', better: true, why: f.effects })
        const nextPending = next.focuses.find(x => !x.completed)
        next.activeFocusId = nextPending ? nextPending.id : null
      }
    }
  }

  // Civ6 Tech / Civic / Wonder Progress
  const tDelta = Math.max(0, Math.round(Number(res.tech_progress_delta ?? 1)))
  if (next.activeTech && !next.activeTech.completed) {
    next.activeTech.progress = Math.min(next.activeTech.cost, next.activeTech.progress + tDelta)
    if (next.activeTech.progress >= next.activeTech.cost) {
      next.activeTech.completed = true
      next.completedTechs.push(next.activeTech.name)
      next.eraScore += 2
      player.cem.e = Number(clamp(player.cem.e + 1.5, 1, 100).toFixed(1))
      statChanges.push({ label: `科技突破：${next.activeTech.name}`, from: '研发中', to: '已解锁', better: true, why: next.activeTech.description })
    }
  }
  const cDelta = Math.max(0, Math.round(Number(res.civic_progress_delta ?? 1)))
  if (next.activeCivic && !next.activeCivic.completed) {
    next.activeCivic.progress = Math.min(next.activeCivic.cost, next.activeCivic.progress + cDelta)
    if (next.activeCivic.progress >= next.activeCivic.cost) {
      next.activeCivic.completed = true
      next.completedCivics.push(next.activeCivic.name)
      next.eraScore += 2
      next.politicalPower += 25
      statChanges.push({ label: `市政完成：${next.activeCivic.name}`, from: '推进中', to: '已生效 (+25 PP)', better: true, why: next.activeCivic.description })
    }
  }
  const wDelta = Math.max(0, Math.round(Number(res.wonder_progress_delta ?? 0)))
  if (wDelta > 0) {
    const activeWonder = next.wonders.find(w => !w.completed)
    if (activeWonder) {
      activeWonder.progress = Math.min(activeWonder.cost, activeWonder.progress + wDelta)
      if (activeWonder.progress >= activeWonder.cost) {
        activeWonder.completed = true
        next.eraScore += 5
        player.cem.e = Number(clamp(player.cem.e + 6, 1, 100).toFixed(1))
        player.stability = Math.round(clamp(player.stability + 5, 0, 100))
        statChanges.push({ label: `奇观落成：${activeWonder.name}`, from: '施工中', to: '已建成', better: true, why: activeWonder.description })
      }
    }
  }

  // National Spirits
  if (res.remove_spirit_names?.length) {
    next.spirits = next.spirits.filter(s => !res.remove_spirit_names!.includes(s.name))
  }
  if (res.new_spirits?.length) {
    for (const sp of res.new_spirits) {
      if (!sp?.name || next.spirits.some(s => s.name === sp.name)) continue
      next.spirits.push({
        id: `sp_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
        name: sp.name,
        description: sp.description || '',
        tone: sp.tone || 'neutral',
      })
    }
  }

  // Diplomacy changes
  for (const dc of res.diplomacy_changes || []) {
    const targetName = resolveAdminName(next.polities, dc.country)
    if (!targetName || targetName === next.playerAdmin) continue
    const target = next.polities[targetName]
    const oldRel = target.relation
    target.relation = Math.round(clamp(oldRel + clamp(Number(dc.relation_delta) || 0, -60, 60), 0, 100))
    if (dc.status) target.diploStatus = dc.status
    else if (target.relation >= 80) target.diploStatus = 'ally'
    else if (target.relation >= 62) target.diploStatus = 'friendly'
    else if (target.relation <= 15) target.diploStatus = 'war'
    else if (target.relation <= 34) target.diploStatus = 'tense'
    target.changedThisTurn = true
    target.lastWhy = dc.reason || '外交局势变动'
  }

  // Other countries updates
  for (const oc of res.other_country_updates || []) {
    const targetName = resolveAdminName(next.polities, oc.country)
    if (!targetName || targetName === next.playerAdmin) continue
    const target = next.polities[targetName]
    if (oc.stability_delta) target.stability = Math.round(clamp(target.stability + clamp(Number(oc.stability_delta), -30, 30), 0, 100))
    if (oc.m_delta) target.cem.m = Number(clamp(target.cem.m + clamp(Number(oc.m_delta), -15, 15), 1, 100).toFixed(1))
    if (oc.e_delta) target.cem.e = Number(clamp(target.cem.e + clamp(Number(oc.e_delta), -15, 15), 1, 100).toFixed(1))
    const p2 = calculatePp({ C: target.cem.c, E: target.cem.e, M: target.cem.m, S: target.sw.s, W: target.sw.w })
    if (p2.status === 'calculated' && p2.value !== null) target.ppScore = Math.round(p2.value)
    target.changedThisTurn = true
    if (oc.why) target.lastWhy = oc.why
  }

  // Territory ownership changes
  const territoryChanges: TerritoryChangeLog[] = []
  for (const tc of res.territory_changes || []) {
    const targetAdmin = resolveAdminName(next.polities, tc.target_country)
    const newOwnerAdmin = resolveAdminName(next.polities, tc.new_owner)
    if (!targetAdmin || !newOwnerAdmin) continue
    const integration: IntegrationStatus = tc.integration || 'unintegrated'
    let count = 0
    for (const [uid, info] of Object.entries(next.territoryOwners)) {
      if (info.owner === targetAdmin) {
        next.territoryOwners[uid] = { owner: newOwnerAdmin, integration }
        count++
      }
    }
    if (count > 0) {
      territoryChanges.push({
        targetName: targetAdmin,
        fromOwner: targetAdmin,
        toOwner: newOwnerAdmin,
        integration,
        note: tc.note || `${targetAdmin} 划归 ${newOwnerAdmin}`,
      })
      if (next.polities[newOwnerAdmin]) next.polities[newOwnerAdmin].changedThisTurn = true
      if (next.polities[targetAdmin]) next.polities[targetAdmin].changedThisTurn = true
    }
  }

  const nextTurns: TurnEntry[] = [
    ...campaign.turns,
    {
      n: campaign.turns.length,
      role: 'player',
      text: playerOrderText,
      dateLabel: prevSnap.dateIso,
    },
    {
      n: campaign.turns.length + 1,
      role: 'engine',
      text: res.narrative,
      dateLabel: cal.label,
      elapsedLabel: formatElapsed(days),
      territoryChanges,
      statChanges,
      crisis: res.crisis_event || undefined,
    },
  ]

  return {
    ...campaign,
    updatedAt: new Date().toISOString(),
    snapshot: next,
    previousSnapshot: prevSnap,
    turns: nextTurns,
    previousTurnsCount: prevTurnsCount,
  }
}

export function revertLastTurn(campaign: CampaignState): CampaignState {
  if (!campaign.previousSnapshot) return campaign
  return {
    ...campaign,
    updatedAt: new Date().toISOString(),
    snapshot: deepClone(campaign.previousSnapshot),
    previousSnapshot: null,
    turns: campaign.turns.slice(0, campaign.previousTurnsCount),
    previousTurnsCount: 0,
  }
}

export function enactLawChange(campaign: CampaignState, key: keyof LawConfig, value: string, ppCost = 30): { ok: boolean; error?: string; updated?: CampaignState } {
  if (campaign.snapshot.laws[key] === value) return { ok: false, error: '当前已是该法案' }
  if (campaign.snapshot.politicalPower < ppCost) return { ok: false, error: `政治点数不足（需要 ${ppCost} PP）` }
  const next = deepClone(campaign)
  next.snapshot.politicalPower -= ppCost
  next.snapshot.laws[key] = value
  next.updatedAt = new Date().toISOString()
  return { ok: true, updated: next }
}

export function createCustomFocus(campaign: CampaignState, name: string, description: string, duration = 3): CampaignState {
  const next = deepClone(campaign)
  const focus: NationalFocus = {
    id: `focus_custom_${Date.now()}`,
    name: name.trim(),
    description: description.trim() || '自定义国家战略规划',
    duration: clamp(duration, 1, 6),
    progress: 0,
    completed: false,
    effects: '由大模型按战略内容动态结算奖励',
  }
  next.snapshot.focuses.unshift(focus)
  next.snapshot.activeFocusId = focus.id
  next.updatedAt = new Date().toISOString()
  return next
}

export function listSavedCampaigns(): CampaignState[] {
  try {
    const raw = localStorage.getItem(CAMPAIGNS_KEY)
    if (!raw) return []
    const list = JSON.parse(raw)
    return Array.isArray(list) ? list : []
  } catch {
    return []
  }
}

export function saveCampaign(campaign: CampaignState): void {
  const list = listSavedCampaigns().filter(c => c.id !== campaign.id)
  list.unshift(campaign)
  // Keep latest 12 campaigns in localStorage to stay comfortably under quota
  localStorage.setItem(CAMPAIGNS_KEY, JSON.stringify(list.slice(0, 12)))
}

export function deleteCampaignById(id: string): void {
  const list = listSavedCampaigns().filter(c => c.id !== id)
  localStorage.setItem(CAMPAIGNS_KEY, JSON.stringify(list))
}
