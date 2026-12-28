import type { LlmSettings } from '../sandbox/types'
import { canDevolveTrait, getAvailableTraits } from './plagueEngine'
import {
  COUNTRY_POLICIES,
  HUMAN_PERSONAS,
  POLICY_LIST,
  TRAIT_MAP,
  VIRUS_PERSONAS,
} from './traitCatalog'
import type {
  CountryPlagueState,
  CountryPolicyId,
  HumanityAiActionItem,
  HumanityAiDecision,
  PlagueGameState,
  VirusAiDecision,
} from './types'

function buildEndpoint(baseUrl: string): string {
  const clean = baseUrl.trim().replace(/\/+$/, '')
  if (clean.endsWith('/chat/completions')) return clean
  return `${clean}/chat/completions`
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
    throw new Error('模型返回内容未能解析为合法 JSON')
  }
}

async function callOpenAiCompatibleJson(params: {
  settings: LlmSettings
  modelOverride?: string
  systemPrompt: string
  userPrompt: string
}): Promise<{ parsed: any; modelUsed: string }> {
  const { settings, modelOverride, systemPrompt, userPrompt } = params
  const model = (modelOverride || settings.model || 'deepseek-chat').trim()
  const endpoint = buildEndpoint(settings.baseUrl)
  const isReasoner = model.toLowerCase().includes('reasoner') || model.toLowerCase().includes('r1')

  const payload: any = {
    model,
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
    throw new Error(`DeepSeek/LLM 接口错误 (HTTP ${resp.status}): ${errText.slice(0, 180)}`)
  }
  const data = await resp.json()
  const content = data?.choices?.[0]?.message?.content
  if (!content) throw new Error('模型返回内容为空')
  return { parsed: extractJsonObject(content), modelUsed: model }
}

function pickKeyCountriesForHumanity(state: PlagueGameState): CountryPlagueState[] {
  const all = Object.values(state.countries).filter(c => !c.collapsed)
  const selected = new Map<string, CountryPlagueState>()

  // 1. Top 5 hardest-hit infected countries
  all
    .filter(c => c.infected > 0)
    .sort((a, b) => (b.infected / b.population + b.dead / b.population * 2) - (a.infected / a.population + a.dead / a.population * 2))
    .slice(0, 5)
    .forEach(c => selected.set(c.adminName, c))

  // 2. Top 6 geopolitical powers by Pp
  all
    .sort((a, b) => b.ppScore - a.ppScore)
    .slice(0, 6)
    .forEach(c => selected.set(c.adminName, c))

  // 3. Up to 2 uninfected rich hubs (so AI can proactively close airports)
  all
    .filter(c => c.infected === 0)
    .sort((a, b) => b.ppScore - a.ppScore)
    .slice(0, 2)
    .forEach(c => selected.set(c.adminName, c))

  return Array.from(selected.values()).slice(0, 13)
}

function buildVirusPrompts(state: PlagueGameState): { systemPrompt: string; userPrompt: string } {
  const p = state.pathogen
  const personaDef = VIRUS_PERSONAS.find(v => v.id === state.aiConfig.virusPersona) || VIRUS_PERSONAS[2]
  const all = Object.values(state.countries)
  const totalCountries = all.length
  const infPct = ((state.totalInfected / Math.max(1, state.totalPopulation)) * 100).toFixed(2)
  const deadPct = ((state.totalDead / Math.max(1, state.totalPopulation)) * 100).toFixed(2)

  const closedAirports = all.filter(c => !c.airportsOpen).length
  const closedBorders = all.filter(c => !c.bordersOpen).length
  const uninfectedCold = all.filter(c => c.infected === 0 && c.climate === 'cold').length
  const uninfectedHot = all.filter(c => c.infected === 0 && c.climate === 'hot').length
  const uninfectedRich = all.filter(c => c.infected === 0 && c.wealth === 'rich').length

  const avail = getAvailableTraits(p)
  const availLines = avail
    .map(t => `- ${t.id} | ${t.name} [${t.branch}] 耗DNA=${t.cost}${t.cost <= p.dna ? ' (可买)' : ' (DNA不足)'} | ${t.description}`)
    .join('\n')

  const devolvable = p.traits
    .filter(id => canDevolveTrait(p, id))
    .map(id => `${id}(${TRAIT_MAP[id]?.name})`)
    .join('、')

  const systemPrompt = `你是《瘟疫公司 × 地缘政治》双 AI 对抗沙盘中的【病原体总控 AI】，操控病原体「${p.name}」（${p.presetLabel}）与全球人类各国联盟 AI 博弈。

【你的性格流派】${personaDef.label}：${personaDef.desc}

【核心机制提醒】
1. 每次只能从「当前可解锁性状列表」中挑选总 DNA 花费不超过当前余额（${p.dna}）的性状 ID（可一次买 0~3 个，也可以选择暂不消费以攒 DNA 买大招）。
2. 若人类大量停航/封境，可考虑「bird_1（候鸟）」或「water_1/water_2（远洋海运）」绕开封锁；若高纬度寒冷国或富裕发达国迟迟难渗透，补「cold_1/2」或「drug_1/2」；若解药进度飙升，点「genetic_hardening」「genetic_reshuffle」「paranoia」拖慢或倒退解药。
3. 潜伏流注意不要过早点高致死导致宿主烧尽或过早触发全球解药；收割期则需要果断点出高致死症状击溃医疗体系。
4. 严格只输出一个合法的 JSON 对象，不要输出任何额外解释文本。

【返回 JSON 格式】
{
  "evolve_trait_ids": ["trait_id_1"],
  "devolve_trait_ids": [],
  "strategy_label": "4到8字本轮战略标签",
  "reasoning": "2到3句中文战术推理，说明你如何针对人类最新防线见招拆招",
  "monologue": "一句富有科幻/生物演化压迫感的病毒侧独白"
}`

  const recentHumanLogs = state.logs
    .filter(l => l.speaker === 'human_ai' || l.speaker === 'god')
    .slice(-2)
    .map(l => `[第${l.day}天 ${l.title}] ${l.body.slice(0, 180)}`)
    .join('\n')

  const userPrompt = `【当前第 ${state.day} 天 (${state.dateIso} · ${state.scenarioYear}格局)】
- 全球感染：${infPct}%（${state.infectedCountryCount}/${totalCountries} 国受染），全球死亡：${deadPct}%，崩溃国家：${state.collapsedCountryCount}
- 人类发现疫情：${state.globalDiscovered ? '是' : '否（尚在暗处）'}；全球解药进度：${state.cureProgress.toFixed(1)}%${state.cureDeploying ? '（正在投放清零！）' : ''}
- 人类封锁态势：${closedAirports} 国停航，${closedBorders} 国封境；未感染净土分布：寒冷国 ${uninfectedCold} 个、炎热国 ${uninfectedHot} 个、富裕强国 ${uninfectedRich} 个
- 病原体三围：DNA余额=${p.dna} | 传染=${p.infectivity} | 严重=${p.severity} | 致死=${p.lethality} | 抗解药=${p.cureResistance} | 抗寒=${p.coldResist} | 抗热=${p.heatResist} | 抗药=${p.drugResist}
- 已拥有性状：${p.traits.length ? p.traits.map(id => `${id}(${TRAIT_MAP[id]?.name})`).join('、') : '无'}
- 可退化叶节点：${devolvable || '无'}
${state.worldRuleNote ? `- 特殊世界线设定：${state.worldRuleNote}` : ''}
${state.pendingGodEvent ? `- 【刚发生上帝干预事件】${state.pendingGodEvent}` : ''}
${recentHumanLogs ? `【近期人类与世界动向】\n${recentHumanLogs}` : ''}

【当前可解锁性状列表（只能从这里选 ID）】
${availLines || '（全部性状已解锁）'}

请做出病毒 AI 本轮演化决策并返回 JSON。`

  return { systemPrompt, userPrompt }
}

function buildHumanityPrompts(state: PlagueGameState): { systemPrompt: string; userPrompt: string } {
  const personaDef = HUMAN_PERSONAS.find(h => h.id === state.aiConfig.humanPersona) || HUMAN_PERSONAS[2]
  const focusCountries = pickKeyCountriesForHumanity(state)
  const infPct = ((state.totalInfected / Math.max(1, state.totalPopulation)) * 100).toFixed(2)
  const deadPct = ((state.totalDead / Math.max(1, state.totalPopulation)) * 100).toFixed(2)

  const policyLines = POLICY_LIST
    .map(p => `- ${p.id} (${p.name}): ${p.description}`)
    .join('\n')

  const countryLines = focusCountries
    .map(c => {
      const cInf = ((c.infected / c.population) * 100).toFixed(2)
      const cDead = ((c.dead / c.population) * 100).toFixed(2)
      return `- ${c.adminName} | 领导人:${c.leader} | 政体:${c.ideology}(DRI=${c.driScore}, CAP=${c.capScore}, 医疗服务=${c.cap.services}, 行政=${c.cap.administration}) | 稳定:${c.stability}% | 感染:${cInf}% | 死亡:${cDead}% | 封控:${c.lockdownLevel}级 | 机场:${c.airportsOpen ? '开' : '闭'} 边境:${c.bordersOpen ? '开' : '闭'} | 解药资助:${c.cureFundingLevel}级`
    })
    .join('\n')

  const visibleSymptoms = state.globalDiscovered
    ? state.pathogen.traits
      .map(id => TRAIT_MAP[id])
      .filter(t => t && (t.branch === 'symptom' || t.id === 'drug_1' || t.id === 'drug_2' || t.id === 'genetic_hardening' || t.id === 'genetic_reshuffle'))
      .map(t => t!.name)
      .join('、') || '暂仅观测到轻微类流感特征'
    : '尚未确认新型病原体存在（仅有零星地方不明病例传闻）'

  const systemPrompt = `你是《瘟疫公司 × 地缘政治》双 AI 对抗沙盘中的【全球人类各国联盟 AI】，基于 PolityLens 的真实政权制度（DRI 民主与权利、CAP 国家治理能力、历史领导人）推演各国政府的抗疫决策与地缘博弈。

【当前人类阵营基调】${personaDef.label}：${personaDef.desc}

【决策规则】
1. 本轮请挑选 2 到 5 个最关键国家下达政策动作，country 必须严格使用下方列表中的精确英文国名（adminName），policy 必须严格使用政策库中的合法 ID。
2. 体现真实制度约束：
   - 高 DRI 民主国家强制封控/戒严会剧烈消耗稳定度，容易在稳定度偏低时遭遇抗议或被迫解封（lift_restrictions）；
   - 高 CAP 强国（尤其医疗服务 CAP.services 高）投入 fund_cure / international_aid 收益极大；
   - 若尚未全球发现疫情（globalDiscovered=false），各国不应过度恐慌，最多由极少数当事国试探性卫生宣导或淡化舆情（information_control）。
3. 请同时生成一条极具《瘟疫公司》黑色幽默或地缘政治纪实感的全球新闻头条（global_headline）。
4. 严格只输出一个合法 JSON 对象，不要附加额外文字。

【可用政策 ID 列表】
${policyLines}

【返回 JSON 格式】
{
  "country_actions": [
    { "country": "ExactAdminName", "policy": "fund_cure", "reason": "15到35字结合该国体制与局势的决策理由" }
  ],
  "global_headline": "一句新闻跑马灯头条",
  "geopolitics_note": "2句总结本轮各国抗疫协作、分歧或内耗态势的中文简报"
}`

  const userPrompt = `【当前第 ${state.day} 天 (${state.dateIso} · ${state.scenarioYear}历史格局)】
- 疫情是否已公开发现：${state.globalDiscovered ? '是（全球已拉响警报）' : '否（仅暗中蔓延）'}
- 全球公开估算：感染 ${infPct}%（${state.infectedCountryCount} 国波及），死亡 ${deadPct}%，秩序崩溃国家 ${state.collapsedCountryCount} 个
- 全球解药研发：${state.cureStarted ? `${state.cureProgress.toFixed(1)}%${state.cureDeploying ? '（已开始部署）' : ''}` : '尚未立项'}
- 人类已观测到的病原体特征：${visibleSymptoms}
${state.worldRuleNote ? `- 特殊世界线设定：${state.worldRuleNote}` : ''}
${state.pendingGodEvent ? `- 【刚发生上帝干预事件】${state.pendingGodEvent}` : ''}

【重点国家实时档案（只能从以下精确 adminName 选择）】
${countryLines}

请输出各国联盟 AI 本轮的应对动作与新闻头条 JSON。`

  return { systemPrompt, userPrompt }
}

function runOfflineVirusAi(state: PlagueGameState): VirusAiDecision {
  const p = state.pathogen
  const persona = state.aiConfig.virusPersona
  const all = Object.values(state.countries)
  const infCountryRatio = state.infectedCountryCount / Math.max(1, all.length)
  const closedAirports = all.filter(c => !c.airportsOpen).length
  const uninfectedCold = all.filter(c => c.infected === 0 && c.climate === 'cold').length
  const uninfectedHot = all.filter(c => c.infected === 0 && c.climate === 'hot').length
  const uninfectedRich = all.filter(c => c.infected === 0 && c.wealth === 'rich').length

  const evolve: string[] = []
  const devolve: string[] = []
  let simDna = p.dna
  const owned = new Set(p.traits)

  // Stealth persona actively devolves early high-lethality spontaneous mutations
  if (persona === 'stealth' && infCountryRatio < 0.55 && state.cureProgress < 35) {
    const loud = p.traits.find(id => {
      const t = TRAIT_MAP[id]
      return t && (t.effects.lethality || 0) >= 6 && canDevolveTrait(p, id)
    })
    if (loud) {
      devolve.push(loud)
      owned.delete(loud)
      simDna += Math.floor((TRAIT_MAP[loud]?.cost || 6) * 0.45)
    }
  }

  const pickBest = (priorityList: string[], maxCount: number) => {
    for (const tid of priorityList) {
      if (evolve.length >= maxCount) break
      if (owned.has(tid)) continue
      const def = TRAIT_MAP[tid]
      if (!def) continue
      if (!def.prereqs.every(req => owned.has(req))) continue
      if (simDna < def.cost) continue
      evolve.push(tid)
      owned.add(tid)
      simDna -= def.cost
    }
  }

  let strategyLabel = '稳步扩增'
  let reasoning = ''
  let monologue = ''

  if (state.cureProgress >= 45 && !owned.has('genetic_reshuffle')) {
    pickBest(['drug_1', 'genetic_hardening', 'genetic_reshuffle', 'insomnia', 'paranoia', 'drug_2'], 2)
    if (evolve.length) {
      strategyLabel = '干扰解药攻关'
      reasoning = `监测到全球解药已攀升至 ${state.cureProgress.toFixed(0)}%，病毒 AI 紧急投入 DNA 强化抗原隐蔽与耐药屏障，延缓人类疫苗突破。`
      monologue = '你们以为测出了序列？我刚刚重写了整段表面蛋白。'
    }
  }

  if (evolve.length < 2) {
    if (persona === 'stealth') {
      const readyToKill = infCountryRatio >= 0.62 || state.cureProgress >= 38 || state.day >= 170
      if (!readyToKill) {
        const list: string[] = ['air_1', 'water_1', 'livestock_1']
        if (uninfectedCold > 4) list.push('cold_1', 'cold_2')
        if (uninfectedHot > 5) list.push('heat_1')
        if (uninfectedRich > 3) list.push('drug_1', 'drug_2')
        if (closedAirports >= 3) list.push('bird_1', 'water_2')
        list.push('air_2', 'rodent_1', 'cough', 'sneezing', 'extreme_bioaerosol')
        pickBest(list, 2)
        strategyLabel = '静默全球铺网'
        reasoning = reasoning || `当前已渗透 ${state.infectedCountryCount}/${all.length} 国，潜伏流优先补齐水空/动物通道与环境耐受，压制致死率以麻痹各国决策层。`
        monologue = monologue || '在咳嗽引起政客注意前，我已经住进了每一座港口与候机厅。'
      } else {
        pickBest(
          ['cough', 'sneezing', 'pneumonia', 'fever', 'pulmonary_edema', 'hemorrhagic_shock', 'total_organ_failure', 'necrosis', 'drug_1', 'genetic_hardening'],
          2,
        )
        strategyLabel = '潜伏终结·全面收割'
        reasoning = reasoning || `全球感染版图已成型（${state.infectedCountryCount} 国受染），潜伏期正式结束，病毒 AI 集中引爆致命器官症状摧毁医疗与科研系统！`
        monologue = monologue || '棋盘已经铺满。现在，收紧绞索。'
      }
    } else if (persona === 'blitz') {
      const list = [
        'cough', 'sneezing', 'air_1', 'livestock_1', 'pneumonia', 'fever',
        'bird_1', 'water_1', 'pulmonary_edema', 'hemorrhagic_shock', 'necrosis',
        'drug_1', 'cold_1', 'heat_1', 'total_organ_failure',
      ]
      pickBest(list, 2)
      strategyLabel = '高速高压突袭'
      reasoning = reasoning || '闪电突袭流无视暴露风险，同步拉高飞沫传播与高危临床症状，力图在解药成型前直接击穿大国医疗承载力。'
      monologue = monologue || '速度就是一切——倒下的人越多，实验室越空。'
    } else {
      // adaptive
      const list: string[] = []
      if (closedAirports >= 2) list.push('livestock_1', 'bird_1', 'water_1', 'water_2')
      if (uninfectedCold >= 4 && p.coldResist < 1.5) list.push('cold_1', 'cold_2')
      if (uninfectedHot >= 5 && p.heatResist < 1.5) list.push('heat_1', 'heat_2')
      if (uninfectedRich >= 3 && p.drugResist < 1.5) list.push('drug_1', 'drug_2')
      if (state.cureProgress >= 20) list.push('drug_1', 'genetic_hardening', 'rash', 'insomnia', 'paranoia', 'genetic_reshuffle')
      if (infCountryRatio < 0.45) {
        list.push('air_1', 'water_1', 'livestock_1', 'cough', 'sneezing', 'air_2', 'rodent_1', 'blood_1')
      } else {
        list.push('cough', 'pneumonia', 'fever', 'pulmonary_edema', 'hemorrhagic_shock', 'necrosis', 'total_organ_failure')
      }
      pickBest(list, 2)
      strategyLabel = closedAirports >= 2 && evolve.some(id => id === 'bird_1' || id.startsWith('water'))
        ? '绕开封航反制'
        : infCountryRatio >= 0.45
          ? '自适应重症施压'
          : '多路径生态适配'
      reasoning = reasoning || `针对当前 ${closedAirports} 国停航、${uninfectedCold} 个寒冷国未染与 ${state.cureProgress.toFixed(0)}% 解药进度，自适应 AI 精准修补薄弱环节。`
      monologue = monologue || '每一道人类筑起的墙，都在帮我筛选出更致命的钥匙。'
    }
  }

  if (!evolve.length && !devolve.length) {
    strategyLabel = '蛰伏蓄积 DNA'
    reasoning = `当前 DNA (${p.dna}) 暂不足以触发下一阶段关键高阶进化，病毒 AI 选择蓄力等待感染浪潮带来更多变异点数。`
    monologue = '耐心是演化最锋利的武器。'
  }

  return {
    evolve_trait_ids: evolve,
    devolve_trait_ids: devolve,
    strategy_label: strategyLabel,
    reasoning,
    monologue,
    source: 'offline',
    modelUsed: '本地启发式病毒 AI',
  }
}

function runOfflineHumanityAi(state: PlagueGameState): HumanityAiDecision {
  const persona = state.aiConfig.humanPersona
  const focus = pickKeyCountriesForHumanity(state)
  const actions: HumanityAiActionItem[] = []
  const used = new Set<string>()

  const pushAct = (c: CountryPlagueState, policy: CountryPolicyId, reason: string) => {
    if (used.has(c.adminName) || actions.length >= 4) return
    used.add(c.adminName)
    actions.push({ country: c.adminName, policy, reason })
  }

  if (!state.globalDiscovered) {
    const affected = focus.find(c => c.infected > 0)
    if (affected) {
      if (persona === 'economy_first' || persona === 'fragmented') {
        pushAct(affected, 'information_control', `${affected.leader} 政府担心引发市场恐慌，暂将异常病例按季节性流感淡化处理`)
      } else {
        pushAct(affected, 'public_hygiene', `${affected.adminName} 卫生部门监测到聚集性发热，先行倡导戴口罩与临床筛查`)
      }
    }
    return {
      country_actions: actions,
      global_headline: affected
        ? `${affected.adminName} 地方医院上报多起非典型感染病例，国际舆论暂未高度关注。`
        : `全球各地贸易与航运秩序如常，尚未察觉潜伏中的生物危机。`,
      geopolitics_note: '疫情仍处于隐匿潜伏阶段，各国尚未启动跨国应急机制。',
      source: 'offline',
      modelUsed: '本地启发式联盟 AI',
    }
  }

  // Discovered phase
  for (const c of focus) {
    const infFrac = c.infected / c.population
    const deadFrac = c.dead / c.population

    if (persona === 'coalition') {
      if (c.cureFundingLevel < 2 && c.cap.services >= 5.5 && state.cureProgress < 100) {
        pushAct(c, 'fund_cure', `依托 CAP 医疗服务 ${c.cap.services} 与雄厚财政，追加全球解药攻关预算`)
      } else if (infFrac > 0.04 && c.airportsOpen) {
        pushAct(c, 'close_airports', `国内感染率达 ${(infFrac * 100).toFixed(1)}%，配合联防框架紧急熔断国际航班`)
      } else if (infFrac > 0.08 && c.lockdownLevel < 2) {
        pushAct(c, 'lockdown_up', `病例陡增，调动行政机器（CAP.行政 ${c.cap.administration}）升级封控`)
      } else if (deadFrac > 0.015 && !c.medicalSurge) {
        pushAct(c, 'medical_surge', '死亡曲线抬头，启动战时方舱与重症监护床位扩容')
      } else if (infFrac === 0 && state.infectedCountryCount >= 5 && c.airportsOpen) {
        pushAct(c, 'close_airports', '趁本国尚为净土，抢先停航筑起外部防火墙')
      } else if (c.cap.services >= 6.5 && !c.activePolicies.includes('international_aid')) {
        pushAct(c, 'international_aid', '向 WHO 共享基因组测序并援助周边高风险国家')
      }
    } else if (persona === 'economy_first') {
      if (c.stability < 42 && c.lockdownLevel >= 2) {
        pushAct(c, 'lift_restrictions', `国内稳定度跌至 ${c.stability}%，${c.leader} 迫于经济与民意压力宣布部分解封`)
      } else if (infFrac < 0.07 && deadFrac < 0.004 && !c.activePolicies.includes('information_control') && c.lockdownLevel === 0) {
        pushAct(c, 'information_control', '以保增长与维持供应链为优先，呼吁民众不必恐慌、暂不封城')
      } else if (deadFrac >= 0.008 && c.cureFundingLevel < 2) {
        pushAct(c, 'fund_cure', '寄望于特效药尽早上市解决危机，加大商业药企科研补贴')
      } else if (deadFrac >= 0.02 && c.lockdownLevel < 2) {
        pushAct(c, 'lockdown_up', '重症挤兑倒逼内阁放弃观望，被迫出台城市级封控令')
      } else if (infFrac > 0.01 && !c.activePolicies.includes('public_hygiene')) {
        pushAct(c, 'public_hygiene', '推行低成本口罩令与公共场所消杀以替代全面停摆')
      }
    } else {
      // fragmented geopolitics driven by PolityLens DRI & CAP!
      if (c.driScore < 4.5 && (infFrac > 0.05 || deadFrac > 0.01) && c.lockdownLevel < 3) {
        pushAct(c, c.lockdownLevel >= 2 ? 'martial_law' : 'lockdown_up', `集权动员体制（DRI ${c.driScore}）迅速实施强硬封锁与口岸管控`)
      } else if (c.driScore >= 6.5 && c.stability < 48 && c.lockdownLevel >= 2) {
        pushAct(c, 'lift_restrictions', `宪政民主制（DRI ${c.driScore}）遭遇激烈反封锁示威，议会投票放宽管控`)
      } else if (c.cap.services >= 6.5 && c.cureFundingLevel < 2) {
        pushAct(c, 'fund_cure', `${c.adminName} 优先资助本国主导的疫苗研发线以争夺地缘话语权`)
      } else if (infFrac === 0 && c.bordersOpen && state.infectedCountryCount >= 6) {
        pushAct(c, 'close_borders', '单方面关闭陆海口岸，批评邻国防疫不力并实行孤立政策')
      } else if (infFrac > 0.02 && !c.medicalSurge) {
        pushAct(c, 'medical_surge', '动用国家储备紧急扩建医院并限制医疗物资出口')
      }
    }
  }

  if (!actions.length && focus[0]) {
    const leaderC = focus[0]
    pushAct(
      leaderC,
      state.cureProgress < 100 ? 'fund_cure' : 'medical_surge',
      '维持战时应急指挥体系，持续投入资源稳住国内战线',
    )
  }

  const topCountry = actions[0]?.country || focus[0]?.adminName || '多国'
  const topPolicyName = actions[0] ? COUNTRY_POLICIES[actions[0].policy].name : '紧急磋商'
  const headline =
    state.cureProgress >= 75
      ? `【决战时刻】全球解药突破 ${state.cureProgress.toFixed(0)}%，${topCountry} 宣布进入最后冲刺阶段！`
      : persona === 'fragmented'
        ? `【地缘撕裂】${topCountry} 单方面启动「${topPolicyName}」，国际社会围绕疫情责任争执不下。`
        : persona === 'economy_first'
          ? `【经济承压】面对「${state.pathogen.name}」扩散，${topCountry} 等国在保民生与「${topPolicyName}」间艰难摇摆。`
          : `【联防升级】全球已波及 ${state.infectedCountryCount} 国，${topCountry} 带头实施「${topPolicyName}」协同阻击。`

  const geopoliticsNote =
    persona === 'coalition'
      ? `WHO 联防框架运转顺畅，当前全球解药进度 ${state.cureProgress.toFixed(1)}%，主要强国正集中医疗算力与口岸封锁压缩病毒空间。`
      : persona === 'economy_first'
        ? `多国决策层担忧经济衰退而行动滞后，医疗体系与社会稳定正承受病原体加速渗透的双重挤压。`
        : `不同政体（高 DRI 宪政国与高 CAP 集权国）在封控尺度、边境政策与疫苗分配上各行其是，呈现剧烈地缘分化。`

  return {
    country_actions: actions,
    global_headline: headline,
    geopolitics_note: geopoliticsNote,
    source: 'offline',
    modelUsed: '本地启发式联盟 AI',
  }
}

export async function runVirusAiDecision(params: {
  settings: LlmSettings
  state: PlagueGameState
}): Promise<VirusAiDecision> {
  const { settings, state } = params
  if (settings.offlineDemo || !settings.apiKey.trim()) {
    return runOfflineVirusAi(state)
  }
  const { systemPrompt, userPrompt } = buildVirusPrompts(state)
  const { parsed, modelUsed } = await callOpenAiCompatibleJson({
    settings,
    modelOverride: state.aiConfig.virusModel || settings.model,
    systemPrompt,
    userPrompt,
  })
  const evolve = Array.isArray(parsed.evolve_trait_ids)
    ? parsed.evolve_trait_ids.map(String).filter((id: string) => Boolean(TRAIT_MAP[id])).slice(0, 3)
    : []
  const devolve = Array.isArray(parsed.devolve_trait_ids)
    ? parsed.devolve_trait_ids.map(String).filter((id: string) => Boolean(TRAIT_MAP[id])).slice(0, 2)
    : []
  return {
    evolve_trait_ids: evolve,
    devolve_trait_ids: devolve,
    strategy_label: String(parsed.strategy_label || '动态演化').slice(0, 24),
    reasoning: String(parsed.reasoning || '病毒 AI 根据最新世界态势微调演化路线。'),
    monologue: String(parsed.monologue || ''),
    source: 'llm',
    modelUsed,
  }
}

export async function runHumanityAiDecision(params: {
  settings: LlmSettings
  state: PlagueGameState
}): Promise<HumanityAiDecision> {
  const { settings, state } = params
  if (settings.offlineDemo || !settings.apiKey.trim()) {
    return runOfflineHumanityAi(state)
  }
  const { systemPrompt, userPrompt } = buildHumanityPrompts(state)
  const { parsed, modelUsed } = await callOpenAiCompatibleJson({
    settings,
    modelOverride: state.aiConfig.humanModel || settings.model,
    systemPrompt,
    userPrompt,
  })
  const validPolicies = new Set<string>(Object.keys(COUNTRY_POLICIES))
  const actions: HumanityAiActionItem[] = Array.isArray(parsed.country_actions)
    ? parsed.country_actions
      .filter((a: any) => a && typeof a.country === 'string' && validPolicies.has(String(a.policy)))
      .slice(0, 5)
      .map((a: any) => ({
        country: String(a.country),
        policy: String(a.policy) as CountryPolicyId,
        reason: String(a.reason || COUNTRY_POLICIES[String(a.policy) as CountryPolicyId].description).slice(0, 110),
      }))
    : []

  return {
    country_actions: actions,
    global_headline: String(parsed.global_headline || `各国紧急磋商应对「${state.pathogen.name}」最新蔓延态势。`).slice(0, 120),
    geopolitics_note: String(parsed.geopolitics_note || '各国围绕封控力度与科研协作展开激烈博弈。'),
    source: 'llm',
    modelUsed,
  }
}
