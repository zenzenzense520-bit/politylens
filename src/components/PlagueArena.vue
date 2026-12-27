<template>
  <main class="pa-root">
    <LlmConfigModal
      v-if="showLlmModal"
      :model-value="llmSettings"
      @close="showLlmModal = false"
      @save="onSaveLlm"
    />

    <!-- ==================== 1. 双 AI 斗蛐蛐开局配置界面 ==================== -->
    <section v-if="!game" class="pa-setup">
      <div class="pa-setup-bar">
        <div class="year-chips">
          <span class="bar-label">历史剧本年份</span>
          <button
            v-for="y in featuredYears"
            :key="y.year"
            type="button"
            :class="{ active: scenarioYear === y.year }"
            @click="scenarioYear = y.year"
          >
            {{ y.label }}
          </button>
          <select v-model.number="scenarioYear" aria-label="选择任意历史年份快照">
            <option v-for="y in historicalYears" :key="y" :value="y">{{ y }} 年快照</option>
          </select>
        </div>

        <button type="button" class="llm-status-btn" :class="{ ready: llmHasKey }" @click="showLlmModal = true">
          <i class="dot" aria-hidden="true"></i>
          <span v-if="llmHasKey && !llmSettings.offlineDemo">DeepSeek 已就绪：{{ llmSettings.model }}</span>
          <span v-else-if="llmHasKey && llmSettings.offlineDemo">已暂停 API（本地演示双 AI 运行）</span>
          <span v-else>点击填入 DeepSeek 密钥（未填也可本地双 AI 演示）</span>
        </button>
      </div>

      <div v-if="geoLoading" class="pa-loading">正在加载 {{ scenarioYear }} 年 ClioPatria 实控边界与 PolityLens 国家能力数据…</div>
      <div v-else-if="geoError" class="pa-err" role="alert">{{ geoError }}</div>
      <PlagueMap
        v-else-if="loadedGeo && previewCountries"
        :features="loadedGeo.features"
        :countries="previewCountries"
        :selected-admin="patientZeroAdmin"
        :pick-mode="true"
        @pick-country="patientZeroAdmin = $event"
      />

      <div class="pa-setup-grid">
        <!-- 左卡：病原体与爆发地 -->
        <div class="pa-card">
          <div class="card-head">
            <span class="eyebrow">01 / BIO-SCENARIO</span>
            <h1>瘟疫双 AI 对抗沙盘</h1>
            <p>复用 PolityLens 历史国界与 CAP / DRI / Pp 真实国力底盘，让【病毒 AI】与【全球各国联盟 AI】展开实况策略博弈，你可作为上帝随时投放变数。</p>
          </div>

          <div class="preset-row" role="group" aria-label="病原体类型">
            <button
              v-for="preset in pathogenPresets"
              :key="preset.id"
              type="button"
              class="preset-btn"
              :class="{ active: presetId === preset.id }"
              @click="selectPreset(preset)"
            >
              <b>{{ preset.label }}</b>
              <small>{{ preset.tagline }}</small>
            </button>
          </div>

          <div class="form-row-2">
            <label for="pa-pz-select">
              <span>零号爆发国家（可点击上方地图切换，共 {{ availableCountries.length }} 国）</span>
              <select id="pa-pz-select" v-model="patientZeroAdmin">
                <option v-for="c in availableCountries" :key="c.adminName" :value="c.adminName">
                  {{ c.adminName }} · Pp {{ c.ppScore }} · CAP {{ c.capScore }}
                </option>
              </select>
            </label>
            <label for="pa-pathogen-name">
              <span>病原体代号</span>
              <input id="pa-pathogen-name" v-model="pathogenName" type="text" maxlength="40" placeholder="例如：PAX-19 苍白杆菌" />
            </label>
          </div>

          <label class="full-field" for="pa-world-rule">
            <span>自由世界线规则（可选：同时注入病毒 AI 与人类联盟 AI 的提示词）</span>
            <input
              id="pa-world-rule"
              v-model="worldRuleNote"
              type="text"
              maxlength="200"
              placeholder="例如：冷战铁幕阻断美苏医疗情报共享；或：全球各国大选临近极度排斥封锁"
            />
          </label>
        </div>

        <!-- 右卡：双 AI 战阵配置 -->
        <div class="pa-card arena-config-card">
          <div class="card-head">
            <span class="eyebrow">02 / DUAL-AI ARENA</span>
            <h2>双 AI 斗蛐蛐战阵</h2>
            <p>支持填入同一个 DeepSeek Key 分别驱动红蓝双 AI（甚至可用 R1 病毒对战 V3 人类），无 Key 时自动使用内置启发式双 AI 引擎。</p>
          </div>

          <div class="fighter-box virus">
            <div class="fighter-title">
              <strong>🧬 红方 · 病毒演化 AI</strong>
              <span>控制 28 节点性状树与 DNA 节奏</span>
            </div>
            <div class="fighter-fields">
              <label for="pa-v-persona">
                <span>AI 战术性格</span>
                <select id="pa-v-persona" v-model="aiConfig.virusPersona">
                  <option v-for="p in virusPersonas" :key="p.id" :value="p.id">{{ p.label }}</option>
                </select>
              </label>
              <label for="pa-v-model">
                <span>独立模型名（留空跟随默认）</span>
                <input id="pa-v-model" v-model="aiConfig.virusModel" type="text" placeholder="如 deepseek-reasoner" />
              </label>
            </div>
            <small class="persona-hint">{{ currentVirusPersonaDesc }}</small>
          </div>

          <div class="fighter-box human">
            <div class="fighter-title">
              <strong>🏛 蓝方 · 全球人类联盟 AI</strong>
              <span>操控各国封航、封城、解药与政治博弈</span>
            </div>
            <div class="fighter-fields">
              <label for="pa-h-persona">
                <span>AI 阵营基调</span>
                <select id="pa-h-persona" v-model="aiConfig.humanPersona">
                  <option v-for="p in humanPersonas" :key="p.id" :value="p.id">{{ p.label }}</option>
                </select>
              </label>
              <label for="pa-h-model">
                <span>独立模型名（留空跟随默认）</span>
                <input id="pa-h-model" v-model="aiConfig.humanModel" type="text" placeholder="如 deepseek-chat" />
              </label>
            </div>
            <small class="persona-hint">{{ currentHumanPersonaDesc }}</small>
          </div>

          <div class="launch-bar">
            <label for="pa-interval">
              <span>双 AI 决策间隔</span>
              <select id="pa-interval" v-model.number="aiConfig.decisionIntervalDays">
                <option :value="10">每 10 天博弈一次（高频对抗）</option>
                <option :value="15">每 15 天博弈一次（推荐平衡）</option>
                <option :value="25">每 25 天博弈一次（省 Token）</option>
                <option :value="35">每 35 天博弈一次（快进长局）</option>
              </select>
            </label>
            <button
              type="button"
              class="launch-btn"
              :disabled="!loadedGeo || !patientZeroAdmin || geoLoading"
              @click="startMatch"
            >
              开启双 AI 对抗
            </button>
          </div>
        </div>
      </div>
    </section>

    <!-- ==================== 2. 双 AI 实时对抗观战界面 ==================== -->
    <section v-else class="pa-play">
      <!-- 终局横幅 -->
      <div v-if="game.outcome !== 'running'" class="outcome-banner" :class="game.outcome" role="status">
        <div>
          <strong>{{ game.outcome === 'virus_win' ? '☣ 病毒 AI 获胜' : '🛡 全球人类联盟 AI 获胜' }}</strong>
          <p>{{ game.outcomeSummary }}</p>
        </div>
        <div class="outcome-btns">
          <button type="button" @click="exportBattleReport">导出战报 JSON</button>
          <button type="button" class="pri" @click="restartSameSetup">再来一局</button>
          <button type="button" @click="exitToSetup">返回配置</button>
        </div>
      </div>

      <!-- 顶部战情 HUD -->
      <div class="pa-hud">
        <div class="hud-left">
          <div class="hud-title">
            <span class="bio-badge">☣</span>
            <div>
              <strong>{{ game.pathogen.name }}</strong>
              <small>{{ game.dateIso }} · 第 {{ game.day }} 天 · {{ game.scenarioYear }} 世界格局 · 第 {{ game.aiRoundCount }} 轮博弈</small>
            </div>
          </div>

          <div class="sim-controls" role="group" aria-label="推演速度与控制">
            <button
              type="button"
              class="ctrl-play"
              :class="{ running: isPlaying }"
              :disabled="game.outcome !== 'running'"
              @click="togglePlay"
            >
              {{ isPlaying ? '⏸ 暂停推演' : '▶ 开始自动对抗' }}
            </button>
            <div class="speed-pills">
              <button
                v-for="sp in [1, 2, 4]"
                :key="sp"
                type="button"
                :class="{ active: simSpeed === sp }"
                @click="simSpeed = sp"
              >
                {{ sp }}×
              </button>
            </div>
            <button
              type="button"
              class="ctrl-step"
              :disabled="aiBusy || game.outcome !== 'running'"
              @click="stepOneDualAiRound"
            >
              {{ aiBusy ? 'AI 博弈中…' : '⚡ 单步双 AI 回合' }}
            </button>
          </div>
        </div>

        <div class="hud-right">
          <button type="button" class="hud-btn" :class="{ live: usingLiveLlm }" @click="showLlmModal = true">
            {{ usingLiveLlm ? `DeepSeek: ${llmSettings.model}` : '本地双 AI（可点此填 Key）' }}
          </button>
          <button type="button" class="hud-btn" @click="exitToSetup">重置/换剧本</button>
        </div>
      </div>

      <!-- 全球感染 / 死亡 / 解药 / 病原体四维状态条 -->
      <div class="telemetry-strip">
        <div class="tele-card pop-card">
          <div class="tele-head">
            <span>全球人口态势（{{ game.infectedCountryCount }}/{{ totalCountryCount }} 国受染 · {{ game.collapsedCountryCount }} 国崩溃）</span>
            <span class="mono-row">
              <b class="c-red">感 {{ globalInfectedPct }}%</b>
              <b class="c-ash">死 {{ globalDeadPct }}%</b>
              <b class="c-teal">愈 {{ globalCuredPct }}%</b>
            </span>
          </div>
          <div class="stacked-bar" aria-hidden="true">
            <i class="seg-dead" :style="{ width: `${globalDeadPct}%` }"></i>
            <i class="seg-inf" :style="{ width: `${globalInfectedPct}%` }"></i>
            <i class="seg-cured" :style="{ width: `${globalCuredPct}%` }"></i>
          </div>
        </div>

        <div class="tele-card cure-card">
          <div class="tele-head">
            <span>全球解药研发 {{ game.cureDeploying ? '（全面投放中）' : game.cureStarted ? '（联合攻关中）' : game.globalDiscovered ? '（已发现待立项）' : '（尚未察觉）' }}</span>
            <b class="c-blue">{{ game.cureProgress.toFixed(1) }}%</b>
          </div>
          <div
            class="cure-track"
            role="progressbar"
            aria-label="全球解药研发进度"
            :aria-valuenow="Math.round(game.cureProgress)"
            aria-valuemin="0"
            aria-valuemax="100"
          >
            <i :class="{ deploying: game.cureDeploying }" :style="{ width: `${game.cureProgress}%` }"></i>
          </div>
        </div>

        <div class="tele-card virus-card">
          <div class="virus-pills">
            <div><span>DNA</span><b class="c-amber">{{ game.pathogen.dna }}</b></div>
            <div><span>传染</span><b class="c-red">{{ game.pathogen.infectivity }}</b></div>
            <div><span>严重</span><b class="c-orange">{{ game.pathogen.severity }}</b></div>
            <div><span>致死</span><b class="c-crimson">{{ game.pathogen.lethality }}</b></div>
            <div><span>抗解药</span><b class="c-purple">{{ game.pathogen.cureResistance }}</b></div>
          </div>
        </div>
      </div>

      <!-- 《瘟疫公司》灵魂新闻跑马灯 -->
      <div class="news-ticker" aria-live="polite" aria-atomic="true">
        <span class="news-tag">LIVE NEWS</span>
        <p class="news-text">{{ game.headlines[0] }}</p>
        <span class="news-strat">病毒当前态势：<b>{{ game.pathogen.lastStrategyLabel }}</b></span>
      </div>

      <!-- 核心交互疫情地图 -->
      <PlagueMap
        v-if="loadedGeo"
        :features="loadedGeo.features"
        :countries="game.countries"
        :recent-arcs="game.recentArcs"
        :patient-zero-admin="game.patientZeroAdmin"
        :current-day="game.day"
        @god-poke="onGodPoke"
      />

      <!-- 下方双栏：左侧双AI实况战报 + 上帝干预台 ｜ 右侧曲线/进化树/各国榜/调控 -->
      <div class="arena-cols">
        <section class="pa-card feed-pane">
          <div class="feed-head">
            <div class="feed-filters" role="group" aria-label="战报筛选">
              <button type="button" :class="{ active: logFilter === 'all' }" @click="logFilter = 'all'">全部实况</button>
              <button type="button" :class="{ active: logFilter === 'virus_ai' }" @click="logFilter = 'virus_ai'">🧬 病毒 AI</button>
              <button type="button" :class="{ active: logFilter === 'human_ai' }" @click="logFilter = 'human_ai'">🏛 人类 AI</button>
              <button type="button" :class="{ active: logFilter === 'events' }" @click="logFilter = 'events'">⚡ 里程碑/上帝</button>
            </div>
            <span v-if="aiPhaseLabel" class="ai-thinking-pill">{{ aiPhaseLabel }}</span>
          </div>

          <div v-if="aiError" class="pa-err inline-err" role="alert">
            {{ aiError }}
            <button type="button" @click="aiError = ''">关闭</button>
          </div>

          <div ref="feedRef" class="feed-log">
            <article
              v-for="entry in filteredLogs"
              :key="entry.id"
              class="log-card"
              :class="entry.speaker"
            >
              <div class="log-top">
                <strong>{{ entry.title }}</strong>
                <div class="log-meta">
                  <span v-if="entry.modelUsed" class="model-tag" :class="entry.source">{{ entry.modelUsed }}</span>
                  <span>第 {{ entry.day }} 天 · {{ entry.dateLabel }}</span>
                </div>
              </div>
              <div v-if="entry.badges?.length" class="log-badges">
                <span v-for="(b, idx) in entry.badges" :key="idx" class="l-badge" :class="b.tone || 'neutral'">
                  {{ b.text }}
                </span>
              </div>
              <p v-for="(line, lIdx) in splitLines(entry.body)" :key="lIdx" :class="{ quote: line.startsWith('「') }">
                {{ line }}
              </p>
            </article>
          </div>

          <!-- 上帝干预面板 -->
          <div class="god-deck">
            <div class="god-title">
              <span>⚡ 上帝之手（观战随时拱火，下轮注入双 AI 博弈）</span>
              <small>也可点击地图任意国家进行定点投毒/封锁</small>
            </div>
            <div class="god-btns">
              <button
                v-for="ev in godPresets"
                :key="ev.id"
                type="button"
                :title="ev.desc"
                :disabled="game.outcome !== 'running'"
                @click="triggerGodPreset(ev.id)"
              >
                {{ ev.icon }} {{ ev.label }}
              </button>
            </div>
            <form class="god-custom" @submit.prevent="triggerCustomGodEvent">
              <label class="visually-hidden" for="pa-god-input">自定义上帝世界事件</label>
              <input
                id="pa-god-input"
                v-model="customGodInput"
                type="text"
                maxlength="140"
                :disabled="game.outcome !== 'running'"
                placeholder="输入任意自定义天降异象（例如：某大国疫苗厂遭遇停电 / 全球爆发反封锁大游行）…"
              />
              <button type="submit" :disabled="!customGodInput.trim() || game.outcome !== 'running'">注入事件</button>
            </form>
          </div>
        </section>

        <!-- 右侧态势参谋标签页 -->
        <aside class="pa-card side-pane">
          <div class="side-tabs" role="tablist" aria-label="疫情分析视图">
            <button
              type="button"
              role="tab"
              :aria-selected="activeTab === 'chart'"
              :class="{ active: activeTab === 'chart' }"
              @click="switchSideTab('chart')"
            >
              实时曲线
            </button>
            <button
              type="button"
              role="tab"
              :aria-selected="activeTab === 'traits'"
              :class="{ active: activeTab === 'traits' }"
              @click="switchSideTab('traits')"
            >
              进化树 ({{ game.pathogen.traits.length }}/{{ allTraits.length }})
            </button>
            <button
              type="button"
              role="tab"
              :aria-selected="activeTab === 'countries'"
              :class="{ active: activeTab === 'countries' }"
              @click="switchSideTab('countries')"
            >
              各国榜
            </button>
            <button
              type="button"
              role="tab"
              :aria-selected="activeTab === 'config'"
              :class="{ active: activeTab === 'config' }"
              @click="switchSideTab('config')"
            >
              AI 调控
            </button>
          </div>

          <div class="side-body">
            <!-- TAB 1: ECharts 疫情与解药实时曲线 -->
            <div v-show="activeTab === 'chart'" class="tab-panel">
              <div ref="chartRef" class="plague-chart" role="img" aria-label="感染率、死亡率、治愈率与解药进度趋势折线图"></div>
              <div class="mini-kpi-grid">
                <div class="kpi"><span>全球当前感染</span><b class="c-red">{{ formatPop(game.totalInfected) }}</b></div>
                <div class="kpi"><span>全球累计死亡</span><b class="c-ash">{{ formatPop(game.totalDead) }}</b></div>
                <div class="kpi"><span>全球健康/治愈</span><b class="c-teal">{{ formatPop(game.totalHealthy) }}</b></div>
                <div class="kpi"><span>已累计 DNA</span><b class="c-amber">{{ game.pathogen.totalDnaEarned }}</b></div>
              </div>
              <div class="headline-box">
                <h4>近期全球快讯</h4>
                <ul>
                  <li v-for="(h, idx) in game.headlines.slice(0, 6)" :key="idx">{{ h }}</li>
                </ul>
              </div>
            </div>

            <!-- TAB 2: 病毒 28 节点进化树 -->
            <div v-if="activeTab === 'traits'" class="tab-panel">
              <div class="resist-strip">
                <span>抗寒 <b>{{ game.pathogen.coldResist }}</b></span>
                <span>抗热 <b>{{ game.pathogen.heatResist }}</b></span>
                <span>抗药 <b>{{ game.pathogen.drugResist }}</b></span>
                <span>变异率 <b>{{ Math.round(game.pathogen.mutationRate * 100) }}%</b></span>
              </div>
              <div v-for="branch in traitBranches" :key="branch.id" class="trait-group">
                <h4>{{ branch.label }}</h4>
                <div class="trait-grid">
                  <div
                    v-for="t in branch.items"
                    :key="t.id"
                    class="trait-node"
                    :class="traitStatus(t)"
                    :title="t.description"
                  >
                    <div class="tn-top">
                      <b>{{ t.name }}</b>
                      <span>{{ isOwnedTrait(t.id) ? '已进化' : `${t.cost} DNA` }}</span>
                    </div>
                    <small>{{ t.description }}</small>
                  </div>
                </div>
              </div>
            </div>

            <!-- TAB 3: 各国疫情与 PolityLens 能力榜 -->
            <div v-if="activeTab === 'countries'" class="tab-panel">
              <div class="country-tools">
                <input v-model="countrySearch" type="text" aria-label="搜索国家" placeholder="搜索国家或领导人…" />
                <select v-model="countrySort" aria-label="排序方式">
                  <option value="infected">按感染率</option>
                  <option value="dead">按死亡率</option>
                  <option value="pp">按国力 Pp</option>
                  <option value="cure">按解药贡献</option>
                </select>
              </div>
              <div class="country-list">
                <div v-for="c in sortedCountries" :key="c.adminName" class="c-row" :class="{ collapsed: c.collapsed }">
                  <div class="c-row-top">
                    <b>{{ c.adminName }}</b>
                    <span class="c-pct">
                      <em class="c-red">感 {{ pctStr(c.infected, c.population) }}</em>
                      <em class="c-ash">死 {{ pctStr(c.dead, c.population) }}</em>
                    </span>
                  </div>
                  <div class="c-row-sub">
                    <span>{{ c.leader }} · Pp {{ c.ppScore }} · CAP {{ c.capScore }} · DRI {{ c.driScore }} · 稳 {{ Math.round(c.stability) }}%</span>
                  </div>
                  <div class="c-row-tags">
                    <span>{{ lockdownText(c.lockdownLevel) }}</span>
                    <span v-if="!c.airportsOpen" class="warn">停航</span>
                    <span v-if="!c.bordersOpen" class="warn">封境</span>
                    <span v-if="c.cureFundingLevel > 0" class="good">资助解药 Lv.{{ c.cureFundingLevel }}</span>
                    <span v-if="c.collapsed" class="bad">崩溃</span>
                  </div>
                  <small v-if="c.lastActionNote" class="c-note">{{ c.lastActionNote }}</small>
                </div>
              </div>
            </div>

            <!-- TAB 4: 局中双 AI 动态调控 -->
            <div v-if="activeTab === 'config'" class="tab-panel config-tab">
              <h4>局中随时切换双 AI 风格与 DeepSeek 模型</h4>
              <label for="pa-live-vp">
                <span>病毒 AI 战术流派</span>
                <select id="pa-live-vp" v-model="game.aiConfig.virusPersona">
                  <option v-for="p in virusPersonas" :key="p.id" :value="p.id">{{ p.label }}</option>
                </select>
              </label>
              <label for="pa-live-vm">
                <span>病毒 AI 独立模型（留空使用全局默认）</span>
                <input id="pa-live-vm" v-model="game.aiConfig.virusModel" type="text" placeholder="如 deepseek-reasoner" />
              </label>
              <label for="pa-live-hp">
                <span>人类联盟 AI 阵营基调</span>
                <select id="pa-live-hp" v-model="game.aiConfig.humanPersona">
                  <option v-for="p in humanPersonas" :key="p.id" :value="p.id">{{ p.label }}</option>
                </select>
              </label>
              <label for="pa-live-hm">
                <span>人类 AI 独立模型（留空使用全局默认）</span>
                <input id="pa-live-hm" v-model="game.aiConfig.humanModel" type="text" placeholder="如 deepseek-chat" />
              </label>
              <label for="pa-live-int">
                <span>自动决策间隔（天）</span>
                <select id="pa-live-int" v-model.number="game.aiConfig.decisionIntervalDays">
                  <option :value="10">每 10 天</option>
                  <option :value="15">每 15 天</option>
                  <option :value="25">每 25 天</option>
                  <option :value="35">每 35 天</option>
                </select>
              </label>

              <div class="config-actions">
                <button type="button" @click="showLlmModal = true">配置 DeepSeek API Key / 切换在线离线</button>
                <button type="button" @click="exportBattleReport">导出本局完整战报 JSON</button>
              </div>
            </div>
          </div>
        </aside>
      </div>
    </section>
  </main>
</template>

<script>
import { markRaw } from 'vue'
import * as echarts from 'echarts'
import { historicalYears } from '../utils/historical'
import { loadScenarioGeo } from '../sandbox/scenarioLoader'
import { loadLlmSettings, saveLlmSettings } from '../sandbox/llmClient'
import {
  GOD_EVENT_PRESETS,
  HUMAN_PERSONAS,
  PATHOGEN_PRESETS,
  PATHOGEN_TRAITS,
  VIRUS_PERSONAS,
} from '../plague/traitCatalog'
import {
  applyCountryGodPoke,
  applyGodEvent,
  applyHumanityAiDecision,
  applyVirusAiDecision,
  createPlagueGame,
  stepSimulationDays,
} from '../plague/plagueEngine'
import { runHumanityAiDecision, runVirusAiDecision } from '../plague/dualAiClient'
import PlagueMap from './PlagueMap.vue'
import LlmConfigModal from './LlmConfigModal.vue'

const FEATURED_YEARS = [
  { year: 1914, label: '1914 一战前夜' },
  { year: 1938, label: '1938 二战前夕' },
  { year: 1945, label: '1945 战后格局' },
  { year: 1966, label: '1966 冷战铁幕' },
  { year: 1995, label: '1995 全球化初起' },
  { year: 2024, label: '2024 现代世界' },
]

export default {
  name: 'PlagueArena',
  components: { PlagueMap, LlmConfigModal },
  props: {
    worldBank: { type: Object, default: null },
    vdemDataset: { type: Object, default: null },
    nmc: { type: Object, default: null },
  },
  data() {
    return {
      historicalYears,
      featuredYears: FEATURED_YEARS,
      pathogenPresets: PATHOGEN_PRESETS,
      virusPersonas: VIRUS_PERSONAS,
      humanPersonas: HUMAN_PERSONAS,
      allTraits: PATHOGEN_TRAITS,
      godPresets: GOD_EVENT_PRESETS,
      scenarioYear: 2024,
      loadedGeo: null,
      geoLoading: false,
      geoError: '',
      previewGame: null,
      patientZeroAdmin: '',
      presetId: 'virus',
      pathogenName: 'V-77 绯红流感',
      worldRuleNote: '',
      aiConfig: {
        virusModel: '',
        humanModel: '',
        virusPersona: 'adaptive',
        humanPersona: 'fragmented',
        decisionIntervalDays: 15,
      },
      llmSettings: loadLlmSettings(),
      showLlmModal: false,
      game: null,
      isPlaying: false,
      simSpeed: 1,
      tickTimer: null,
      aiBusy: false,
      aiPhaseLabel: '',
      aiError: '',
      logFilter: 'all',
      activeTab: 'chart',
      customGodInput: '',
      countrySearch: '',
      countrySort: 'infected',
      chartInstance: null,
    }
  },
  computed: {
    llmHasKey() {
      return Boolean(this.llmSettings.apiKey?.trim())
    },
    usingLiveLlm() {
      return Boolean(this.llmSettings.apiKey?.trim() && !this.llmSettings.offlineDemo)
    },
    previewCountries() {
      return this.previewGame?.countries || null
    },
    availableCountries() {
      if (!this.previewCountries) return []
      return Object.values(this.previewCountries).sort((a, b) => b.ppScore - a.ppScore)
    },
    currentVirusPersonaDesc() {
      return VIRUS_PERSONAS.find(p => p.id === this.aiConfig.virusPersona)?.desc || ''
    },
    currentHumanPersonaDesc() {
      return HUMAN_PERSONAS.find(p => p.id === this.aiConfig.humanPersona)?.desc || ''
    },
    totalCountryCount() {
      return this.game ? Object.keys(this.game.countries).length : 0
    },
    globalInfectedPct() {
      if (!this.game) return '0.0'
      return ((this.game.totalInfected / Math.max(1, this.game.totalPopulation)) * 100).toFixed(1)
    },
    globalDeadPct() {
      if (!this.game) return '0.0'
      return ((this.game.totalDead / Math.max(1, this.game.totalPopulation)) * 100).toFixed(1)
    },
    globalCuredPct() {
      if (!this.game) return '0.0'
      return ((this.game.totalCured / Math.max(1, this.game.totalPopulation)) * 100).toFixed(1)
    },
    filteredLogs() {
      if (!this.game) return []
      const list = this.game.logs
      if (this.logFilter === 'all') return list
      if (this.logFilter === 'events') return list.filter(l => l.speaker === 'god' || l.speaker === 'system' || l.speaker === 'news')
      return list.filter(l => l.speaker === this.logFilter)
    },
    traitBranches() {
      return [
        { id: 'transmission', label: '传播途径 (Transmission)', items: PATHOGEN_TRAITS.filter(t => t.branch === 'transmission') },
        { id: 'symptom', label: '临床症状 (Symptom)', items: PATHOGEN_TRAITS.filter(t => t.branch === 'symptom') },
        { id: 'ability', label: '环境与抗药能力 (Ability)', items: PATHOGEN_TRAITS.filter(t => t.branch === 'ability') },
      ]
    },
    sortedCountries() {
      if (!this.game) return []
      const q = this.countrySearch.trim().toLowerCase()
      const list = Object.values(this.game.countries).filter(
        c => !q || `${c.adminName} ${c.leader}`.toLowerCase().includes(q),
      )
      if (this.countrySort === 'dead') {
        list.sort((a, b) => b.dead / b.population - a.dead / a.population)
      } else if (this.countrySort === 'pp') {
        list.sort((a, b) => b.ppScore - a.ppScore)
      } else if (this.countrySort === 'cure') {
        list.sort((a, b) => b.cureContribution - a.cureContribution)
      } else {
        list.sort((a, b) => b.infected / b.population - a.infected / a.population || b.dead - a.dead)
      }
      return list.slice(0, 65)
    },
  },
  watch: {
    scenarioYear: {
      immediate: true,
      handler(yr) {
        this.loadPreview(yr)
      },
    },
  },
  mounted() {
    window.addEventListener('resize', this.onResize)
  },
  beforeUnmount() {
    this.stopLoop()
    window.removeEventListener('resize', this.onResize)
    if (this.chartInstance) {
      this.chartInstance.dispose()
      this.chartInstance = null
    }
  },
  methods: {
    async loadPreview(year) {
      this.geoLoading = true
      this.geoError = ''
      try {
        const geo = await loadScenarioGeo(year)
        this.loadedGeo = geo
        const first = Object.keys(geo.adminStats)[0] || ''
        this.previewGame = createPlagueGame({
          geo,
          patientZeroAdmin: first,
          pathogenName: this.pathogenName,
          presetId: this.presetId,
          worldRuleNote: '',
          aiConfig: this.aiConfig,
          worldBank: this.worldBank,
          vdemDataset: this.vdemDataset,
          nmc: this.nmc,
        })
        if (!geo.adminStats[this.patientZeroAdmin]) {
          const top = Object.values(this.previewGame.countries).sort((a, b) => b.ppScore - a.ppScore)[0]
          this.patientZeroAdmin = top?.adminName || first
        }
      } catch (e) {
        this.geoError = e.message
      } finally {
        this.geoLoading = false
      }
    },
    selectPreset(preset) {
      this.presetId = preset.id
      this.pathogenName = preset.defaultName
    },
    onSaveLlm(newSettings) {
      this.llmSettings = newSettings
      saveLlmSettings(newSettings)
    },
    startMatch() {
      if (!this.loadedGeo || !this.patientZeroAdmin) return
      this.stopLoop()
      this.aiError = ''
      this.game = createPlagueGame({
        geo: this.loadedGeo,
        patientZeroAdmin: this.patientZeroAdmin,
        pathogenName: this.pathogenName,
        presetId: this.presetId,
        worldRuleNote: this.worldRuleNote,
        aiConfig: { ...this.aiConfig },
        worldBank: this.worldBank,
        vdemDataset: this.vdemDataset,
        nmc: this.nmc,
      })
      this.activeTab = 'chart'
      this.$nextTick(() => {
        this.initChart()
        this.refreshChart()
        this.scrollFeedBottom()
        // Auto-start playback cleanly!
        this.startLoop()
      })
    },
    restartSameSetup() {
      this.startMatch()
    },
    exitToSetup() {
      this.stopLoop()
      if (this.chartInstance) {
        this.chartInstance.dispose()
        this.chartInstance = null
      }
      this.game = null
      this.aiBusy = false
      this.aiPhaseLabel = ''
      this.aiError = ''
    },
    togglePlay() {
      if (this.isPlaying) {
        this.stopLoop()
      } else {
        this.startLoop()
      }
    },
    startLoop() {
      if (!this.game || this.game.outcome !== 'running') return
      this.stopLoop()
      this.isPlaying = true
      this.tickTimer = setInterval(() => {
        this.onTick()
      }, 380)
    },
    stopLoop() {
      this.isPlaying = false
      if (this.tickTimer) {
        clearInterval(this.tickTimer)
        this.tickTimer = null
      }
    },
    async onTick() {
      if (!this.game || this.game.outcome !== 'running' || this.aiBusy) return
      const res = stepSimulationDays(this.game, this.simSpeed)
      this.refreshChart()

      if (res.outcomeChanged || this.game.outcome !== 'running') {
        this.stopLoop()
        this.$nextTick(() => this.scrollFeedBottom())
        return
      }

      const daysSinceAi = this.game.day - this.game.lastAiDecisionDay
      const interval = Math.max(5, Number(this.game.aiConfig.decisionIntervalDays) || 15)
      const hitInterval = daysSinceAi >= interval
      const hitMilestone = Boolean(res.majorTrigger) && daysSinceAi >= 4

      if (hitInterval || hitMilestone) {
        await this.executeDualAiRound()
      }
    },
    async stepOneDualAiRound() {
      if (!this.game || this.game.outcome !== 'running' || this.aiBusy) return
      const stepDays = Math.max(5, Math.min(15, Number(this.game.aiConfig.decisionIntervalDays) || 12))
      const res = stepSimulationDays(this.game, stepDays)
      this.refreshChart()
      if (res.outcomeChanged || this.game.outcome !== 'running') {
        this.stopLoop()
        this.$nextTick(() => this.scrollFeedBottom())
        return
      }
      await this.executeDualAiRound()
    },
    async executeDualAiRound() {
      if (!this.game || this.game.outcome !== 'running' || this.aiBusy) return
      this.aiBusy = true
      this.aiError = ''
      try {
        // Phase 1: Virus AI evolves
        this.aiPhaseLabel = this.usingLiveLlm ? '🧬 病毒 AI (DeepSeek) 推演演化中…' : '🧬 病毒 AI 推演中…'
        const virusDecision = await runVirusAiDecision({
          settings: this.llmSettings,
          state: this.game,
        })
        if (!this.game) return
        applyVirusAiDecision(this.game, virusDecision)
        this.$nextTick(() => this.scrollFeedBottom())

        // Phase 2: Humanity Coalition AI reacts
        this.aiPhaseLabel = this.usingLiveLlm ? '🏛 人类联盟 AI (DeepSeek) 紧急磋商中…' : '🏛 人类联盟 AI 磋商中…'
        const humanDecision = await runHumanityAiDecision({
          settings: this.llmSettings,
          state: this.game,
        })
        if (!this.game) return
        applyHumanityAiDecision(this.game, humanDecision)
        this.refreshChart()
        this.$nextTick(() => this.scrollFeedBottom())
      } catch (e) {
        this.aiError = `双 AI 请求失败：${e.message}（已暂停自动推演，可检查 Key 或勾选本地演示引擎继续）`
        this.stopLoop()
      } finally {
        this.aiBusy = false
        this.aiPhaseLabel = ''
      }
    },
    triggerGodPreset(presetId) {
      if (!this.game || this.game.outcome !== 'running') return
      applyGodEvent(this.game, presetId)
      this.refreshChart()
      this.$nextTick(() => this.scrollFeedBottom())
    },
    triggerCustomGodEvent() {
      const txt = this.customGodInput.trim()
      if (!txt || !this.game || this.game.outcome !== 'running') return
      applyGodEvent(this.game, 'custom', txt)
      this.customGodInput = ''
      this.$nextTick(() => this.scrollFeedBottom())
    },
    onGodPoke({ adminName, action }) {
      if (!this.game) return
      applyCountryGodPoke(this.game, adminName, action)
      this.refreshChart()
      this.$nextTick(() => this.scrollFeedBottom())
    },
    switchSideTab(tab) {
      this.activeTab = tab
      if (tab === 'chart') {
        this.$nextTick(() => {
          if (!this.chartInstance) this.initChart()
          this.refreshChart()
          this.chartInstance?.resize()
        })
      }
    },
    initChart() {
      const el = this.$refs.chartRef
      if (!el) return
      if (this.chartInstance) {
        this.chartInstance.dispose()
      }
      this.chartInstance = markRaw(echarts.init(el))
    },
    refreshChart() {
      if (!this.chartInstance || !this.game) return
      const hist = this.game.history
      this.chartInstance.setOption({
        backgroundColor: 'transparent',
        tooltip: {
          trigger: 'axis',
          backgroundColor: 'rgba(10,15,22,0.95)',
          borderColor: '#2d3c4f',
          textStyle: { color: '#e5eef7', fontSize: 11.5 },
        },
        legend: {
          top: 2,
          textStyle: { color: '#9ab0c7', fontSize: 11 },
          itemWidth: 12,
          itemHeight: 8,
        },
        grid: { left: 38, right: 14, top: 30, bottom: 24 },
        xAxis: {
          type: 'category',
          data: hist.map(h => `D${h.day}`),
          axisLabel: { color: '#7e93a8', fontSize: 10 },
          axisLine: { lineStyle: { color: '#263445' } },
        },
        yAxis: {
          type: 'value',
          min: 0,
          max: 100,
          axisLabel: { color: '#7e93a8', fontSize: 10, formatter: '{value}%' },
          splitLine: { lineStyle: { color: '#1a2634' } },
        },
        series: [
          {
            name: '感染率',
            type: 'line',
            smooth: true,
            showSymbol: false,
            data: hist.map(h => h.infectedPct),
            lineStyle: { color: '#ff4d5a', width: 2.2 },
            areaStyle: { color: 'rgba(255, 77, 90, 0.14)' },
          },
          {
            name: '死亡率',
            type: 'line',
            smooth: true,
            showSymbol: false,
            data: hist.map(h => h.deadPct),
            lineStyle: { color: '#94a3b8', width: 2 },
          },
          {
            name: '解药进度',
            type: 'line',
            smooth: true,
            showSymbol: false,
            data: hist.map(h => h.cureProgress),
            lineStyle: { color: '#3ea6ff', width: 2.2, type: 'dashed' },
          },
          {
            name: '治愈率',
            type: 'line',
            smooth: true,
            showSymbol: false,
            data: hist.map(h => h.curedPct),
            lineStyle: { color: '#2ec4b6', width: 1.8 },
          },
        ],
      })
    },
    onResize() {
      this.chartInstance?.resize()
    },
    scrollFeedBottom() {
      const el = this.$refs.feedRef
      if (el) el.scrollTop = el.scrollHeight
    },
    isOwnedTrait(id) {
      return Boolean(this.game?.pathogen.traits.includes(id))
    },
    traitStatus(t) {
      if (!this.game) return 'locked'
      if (this.game.pathogen.traits.includes(t.id)) return 'owned'
      const unlocked = t.prereqs.every(req => this.game.pathogen.traits.includes(req))
      if (unlocked) return this.game.pathogen.dna >= t.cost ? 'ready' : 'available'
      return 'locked'
    },
    splitLines(text) {
      return String(text || '').split('\n').filter(Boolean)
    },
    formatPop(n) {
      if (!Number.isFinite(n) || n <= 0) return '0'
      if (n >= 1e8) return `${(n / 1e8).toFixed(2)} 亿`
      if (n >= 1e4) return `${(n / 1e4).toFixed(1)} 万`
      return n.toLocaleString()
    },
    pctStr(part, total) {
      const p = (part / Math.max(1, total)) * 100
      if (p > 0 && p < 0.01) return '<0.01%'
      return `${p.toFixed(p >= 10 ? 1 : 2)}%`
    },
    lockdownText(lvl) {
      return ['无封控', '1级防疫', '2级封城', '3级戒严'][lvl] || '无封控'
    },
    exportBattleReport() {
      if (!this.game) return
      const payload = {
        exportedAt: new Date().toISOString(),
        scenarioYear: this.game.scenarioYear,
        day: this.game.day,
        dateIso: this.game.dateIso,
        outcome: this.game.outcome,
        outcomeSummary: this.game.outcomeSummary,
        pathogen: this.game.pathogen,
        cureProgress: this.game.cureProgress,
        aiConfig: this.game.aiConfig,
        logs: this.game.logs,
        history: this.game.history,
      }
      const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' })
      const url = URL.createObjectURL(blob)
      const a = document.createElement('a')
      a.href = url
      a.download = `plague-arena-${this.game.scenarioYear}-${this.game.pathogen.name.replace(/[^\w\u4e00-\u9fa5-]/g, '_')}.json`
      a.click()
      URL.revokeObjectURL(url)
    },
  },
}
</script>

<style scoped>
.pa-root {
  margin-block-start: 16px;
  color: #dbe4ee;
}

.visually-hidden:where(:not(:focus-within, :active)) {
  position: absolute !important;
  clip-path: inset(50%) !important;
  overflow: hidden !important;
  width: 1px !important;
  height: 1px !important;
  margin: -1px !important;
  padding: 0 !important;
  border: 0 !important;
  white-space: nowrap !important;
}

.pa-setup-bar {
  display: flex;
  justify-content: space-between;
  align-items: center;
  gap: 12px;
  flex-wrap: wrap;
  margin-block-end: 12px;
}
.year-chips {
  display: flex;
  align-items: center;
  gap: 6px;
  flex-wrap: wrap;
}
.bar-label {
  font-size: 12px;
  color: #8e9fb2;
  margin-inline-end: 4px;
}
.year-chips button {
  background: #17202a;
  border: 1px solid #283445;
  color: #9db0c4;
  padding: 6px 11px;
  min-block-size: 28px;
  border-radius: 999px;
  font-size: 12px;
  cursor: pointer;
}
.year-chips button.active {
  background: #ff4d5a;
  color: #180407;
  border-color: #ff4d5a;
  font-weight: 700;
}
.year-chips select {
  background: #17202a;
  border: 1px solid #283445;
  color: #dbe4ee;
  padding: 6px 10px;
  border-radius: 8px;
  font-size: 12.5px;
}

.llm-status-btn {
  display: inline-flex;
  align-items: center;
  gap: 8px;
  background: #18222e;
  border: 1px solid #2f3e52;
  color: #dbe4ee;
  border-radius: 999px;
  padding: 7px 14px;
  min-block-size: 32px;
  font-size: 12.5px;
  cursor: pointer;
}
.llm-status-btn .dot {
  width: 8px;
  height: 8px;
  border-radius: 50%;
  background: #f2b84b;
}
.llm-status-btn.ready .dot {
  background: #37c978;
}

.pa-loading {
  padding: 60px 20px;
  text-align: center;
  background: #0e151f;
  border: 1px solid #263142;
  border-radius: 14px;
  color: #9ab0c7;
}
.pa-err {
  margin-block: 8px;
  padding: 9px 12px;
  border-radius: 8px;
  background: rgba(255, 77, 90, 0.14);
  border: 1px solid rgba(255, 77, 90, 0.4);
  color: #ff949c;
  font-size: 12.5px;
}
.inline-err {
  margin: 8px 14px 0;
  display: flex;
  justify-content: space-between;
  align-items: center;
  gap: 8px;
}
.inline-err button {
  background: none;
  border: 1px solid rgba(255, 148, 156, 0.4);
  color: inherit;
  border-radius: 6px;
  padding: 2px 8px;
  cursor: pointer;
}

.pa-setup-grid {
  display: grid;
  grid-template-columns: minmax(0, 1.15fr) minmax(0, 1fr);
  gap: 16px;
  margin-block-start: 14px;
  align-items: start;
}
.pa-card {
  background: #131922;
  border: 1px solid #253041;
  border-radius: 14px;
  padding: 18px;
}
.eyebrow {
  display: block;
  font-size: 11px;
  letter-spacing: 0.1em;
  color: #ff6b78;
  font-weight: 700;
}
.card-head h1,
.card-head h2 {
  margin: 4px 0 0;
  font-size: 20px;
  color: #f4f8fc;
}
.card-head p {
  margin: 5px 0 14px;
  font-size: 13px;
  color: #8fa3b8;
  line-height: 1.5;
}

.preset-row {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(150px, 1fr));
  gap: 8px;
  margin-block-end: 14px;
}
.preset-btn {
  text-align: start;
  background: #19212d;
  border: 1px solid #293647;
  border-radius: 10px;
  padding: 9px 10px;
  color: #d6e2ee;
  cursor: pointer;
  transition: border-color 0.2s ease, background-color 0.2s ease;
}
.preset-btn:hover:not(:disabled) {
  border-color: #ff6b78;
}
.preset-btn.active {
  background: rgba(255, 77, 90, 0.14);
  border-color: #ff4d5a;
}
.preset-btn b {
  display: block;
  font-size: 13px;
  color: #f3f7fb;
}
.preset-btn small {
  display: block;
  margin-block-start: 3px;
  font-size: 11px;
  color: #8ea3b8;
  line-height: 1.35;
}

.form-row-2 {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 12px;
}
.form-row-2 label,
.full-field,
.fighter-fields label,
.launch-bar label,
.config-tab label {
  display: flex;
  flex-direction: column;
  gap: 5px;
  font-size: 12px;
  color: #9db0c4;
}
.full-field {
  margin-block-start: 12px;
}
.pa-root select,
.pa-root input[type="text"] {
  background: #0b1017;
  border: 1px solid #29374a;
  border-radius: 8px;
  padding: 8px 10px;
  color: #e8eff7;
  font-size: 13px;
}
.pa-root :where(button, select, input):focus-visible {
  outline: 2px solid #ff6b78;
  outline-offset: 2px;
}

.fighter-box {
  border-radius: 11px;
  padding: 12px;
  margin-block-end: 12px;
  border: 1px solid #283447;
  background: #171f2b;
}
.fighter-box.virus {
  border-color: rgba(255, 77, 90, 0.38);
  background: linear-gradient(135deg, rgba(255, 77, 90, 0.08), #151c27 65%);
}
.fighter-box.human {
  border-color: rgba(62, 166, 255, 0.38);
  background: linear-gradient(135deg, rgba(62, 166, 255, 0.08), #151c27 65%);
}
.fighter-title {
  display: flex;
  justify-content: space-between;
  align-items: baseline;
  gap: 8px;
  margin-block-end: 8px;
}
.fighter-title strong { font-size: 14px; color: #f1f6fb; }
.fighter-title span { font-size: 11.5px; color: #8ea3b8; }
.fighter-fields {
  display: grid;
  grid-template-columns: 1.15fr 1fr;
  gap: 10px;
}
.persona-hint {
  display: block;
  margin-block-start: 7px;
  font-size: 11.5px;
  color: #9bb0c5;
}

.launch-bar {
  display: grid;
  grid-template-columns: 1fr auto;
  gap: 12px;
  align-items: end;
  margin-block-start: 4px;
}
.launch-btn {
  background: linear-gradient(135deg, #ff4d5a, #e11d48);
  border: none;
  color: #fff;
  border-radius: 9px;
  padding: 10px 22px;
  min-block-size: 40px;
  font-weight: 700;
  font-size: 14px;
  cursor: pointer;
}
.launch-btn:disabled {
  opacity: 0.45;
  cursor: default;
}

/* ==================== Live Arena ==================== */
.outcome-banner {
  display: flex;
  justify-content: space-between;
  align-items: center;
  gap: 14px;
  flex-wrap: wrap;
  padding: 14px 18px;
  border-radius: 12px;
  margin-block-end: 12px;
}
.outcome-banner.virus_win {
  background: linear-gradient(135deg, rgba(225, 29, 72, 0.28), rgba(24, 14, 20, 0.95));
  border: 1px solid #ff4d5a;
}
.outcome-banner.human_win {
  background: linear-gradient(135deg, rgba(46, 196, 182, 0.25), rgba(14, 24, 30, 0.95));
  border: 1px solid #2ec4b6;
}
.outcome-banner strong { font-size: 17px; color: #fff; }
.outcome-banner p { margin: 4px 0 0; font-size: 13px; color: #dce7f3; }
.outcome-btns { display: flex; gap: 8px; }
.outcome-btns button {
  background: #1b2634;
  border: 1px solid #33465c;
  color: #e6eff8;
  border-radius: 8px;
  padding: 7px 14px;
  cursor: pointer;
  font-size: 12.5px;
}
.outcome-btns button.pri {
  background: #ff4d5a;
  border-color: #ff4d5a;
  color: #fff;
  font-weight: 700;
}

.pa-hud {
  display: flex;
  justify-content: space-between;
  align-items: center;
  gap: 12px;
  flex-wrap: wrap;
  background: #131a24;
  border: 1px solid #273244;
  border-radius: 12px;
  padding: 10px 14px;
  margin-block-end: 10px;
}
.hud-left {
  display: flex;
  align-items: center;
  gap: 16px;
  flex-wrap: wrap;
}
.hud-title {
  display: flex;
  align-items: center;
  gap: 10px;
}
.bio-badge {
  width: 34px;
  height: 34px;
  border-radius: 9px;
  background: rgba(255, 77, 90, 0.16);
  border: 1px solid rgba(255, 77, 90, 0.45);
  color: #ff6b78;
  display: grid;
  place-items: center;
  font-size: 18px;
}
.hud-title strong { display: block; font-size: 15px; color: #f4f8fc; }
.hud-title small { font-size: 11.5px; color: #f2b84b; }

.sim-controls {
  display: flex;
  align-items: center;
  gap: 8px;
  flex-wrap: wrap;
}
.ctrl-play {
  background: #22c55e;
  border: none;
  color: #051c0d;
  font-weight: 700;
  border-radius: 8px;
  padding: 7px 14px;
  min-block-size: 32px;
  font-size: 12.5px;
  cursor: pointer;
}
.ctrl-play.running {
  background: #f59e0b;
  color: #1c1002;
}
.ctrl-play:disabled,
.ctrl-step:disabled {
  opacity: 0.45;
  cursor: default;
}
.speed-pills {
  display: inline-flex;
  background: #0c121a;
  border: 1px solid #263344;
  border-radius: 8px;
  padding: 2px;
  gap: 2px;
}
.speed-pills button {
  background: transparent;
  border: none;
  color: #93a6bb;
  padding: 4px 9px;
  min-block-size: 26px;
  border-radius: 6px;
  font-size: 12px;
  cursor: pointer;
}
.speed-pills button.active {
  background: #27374d;
  color: #fff;
  font-weight: 700;
}
.ctrl-step {
  background: rgba(255, 77, 90, 0.16);
  border: 1px solid rgba(255, 77, 90, 0.45);
  color: #ff949c;
  border-radius: 8px;
  padding: 6px 12px;
  min-block-size: 32px;
  font-size: 12.5px;
  font-weight: 600;
  cursor: pointer;
}
.hud-right {
  display: flex;
  gap: 8px;
  flex-wrap: wrap;
}
.hud-btn {
  background: #1c2634;
  border: 1px solid #2d3e52;
  color: #dbe4ee;
  border-radius: 8px;
  padding: 6px 12px;
  min-block-size: 32px;
  font-size: 12px;
  cursor: pointer;
}
.hud-btn.live {
  border-color: rgba(55, 201, 120, 0.55);
  color: #6be09f;
}

.telemetry-strip {
  display: grid;
  grid-template-columns: minmax(0, 1.35fr) minmax(0, 1fr) auto;
  gap: 10px;
  margin-block-end: 10px;
}
.tele-card {
  background: #131a24;
  border: 1px solid #253041;
  border-radius: 10px;
  padding: 9px 12px;
}
.tele-head {
  display: flex;
  justify-content: space-between;
  align-items: center;
  gap: 8px;
  font-size: 12px;
  color: #9db0c4;
  margin-block-end: 6px;
}
.mono-row {
  display: flex;
  gap: 10px;
  font-family: ui-monospace, monospace;
}
.stacked-bar,
.cure-track {
  height: 8px;
  background: #1c2836;
  border-radius: 999px;
  overflow: hidden;
  display: flex;
}
.seg-dead { background: #64748b; transition: width 0.3s ease; }
.seg-inf { background: #ff4d5a; transition: width 0.3s ease; }
.seg-cured { background: #2ec4b6; transition: width 0.3s ease; }
.cure-track i {
  display: block;
  height: 100%;
  background: linear-gradient(90deg, #2563eb, #38bdf8);
  transition: width 0.3s ease;
}
.cure-track i.deploying {
  background: linear-gradient(90deg, #10b981, #2dd4bf);
}

.virus-pills {
  display: flex;
  gap: 12px;
  align-items: center;
  height: 100%;
}
.virus-pills div { text-align: center; }
.virus-pills span { display: block; font-size: 10.5px; color: #8b9eb2; }
.virus-pills b { font-size: 14px; font-family: ui-monospace, monospace; }

.c-red { color: #ff6b78; }
.c-crimson { color: #fb7185; }
.c-orange { color: #fb923c; }
.c-amber { color: #fbbf24; }
.c-ash { color: #cbd5e1; }
.c-teal { color: #2dd4bf; }
.c-blue { color: #60a5fa; }
.c-purple { color: #c084fc; }

.news-ticker {
  display: flex;
  align-items: center;
  gap: 10px;
  background: #0e141d;
  border: 1px solid #263142;
  border-radius: 10px;
  padding: 7px 12px;
  margin-block-end: 10px;
  font-size: 12.5px;
}
.news-tag {
  background: #ff4d5a;
  color: #160406;
  font-weight: 800;
  font-size: 10.5px;
  letter-spacing: 0.06em;
  padding: 2px 7px;
  border-radius: 4px;
  flex-shrink: 0;
}
.news-text {
  margin: 0;
  flex: 1;
  color: #e6eff8;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}
.news-strat {
  flex-shrink: 0;
  font-size: 11.5px;
  color: #93a6bb;
}
.news-strat b { color: #ff8c94; }

.arena-cols {
  display: grid;
  grid-template-columns: minmax(0, 1.45fr) minmax(330px, 1fr);
  gap: 14px;
  margin-block-start: 12px;
  align-items: stretch;
}
.feed-pane,
.side-pane {
  padding: 0;
  display: flex;
  flex-direction: column;
  height: 580px;
  overflow: hidden;
}
.feed-head {
  display: flex;
  justify-content: space-between;
  align-items: center;
  gap: 8px;
  padding: 10px 14px;
  border-bottom: 1px solid #243041;
  flex-wrap: wrap;
}
.feed-filters {
  display: flex;
  gap: 6px;
  flex-wrap: wrap;
}
.feed-filters button {
  background: #1a2330;
  border: 1px solid #2a384b;
  color: #9db0c4;
  border-radius: 999px;
  padding: 4px 10px;
  min-block-size: 26px;
  font-size: 11.5px;
  cursor: pointer;
}
.feed-filters button.active {
  background: #2d3f57;
  border-color: #60a5fa;
  color: #fff;
  font-weight: 600;
}
.ai-thinking-pill {
  font-size: 11.5px;
  color: #fcd34d;
  background: rgba(251, 191, 36, 0.14);
  border: 1px solid rgba(251, 191, 36, 0.38);
  padding: 3px 10px;
  border-radius: 999px;
}

.feed-log {
  flex: 1;
  overflow-y: auto;
  padding: 12px 14px;
  display: flex;
  flex-direction: column;
  gap: 10px;
}
.log-card {
  border-radius: 10px;
  padding: 10px 12px;
  border: 1px solid #263344;
  background: #161e2a;
}
.log-card.virus_ai {
  border-inline-start: 3px solid #ff4d5a;
  background: linear-gradient(90deg, rgba(255, 77, 90, 0.09), #161e2a 42%);
}
.log-card.human_ai {
  border-inline-start: 3px solid #3ea6ff;
  background: linear-gradient(90deg, rgba(62, 166, 255, 0.09), #161e2a 42%);
}
.log-card.god {
  border-inline-start: 3px solid #f59e0b;
  background: linear-gradient(90deg, rgba(245, 158, 11, 0.1), #161e2a 42%);
}
.log-card.system {
  border-inline-start: 3px solid #2ec4b6;
}
.log-top {
  display: flex;
  justify-content: space-between;
  align-items: center;
  gap: 8px;
  flex-wrap: wrap;
}
.log-top strong { font-size: 13px; color: #f2f7fc; }
.log-meta {
  display: flex;
  align-items: center;
  gap: 7px;
  font-size: 11px;
  color: #8499ae;
}
.model-tag {
  padding: 1px 6px;
  border-radius: 4px;
  background: #212e3f;
  color: #b7c8da;
  font-family: ui-monospace, monospace;
}
.model-tag.llm {
  background: rgba(55, 201, 120, 0.16);
  color: #6be09f;
}
.log-badges {
  display: flex;
  flex-wrap: wrap;
  gap: 5px;
  margin-block: 6px;
}
.l-badge {
  font-size: 11px;
  padding: 2px 7px;
  border-radius: 999px;
  background: #202c3c;
  color: #c7d5e3;
}
.l-badge.virus { background: rgba(255, 77, 90, 0.18); color: #ff949c; }
.l-badge.human { background: rgba(62, 166, 255, 0.18); color: #8bc8ff; }
.l-badge.warn { background: rgba(245, 158, 11, 0.2); color: #fcd34d; }
.l-badge.good { background: rgba(46, 196, 182, 0.2); color: #5eead4; }
.log-card p {
  margin: 4px 0 0;
  font-size: 12.8px;
  line-height: 1.55;
  color: #d6e2ee;
}
.log-card p.quote {
  color: #ff9ca4;
  font-style: italic;
}

.god-deck {
  border-top: 1px solid #243041;
  background: #0f151e;
  padding: 10px 14px 12px;
}
.god-title {
  display: flex;
  justify-content: space-between;
  align-items: baseline;
  gap: 8px;
  flex-wrap: wrap;
  font-size: 12px;
  color: #fcd34d;
  margin-block-end: 7px;
}
.god-title small { color: #8297ac; font-size: 11px; }
.god-btns {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
  margin-block-end: 8px;
}
.god-btns button {
  background: #1b2432;
  border: 1px solid #2f3e52;
  color: #dce7f3;
  border-radius: 7px;
  padding: 5px 9px;
  min-block-size: 28px;
  font-size: 11.5px;
  cursor: pointer;
}
.god-btns button:hover:not(:disabled) {
  border-color: #fbbf24;
  color: #fff;
}
.god-btns button:disabled { opacity: 0.45; cursor: default; }
.god-custom {
  display: flex;
  gap: 8px;
}
.god-custom input {
  flex: 1;
}
.god-custom button {
  background: #f59e0b;
  border: none;
  color: #1c1002;
  font-weight: 700;
  border-radius: 8px;
  padding: 0 14px;
  min-block-size: 34px;
  font-size: 12.5px;
  cursor: pointer;
}
.god-custom button:disabled { opacity: 0.45; cursor: default; }

/* Right Side Tabs */
.side-tabs {
  display: flex;
  border-bottom: 1px solid #243041;
}
.side-tabs button {
  flex: 1;
  background: none;
  border: none;
  border-bottom: 2px solid transparent;
  padding: 11px 4px;
  color: #8499ae;
  font-size: 12px;
  cursor: pointer;
}
.side-tabs button.active {
  color: #f4f8fc;
  border-bottom-color: #ff4d5a;
  font-weight: 700;
}
.side-body {
  flex: 1;
  overflow-y: auto;
  padding: 12px 14px;
}
.plague-chart {
  width: 100%;
  height: 220px;
}
.mini-kpi-grid {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 8px;
  margin-block-start: 10px;
}
.kpi {
  background: #17202c;
  border: 1px solid #263445;
  border-radius: 9px;
  padding: 8px 10px;
}
.kpi span { display: block; font-size: 11px; color: #8b9eb2; }
.kpi b { font-size: 15px; font-family: ui-monospace, monospace; }

.headline-box {
  margin-block-start: 12px;
  border-top: 1px solid #243041;
  padding-block-start: 10px;
}
.headline-box h4 { margin: 0 0 6px; font-size: 12.5px; color: #9db0c4; }
.headline-box ul { margin: 0; padding-inline-start: 16px; font-size: 12px; color: #c4d3e3; line-height: 1.55; }

.resist-strip {
  display: flex;
  justify-content: space-between;
  background: #18212e;
  border-radius: 8px;
  padding: 7px 10px;
  font-size: 11.5px;
  color: #96aac0;
  margin-block-end: 10px;
}
.resist-strip b { color: #f1f6fb; font-family: ui-monospace, monospace; }
.trait-group { margin-block-end: 12px; }
.trait-group h4 { margin: 0 0 7px; font-size: 12.5px; color: #9ab0c7; }
.trait-grid {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 7px;
}
.trait-node {
  border-radius: 8px;
  padding: 7px 8px;
  border: 1px solid #253142;
  background: #141c27;
}
.trait-node.owned {
  background: rgba(255, 77, 90, 0.16);
  border-color: #ff4d5a;
}
.trait-node.ready {
  border-color: rgba(251, 191, 36, 0.5);
  background: rgba(251, 191, 36, 0.07);
}
.trait-node.locked {
  opacity: 0.45;
}
.tn-top {
  display: flex;
  justify-content: space-between;
  align-items: center;
  gap: 4px;
  font-size: 12px;
}
.tn-top span {
  font-size: 10.5px;
  font-family: ui-monospace, monospace;
  color: #fbbf24;
}
.trait-node.owned .tn-top span { color: #ff8c94; }
.trait-node small {
  display: block;
  margin-block-start: 3px;
  font-size: 10.5px;
  color: #8ea3b8;
  line-height: 1.35;
}

.country-tools {
  display: flex;
  gap: 8px;
  margin-block-end: 10px;
}
.country-tools input { flex: 1; }
.country-list {
  display: flex;
  flex-direction: column;
  gap: 7px;
}
.c-row {
  background: #17202c;
  border: 1px solid #253243;
  border-radius: 9px;
  padding: 8px 10px;
}
.c-row.collapsed {
  border-color: rgba(255, 77, 90, 0.45);
  background: rgba(58, 14, 24, 0.35);
}
.c-row-top {
  display: flex;
  justify-content: space-between;
  align-items: center;
  gap: 6px;
  font-size: 13px;
}
.c-pct {
  display: flex;
  gap: 8px;
  font-family: ui-monospace, monospace;
  font-size: 11.5px;
}
.c-pct em { font-style: normal; }
.c-row-sub {
  font-size: 11px;
  color: #8ea3b8;
  margin-block: 3px 5px;
}
.c-row-tags {
  display: flex;
  flex-wrap: wrap;
  gap: 5px;
  font-size: 10.5px;
}
.c-row-tags span {
  background: #202c3b;
  color: #c5d4e3;
  padding: 1px 6px;
  border-radius: 5px;
}
.c-row-tags span.warn { background: rgba(245, 158, 11, 0.2); color: #fcd34d; }
.c-row-tags span.good { background: rgba(46, 196, 182, 0.2); color: #5eead4; }
.c-row-tags span.bad { background: rgba(255, 77, 90, 0.22); color: #ff8c94; }
.c-note {
  display: block;
  margin-block-start: 4px;
  font-size: 11px;
  color: #fbbf24;
}

.config-tab {
  display: flex;
  flex-direction: column;
  gap: 10px;
}
.config-tab h4 { margin: 0; font-size: 13px; color: #9ab0c7; }
.config-actions {
  display: flex;
  flex-direction: column;
  gap: 8px;
  margin-block-start: 8px;
}
.config-actions button {
  background: #1d2837;
  border: 1px solid #30435a;
  color: #e4edf6;
  border-radius: 8px;
  padding: 9px 12px;
  font-size: 12.5px;
  cursor: pointer;
}
.config-actions button:hover:not(:disabled) {
  border-color: #3ea6ff;
}

@media (max-width: 1020px) {
  .pa-setup-grid,
  .telemetry-strip,
  .arena-cols {
    grid-template-columns: 1fr;
  }
  .form-row-2,
  .fighter-fields,
  .launch-bar {
    grid-template-columns: 1fr;
  }
  .feed-pane,
  .side-pane {
    height: auto;
    max-height: 620px;
  }
}
</style>
