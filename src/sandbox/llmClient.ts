import type { CampaignSnapshot, DiploStatus, IntegrationStatus, LlmSettings } from './types'

const SETTINGS_KEY = 'politylens_sandbox_llm_v1'

export const DEFAULT_LLM_SETTINGS: LlmSettings = {
  preset: 'deepseek-chat',
  baseUrl: 'https://api.deepseek.com',
  apiKey: '',
  model: 'deepseek-chat',
  temperature: 0.75,
  offlineDemo: false,
}

export function loadLlmSettings(): LlmSettings {
  try {
    const raw = localStorage.getItem(SETTINGS_KEY)
    if (!raw) return { ...DEFAULT_LLM_SETTINGS }
    return { ...DEFAULT_LLM_SETTINGS, ...JSON.parse(raw) }
  } catch {
    return { ...DEFAULT_LLM_SETTINGS }
  }
}

export function saveLlmSettings(settings: LlmSettings): void {
  localStorage.setItem(SETTINGS_KEY, JSON.stringify(settings))
}

function buildEndpoint(baseUrl: string): string {
  const clean = baseUrl.trim().replace(/\/+$/, '')
  if (clean.endsWith('/chat/completions')) return clean
  return `${clean}/chat/completions`
}

export interface LlmTurnResponse {
  narrative: string
  days_elapsed: number
  deltas?: {
    political_power?: number
    treasury?: number
    stability?: number
    war_support?: number
    world_tension?: number
    era_score?: number
    c?: number
    e?: number
    m?: number
    s?: number
    w?: number
    cap?: Partial<Record<'administration' | 'fiscal' | 'law' | 'integrity' | 'services', number>>
    dri?: Partial<Record<'competition' | 'pluralism' | 'liberties' | 'ruleOfLaw' | 'checks' | 'participation' | 'localDemocracy' | 'inclusion', number>>
  }
  why_summary?: string
  focus_progress_delta?: number
  tech_progress_delta?: number
  civic_progress_delta?: number
  wonder_progress_delta?: number
  new_spirits?: Array<{ name: string; description: string; tone?: 'good' | 'bad' | 'neutral' }>
  remove_spirit_names?: string[]
  diplomacy_changes?: Array<{ country: string; relation_delta?: number; status?: DiploStatus; reason?: string }>
  territory_changes?: Array<{ target_country: string; new_owner: string; integration?: IntegrationStatus; note?: string }>
  other_country_updates?: Array<{ country: string; stability_delta?: number; m_delta?: number; e_delta?: number; why?: string }>
  crisis_event?: string
}

function extractJsonObject(text: string): any {
  const stripped = text.replace(/<think>[\s\S]*?<\/think>/gi, '').trim()
  const fenceMatch = stripped.match(/```(?:json)?\s*([\s\S]*?)```/i)
  const candidate = fenceMatch ? fenceMatch[1].trim() : stripped
  try {
    return JSON.parse(candidate)
  } catch {
    const first = candidate.indexOf('{')
    const last = candidate.lastIndexOf('}')
    if (first !== -1 && last > first) {
      return JSON.parse(candidate.slice(first, last + 1))
    }
    throw new Error('模型返回内容未能解析为合法 JSON，请重试或切换为 deepseek-chat')
  }
}

export async function testLlmConnection(settings: LlmSettings): Promise<{ ok: boolean; message: string; latencyMs: number }> {
  if (!settings.apiKey.trim()) {
    return { ok: false, message: '请先填写 API Key', latencyMs: 0 }
  }
  const t0 = performance.now()
  const endpoint = buildEndpoint(settings.baseUrl)
  const isReasoner = settings.model.includes('reasoner') || settings.model.includes('r1')
  const payload: any = {
    model: settings.model.trim() || 'deepseek-chat',
    messages: [{ role: 'user', content: '请只回复 JSON: {"status":"ok"}' }],
    max_tokens: isReasoner ? 256 : 64,
  }
  if (!isReasoner) {
    payload.temperature = 0
  }

  const resp = await fetch(endpoint, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${settings.apiKey.trim()}`,
    },
    body: JSON.stringify(payload),
  })
  const latencyMs = Math.round(performance.now() - t0)
  if (!resp.ok) {
    const errText = await resp.text().catch(() => '')
    return { ok: false, message: `HTTP ${resp.status}: ${errText.slice(0, 180)}`, latencyMs }
  }
  const data = await resp.json()
  const content = data?.choices?.[0]?.message?.content || ''
  return { ok: true, message: `连接成功 (${latencyMs}ms)，模型响应：${content.slice(0, 80)}`, latencyMs }
}

function buildSystemPrompt(snapshot: CampaignSnapshot, validAdmins: string[]): string {
  const player = snapshot.polities[snapshot.playerAdmin]
  const topPowers = Object.values(snapshot.polities)
    .filter(p => p.adminName !== snapshot.playerAdmin)
    .sort((a, b) => b.ppScore - a.ppScore)
    .slice(0, 18)
    .map(p => `${p.adminName}(Pp=${p.ppScore}, 关系=${p.relation}, 状态=${p.diploStatus}, 稳定=${p.stability}%)`)
    .join('；')

  const activeFocus = snapshot.focuses.find(f => f.id === snapshot.activeFocusId)

  return `你是一个高自由度、写实又富于戏剧张力的大战略沙盘推演引擎（融合《钢铁雄心4》国策/法案/动员、《文明6》科研/市政/时代/奇观，以及 PolityLens 的 DRI/CAP/Pp 政权制度约束体系）。

【核心规则】
1. 极高自由度：玩家输入的任何内政、军事、外交、情报、科技、制度改革或架空创意指令，都必须认真承接并推演真实后果，绝不能以“无法执行”拒答。
2. 制度与能力真实约束：玩家当前「国家能力 CAP=${player.capScore}/10（行政=${player.cap.administration}, 财政=${player.cap.fiscal}, 法治=${player.cap.law}）」和「稳定度=${player.stability}%」「国力 Pp=${player.ppScore}」。若能力不足却强行大跨度扩张或激进改革，必须在叙事中体现官僚阻力、财政吃紧、社会动荡或外部反制，并反映在 deltas 中。
3. 领土变更必须严格使用地图中已有的精确政权名（区分大小写），仅当发生实质性的吞并、割让、傀儡化或独立时才写入 territory_changes：
   可用政权全集（节选主要实体，其余只要在当前地图中存在即可）：${validAdmins.slice(0, 90).join(', ')}
4. 严格只输出一个合法的 JSON 对象，不要附加解释性文字。

【当前世界与玩家状态】
- 当前日期：${snapshot.dateIso}（${snapshot.eraName}，全球紧张度 ${snapshot.worldTension}/100）
- 玩家政权：${snapshot.playerAdmin}（领导人：${snapshot.playerLeader}，体制：${snapshot.laws.regimeType}）
- 世界线自定义规则：${snapshot.worldRuleNote || '遵循历史真实推演基线'}
- 关键资源：政治点数 PP=${snapshot.politicalPower}，国库=${snapshot.treasury}，稳定度=${player.stability}%，战争支持度=${player.warSupport}%
- 综合国力 Pp=${player.ppScore}（C=${player.cem.c}, E=${player.cem.e}, M=${player.cem.m}, S=${player.sw.s}, W=${player.sw.w}），DRI=${player.driScore}/10，CAP=${player.capScore}/10
- 法案：征兵=${snapshot.laws.conscription}，经济=${snapshot.laws.economy}，贸易=${snapshot.laws.trade}
- 当前国策：${activeFocus ? `${activeFocus.name} (${activeFocus.progress}/${activeFocus.duration})` : '无'}
- 科研/市政：科技[${snapshot.activeTech?.name || '无'} ${snapshot.activeTech?.progress || 0}/${snapshot.activeTech?.cost || 4}]，市政[${snapshot.activeCivic?.name || '无'} ${snapshot.activeCivic?.progress || 0}/${snapshot.activeCivic?.cost || 4}]
- 国家精神：${snapshot.spirits.map(s => s.name).join('、')}
- 主要列强与邻国态势：${topPowers}

【必须返回的 JSON 结构】
{
  "narrative": "2到3段富有战略纪实感的中文推演报告（每段之间用\\n\\n分隔），交代具体执行过程、国内外反应和局势后果",
  "days_elapsed": 30,
  "deltas": {
    "political_power": 15,
    "treasury": 10,
    "stability": 0,
    "war_support": 0,
    "world_tension": 0,
    "era_score": 1,
    "c": 0, "e": 0, "m": 0, "s": 0, "w": 0,
    "cap": { "administration": 0, "fiscal": 0, "law": 0, "integrity": 0, "services": 0 },
    "dri": { "competition": 0, "pluralism": 0, "liberties": 0, "ruleOfLaw": 0, "checks": 0, "participation": 0, "localDemocracy": 0, "inclusion": 0 }
  },
  "why_summary": "一句话说明本回合数值变动的因果逻辑",
  "focus_progress_delta": 1,
  "tech_progress_delta": 1,
  "civic_progress_delta": 1,
  "wonder_progress_delta": 0,
  "new_spirits": [],
  "remove_spirit_names": [],
  "diplomacy_changes": [
    { "country": "ExactAdminName", "relation_delta": 0, "status": "ally|friendly|neutral|tense|war|puppet|overlord", "reason": "原因" }
  ],
  "territory_changes": [
    { "target_country": "ExactAdminName", "new_owner": "ExactAdminName", "integration": "integrated|unintegrated|puppet|colony", "note": "简短说明" }
  ],
  "other_country_updates": [
    { "country": "ExactAdminName", "stability_delta": 0, "m_delta": 0, "e_delta": 0, "why": "原因" }
  ],
  "crisis_event": ""
}`
}

export async function runLlmTurn(params: {
  settings: LlmSettings
  snapshot: CampaignSnapshot
  recentHistory: string[]
  playerAction: string
  timeStep: 'week' | 'month' | 'quarter' | 'year'
  pushStory: boolean
  triggerCrisis: boolean
}): Promise<LlmTurnResponse> {
  const { settings, snapshot, recentHistory, playerAction, timeStep, pushStory, triggerCrisis } = params

  if (settings.offlineDemo || !settings.apiKey.trim()) {
    return runOfflineHeuristicTurn(snapshot, playerAction, timeStep, pushStory, triggerCrisis)
  }

  const validAdmins = Object.keys(snapshot.polities)
  const systemPrompt = buildSystemPrompt(snapshot, validAdmins)
  const daysHint = timeStep === 'week' ? 7 : timeStep === 'month' ? 30 : timeStep === 'quarter' ? 90 : 365

  const userPrompt = [
    recentHistory.length ? `【近期局势摘要】\n${recentHistory.slice(-4).join('\n')}` : '',
    `【本回合时间跨度】约 ${daysHint} 天（${timeStep}）`,
    `【玩家指令】${playerAction || `推进 ${daysHint} 天，观察国内外自然演进与各国动向`}`,
    pushStory ? '【导演提示】玩家希望剧情加快推进，允许触发重要转折或外交冲突。' : '',
    triggerCrisis ? '【突发危机】请在本回合制造一个符合时代与地缘逻辑的突发国际危机或内政挑战（填写 crisis_event）。' : '',
  ].filter(Boolean).join('\n\n')

  const endpoint = buildEndpoint(settings.baseUrl)
  const isReasoner = settings.model.includes('reasoner') || settings.model.includes('r1')
  const payload: any = {
    model: settings.model.trim() || 'deepseek-chat',
    messages: [
      { role: 'system', content: systemPrompt },
      { role: 'user', content: userPrompt },
    ],
  }
  if (!isReasoner) {
    payload.temperature = settings.temperature
    payload.response_format = { type: 'json_object' }
  }

  const resp = await fetch(endpoint, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${settings.apiKey.trim()}`,
    },
    body: JSON.stringify(payload),
  })

  if (!resp.ok) {
    const errText = await resp.text().catch(() => '')
    throw new Error(`大模型接口返回错误 (HTTP ${resp.status}): ${errText.slice(0, 220)}`)
  }

  const data = await resp.json()
  const rawContent = data?.choices?.[0]?.message?.content
  if (!rawContent) throw new Error('大模型返回内容为空')

  const parsed = extractJsonObject(rawContent)
  return {
    narrative: String(parsed.narrative || '局势按惯性向前推进。'),
    days_elapsed: Number(parsed.days_elapsed) || daysHint,
    deltas: parsed.deltas || {},
    why_summary: parsed.why_summary ? String(parsed.why_summary) : undefined,
    focus_progress_delta: Number(parsed.focus_progress_delta ?? 1),
    tech_progress_delta: Number(parsed.tech_progress_delta ?? 1),
    civic_progress_delta: Number(parsed.civic_progress_delta ?? 1),
    wonder_progress_delta: Number(parsed.wonder_progress_delta ?? 0),
    new_spirits: Array.isArray(parsed.new_spirits) ? parsed.new_spirits : [],
    remove_spirit_names: Array.isArray(parsed.remove_spirit_names) ? parsed.remove_spirit_names : [],
    diplomacy_changes: Array.isArray(parsed.diplomacy_changes) ? parsed.diplomacy_changes : [],
    territory_changes: Array.isArray(parsed.territory_changes) ? parsed.territory_changes : [],
    other_country_updates: Array.isArray(parsed.other_country_updates) ? parsed.other_country_updates : [],
    crisis_event: parsed.crisis_event ? String(parsed.crisis_event) : '',
  }
}

function runOfflineHeuristicTurn(
  snapshot: CampaignSnapshot,
  playerAction: string,
  timeStep: 'week' | 'month' | 'quarter' | 'year',
  pushStory: boolean,
  triggerCrisis: boolean,
): LlmTurnResponse {
  const days = timeStep === 'week' ? 7 : timeStep === 'month' ? 30 : timeStep === 'quarter' ? 90 : 365
  const act = playerAction.trim()
  const adminNames = Object.keys(snapshot.polities).filter(n => n !== snapshot.playerAdmin)
  const mentioned = adminNames.find(name => act.toLowerCase().includes(name.toLowerCase()))

  const isWar = /宣战|进攻|吞并|出兵|闪击|军事打击|占领/.test(act)
  const isAlly = /同盟|结盟|建交|改善关系|友好|条约|互不侵犯/.test(act)
  const isEcon = /经济|基建|工业|减税|财政|投资|贸易|建设/.test(act)
  const isReform = /改革|民主|选举|宪政|反腐|整顿|法治/.test(act)
  const isTech = /科技|科研|研发|核|芯片|大学|军工/.test(act)

  const diploChanges: LlmTurnResponse['diplomacy_changes'] = []
  const territoryChanges: LlmTurnResponse['territory_changes'] = []

  if (mentioned && isWar) {
    diploChanges.push({ country: mentioned, relation_delta: -55, status: 'war', reason: '爆发军事冲突' })
    if (/吞并|占领/.test(act)) {
      territoryChanges.push({ target_country: mentioned, new_owner: snapshot.playerAdmin, integration: 'unintegrated', note: '军事占领并建立临时军管' })
    }
  } else if (mentioned && isAlly) {
    diploChanges.push({ country: mentioned, relation_delta: 20, status: 'ally', reason: '签订双边战略协作条约' })
  } else if (mentioned) {
    diploChanges.push({ country: mentioned, relation_delta: 8, status: 'friendly', reason: '外交接触' })
  }

  const lines: string[] = []
  if (act) {
    lines.push(`【本地演示推演引擎】在 ${snapshot.dateIso} 后的 ${days} 天内，${snapshot.playerAdmin} 围绕「${act}」全面展开国家机器调度。由于未配置在线大模型 API Key，当前由本地确定性规则引擎模拟推演结果。`)
  } else {
    lines.push(`【本地演示推演引擎】时间向前推进了 ${days} 天，${snapshot.playerAdmin} 各部门按现行国策与法案平稳运转，国库与科研进度稳步积累。`)
  }

  if (isWar) {
    lines.push(`前线动员令迅速下达，军工与后勤压力骤增，国际舆论震动，全球紧张度显著攀升。`)
  } else if (isEcon || isTech) {
    lines.push(`财政与产业部门集中投放资源，基础设施与生产能力得到可见巩固，国内市场预期回暖。`)
  } else if (isReform) {
    lines.push(`制度改革议程在议会与地方层层推进，短期内带来既得利益集团的摩擦，但长期治理效能与制度弹性有所提升。`)
  } else {
    lines.push(`内阁各部协调执行指令，主要周边大国正密切评估 ${snapshot.playerAdmin} 的下一步战略意图。`)
  }

  return {
    narrative: lines.join('\n\n'),
    days_elapsed: days,
    deltas: {
      political_power: isReform ? -15 : 18,
      treasury: isEcon ? -25 : snapshot.incomePerTurn,
      stability: isWar ? -4 : isReform ? 2 : 1,
      war_support: isWar ? 8 : isAlly ? -2 : 0,
      world_tension: isWar ? 12 : pushStory ? 3 : 0,
      era_score: 1,
      e: isEcon ? 2.2 : 0.4,
      m: isWar ? 2.5 : isTech ? 1.2 : 0.2,
      s: isWar || isAlly ? 0.02 : 0,
      w: isReform ? 0.02 : 0,
      cap: {
        administration: isReform ? 0.2 : 0.05,
        fiscal: isEcon ? 0.2 : 0,
      },
      dri: isReform ? { ruleOfLaw: 0.2, competition: 0.1 } : isWar ? { liberties: -0.2 } : {},
    },
    why_summary: isWar
      ? '军事行动推高战争支持与紧张度，但消耗稳定度'
      : isEcon
        ? '重点基建与经济投入提升经济能力 E 与财政汲取'
        : isReform
          ? '制度改革微调治理能力与制度指数'
          : '常规施政按现行体制自然累积资源与科研进度',
    focus_progress_delta: 1,
    tech_progress_delta: isTech ? 2 : 1,
    civic_progress_delta: isReform ? 2 : 1,
    wonder_progress_delta: isEcon ? 1 : 0,
    diplomacy_changes: diploChanges,
    territory_changes: territoryChanges,
    crisis_event: triggerCrisis ? '边境贸易摩擦与地区安全警报升温' : '',
  }
}
