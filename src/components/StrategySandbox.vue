<template>
  <div class="sb-root">
    <LlmConfigModal
      v-if="showLlmModal"
      :model-value="llmSettings"
      @close="showLlmModal = false"
      @save="onSaveLlm"
    />

    <!-- ==================== 剧本开局界面 ==================== -->
    <div v-if="!campaign" class="sb-setup">
      <div class="sb-setup-bar">
        <div class="year-chips">
          <span class="bar-label">精选剧本年份</span>
          <button
            v-for="y in featuredYears"
            :key="y.year"
            type="button"
            :class="{ active: scenarioYear === y.year }"
            @click="scenarioYear = y.year"
          >
            {{ y.label }}
          </button>
          <select v-model.number="scenarioYear" aria-label="全部历史年份">
            <option v-for="y in historicalYears" :key="y" :value="y">{{ y }} 年快照</option>
          </select>
        </div>

        <div class="llm-pill-row">
          <button type="button" class="llm-status-btn" :class="{ ready: llmReady }" @click="showLlmModal = true">
            <i class="dot"></i>
            <span v-if="llmSettings.apiKey">大模型：{{ llmSettings.model }}</span>
            <span v-else-if="llmSettings.offlineDemo">本地演示引擎（点击可接入 DeepSeek）</span>
            <span v-else>点击接入 DeepSeek / 大模型 Key</span>
          </button>
        </div>
      </div>

      <div v-if="geoLoading" class="sb-loading">正在加载 {{ scenarioYear }} 年 ClioPatria 历史实控边界…</div>
      <div v-else-if="geoError" class="sb-err">{{ geoError }}</div>
      <SandboxMap
        v-else-if="loadedGeo"
        :features="loadedGeo.features"
        :polities="previewPolities"
        :selected-admin="pickedAdmin"
        :pick-mode="true"
        @pick-country="pickedAdmin = $event"
      />

      <div class="sb-home-grid">
        <div class="sb-card">
          <div class="card-head">
            <div>
              <h2>开启新推演剧本</h2>
              <p>点击上方历史地图任意实体或从列表选择，融合《钢铁雄心4》国策法案、《文明6》科研奇观与 PolityLens 制度约束。</p>
            </div>
          </div>

          <div class="setup-row">
            <label>
              <span>选择执政政权（共 {{ availableAdmins.length }} 个实体）</span>
              <select v-model="pickedAdmin">
                <option value="">— 请选择或点击地图 —</option>
                <option v-for="a in availableAdmins" :key="a.adminName" :value="a.adminName">
                  {{ a.adminName }} (Pp {{ a.ppScore }})
                </option>
              </select>
            </label>
            <label>
              <span>领导人姓名（留空用史实领导人）</span>
              <input v-model="customLeader" type="text" maxlength="60" placeholder="例如：自定义执政官 / 留空沿用史实" />
            </label>
            <button type="button" class="launch-btn" :disabled="!pickedAdmin || geoLoading" @click="startCampaign">
              就任执政
            </button>
          </div>

          <label class="world-rule-box">
            <span>自由世界线设定（可选：向大模型注入任意特殊背景规则）</span>
            <input
              v-model="worldRuleNote"
              type="text"
              maxlength="240"
              placeholder="例如：允许提前研发冷战/现代科技；或：全球陷入资源危机与多极混战"
            />
          </label>

          <div v-if="pickedPolityPreview" class="dossier-box">
            <div class="dossier-head">
              <div>
                <strong>{{ pickedPolityPreview.adminName }}</strong>
                <small>{{ pickedPolityPreview.leader }} · {{ pickedPolityPreview.ideology }} · {{ pickedPolityPreview.dataOrigin }}</small>
              </div>
              <label class="custom-tick">
                <input v-model="enableCustomStats" type="checkbox" />
                <span>自定义初始参数</span>
              </label>
            </div>
            <div class="dossier-grid">
              <label><span>稳定度 (%)</span><input v-model.number="customStats.stability" type="number" min="0" max="100" :disabled="!enableCustomStats" /></label>
              <label><span>战争支持 (%)</span><input v-model.number="customStats.warSupport" type="number" min="0" max="100" :disabled="!enableCustomStats" /></label>
              <label><span>初始国库</span><input v-model.number="customStats.treasury" type="number" min="0" :disabled="!enableCustomStats" /></label>
              <label><span>基本实体 C</span><input v-model.number="customStats.c" type="number" min="1" max="100" step="0.5" :disabled="!enableCustomStats" /></label>
              <label><span>经济能力 E</span><input v-model.number="customStats.e" type="number" min="1" max="100" step="0.5" :disabled="!enableCustomStats" /></label>
              <label><span>军事能力 M</span><input v-model.number="customStats.m" type="number" min="1" max="100" step="0.5" :disabled="!enableCustomStats" /></label>
            </div>
          </div>
        </div>

        <div class="sb-card saves-card">
          <div class="saves-head">
            <h3>推演存档 ({{ savedList.length }})</h3>
            <label class="import-save-btn">
              导入存档
              <input type="file" accept=".json,application/json" hidden @change="importCampaignFile" />
            </label>
          </div>
          <div v-if="!savedList.length" class="empty-saves">暂无历史存档。选择国家开始你的第一局推演。</div>
          <div v-else class="saves-list">
            <div v-for="s in savedList" :key="s.id" class="save-item">
              <div class="save-main" @click="resumeCampaign(s)">
                <b>{{ s.title }}</b>
                <small>{{ s.snapshot.playerLeader }} · {{ s.snapshot.dateIso }} · 第 {{ s.snapshot.turnCount }} 回合</small>
              </div>
              <div class="save-btns">
                <button type="button" @click="exportCampaign(s)">导出</button>
                <button type="button" class="del" @click="removeSave(s.id)">删除</button>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>

    <!-- ==================== 战情室推演界面 ==================== -->
    <div v-else class="sb-play">
      <!-- HOI4 + Civ6 顶部资源 HUD -->
      <div class="hud-bar">
        <div class="hud-identity">
          <b>{{ campaign.snapshot.playerAdmin }}</b>
          <span>{{ campaign.snapshot.playerLeader }} · {{ campaign.snapshot.dateIso }} · {{ campaign.snapshot.eraName }}</span>
        </div>
        <div class="hud-resources">
          <div class="res-pill pp" title="政治点数 (HOI4)：用于切换法案、发动外交或推进国策"><span>PP</span><b>{{ campaign.snapshot.politicalPower }}</b></div>
          <div class="res-pill" title="国内稳定度"><span>稳定</span><b>{{ playerPolity.stability }}%</b></div>
          <div class="res-pill" title="战争支持度"><span>战支</span><b>{{ playerPolity.warSupport }}%</b></div>
          <div class="res-pill gold" title="国库资金与每回合净收入"><span>国库</span><b>{{ campaign.snapshot.treasury }}<small>+{{ campaign.snapshot.incomePerTurn }}</small></b></div>
          <div class="res-pill sci" title="科研与文化产出 (Civ6)"><span>科/文</span><b>+{{ campaign.snapshot.scienceRate }}/+{{ campaign.snapshot.cultureRate }}</b></div>
          <div class="res-pill tension" title="全球紧张度"><span>紧张</span><b>{{ campaign.snapshot.worldTension }}%</b></div>
          <div class="res-pill power" title="PolityLens 综合国力 Pp = (C+E+M)×(S+W)"><span>Pp国力</span><b>{{ playerPolity.ppScore }}</b></div>
        </div>
        <div class="hud-actions">
          <button type="button" class="hud-btn" :class="{ warn: !llmReady }" @click="showLlmModal = true">
            {{ llmSettings.apiKey ? llmSettings.model : (llmSettings.offlineDemo ? '本地引擎' : '接入DeepSeek') }}
          </button>
          <button type="button" class="hud-btn" @click="exitToSetup">剧本/存档</button>
        </div>
      </div>

      <!-- 交互矢量世界地图 -->
      <SandboxMap
        v-if="loadedGeo"
        :features="loadedGeo.features"
        :polities="campaign.snapshot.polities"
        :territory-owners="campaign.snapshot.territoryOwners"
        :player-admin="campaign.snapshot.playerAdmin"
        @quick-action="appendQuickOrder"
      />

      <!-- 下方双栏：左侧战情日志与指令台 + 右侧参谋部标签页 -->
      <div class="play-cols">
        <section class="sb-card story-pane">
          <div ref="logRef" class="turn-log">
            <div
              v-for="(t, idx) in campaign.turns"
              :key="t.n"
              class="turn-item"
              :class="t.role"
            >
              <template v-if="t.role === 'player'">
                <div class="player-msg">
                  <small>执政指令 · {{ t.dateLabel }}</small>
                  <p>{{ t.text }}</p>
                </div>
              </template>
              <template v-else>
                <div class="engine-msg">
                  <div v-if="t.crisis" class="crisis-banner">⚠ 突发事件：{{ t.crisis }}</div>
                  <p v-for="(para, pIdx) in splitParas(t.text)" :key="pIdx">{{ para }}</p>
                  <div v-if="t.territoryChanges?.length" class="changes-row">
                    <span v-for="(tc, cIdx) in t.territoryChanges" :key="cIdx" class="map-chip">
                      🗺 {{ tc.note }}
                    </span>
                  </div>
                  <div v-if="t.statChanges?.length" class="stat-chips">
                    <span
                      v-for="(sc, sIdx) in t.statChanges"
                      :key="sIdx"
                      class="stat-chip"
                      :class="{ good: sc.better === true, bad: sc.better === false }"
                      :title="sc.why"
                    >
                      {{ sc.label }}: {{ sc.from }} → {{ sc.to }}
                    </span>
                  </div>
                  <div class="turn-meta">
                    <span>{{ t.dateLabel }}</span>
                    <span v-if="t.elapsedLabel">{{ t.elapsedLabel }}</span>
                    <button
                      v-if="idx === campaign.turns.length - 1 && campaign.previousSnapshot"
                      type="button"
                      class="redo-btn"
                      :disabled="busy"
                      @click="handleUndoTurn"
                    >
                      撤回/重写本回合
                    </button>
                  </div>
                </div>
              </template>
            </div>

            <div v-if="busy" class="thinking-box">
              <span>{{ llmSettings.apiKey && !llmSettings.offlineDemo ? `正在由 ${llmSettings.model} 推演国内外局势与地图变化…` : '正在由本地引擎推演本回合变化…' }}</span>
              <div class="skel-line"></div>
              <div class="skel-line short"></div>
            </div>
          </div>

          <div class="composer-box">
            <div class="quick-prompts">
              <button type="button" @click="orderInput = '发布五年工业与基础设施建设令，扩大能源、交通与高附加值产能'">+ 工业基建</button>
              <button type="button" @click="orderInput = '整军经武，扩编常备军并推进合成化/现代化军事条令演习'">+ 扩军备战</button>
              <button type="button" @click="orderInput = '推动行政体系与反腐法治改革，强化财政税收汲取能力'">+ 整顿治理</button>
              <button type="button" @click="orderInput = '举办国际峰会，改善与周边大国的关系并签署互利贸易协定'">+ 外交斡旋</button>
            </div>
            <textarea
              v-model="orderInput"
              rows="3"
              maxlength="900"
              placeholder="输入任意政令、战略部署、秘密行动、制度改革或脑洞想法（Ctrl + Enter 发送）…"
              @keydown.ctrl.enter.prevent="submitTurn(false)"
              @keydown.meta.enter.prevent="submitTurn(false)"
            ></textarea>
            <div class="composer-foot">
              <div class="step-select">
                <span>时间步长：</span>
                <button
                  v-for="sp in timeSteps"
                  :key="sp.id"
                  type="button"
                  :class="{ active: timeStep === sp.id }"
                  @click="timeStep = sp.id"
                >
                  {{ sp.label }}
                </button>
              </div>
              <div class="submit-btns">
                <button type="button" class="skip-btn" :disabled="busy" @click="submitTurn(true)">仅跳过时间</button>
                <button type="button" class="send-btn" :disabled="busy || !orderInput.trim()" @click="submitTurn(false)">
                  {{ busy ? '推演中…' : '下达政令' }}
                </button>
              </div>
            </div>
            <div class="composer-opts">
              <label><input v-model="pushStory" type="checkbox" /> 加快剧情冲突与大事件演进 (Push)</label>
              <label><input v-model="triggerCrisis" type="checkbox" /> 本回合附带生成突发国际/内政危机</label>
            </div>
            <div v-if="turnError" class="sb-err">{{ turnError }}</div>
          </div>
        </section>

        <!-- 右侧参谋部标签页 -->
        <aside class="sb-card advisor-pane">
          <div class="advisor-tabs">
            <button type="button" :class="{ active: activeTab === 'hoi' }" @click="activeTab = 'hoi'">国策与法案</button>
            <button type="button" :class="{ active: activeTab === 'civ' }" @click="activeTab = 'civ'">科技与奇观</button>
            <button type="button" :class="{ active: activeTab === 'stats' }" @click="activeTab = 'stats'">国力与制度</button>
            <button type="button" :class="{ active: activeTab === 'diplo' }" @click="activeTab = 'diplo'">外交情报</button>
          </div>

          <div class="advisor-body">
            <!-- TAB 1: HOI4 国策与法案 -->
            <div v-if="activeTab === 'hoi'" class="tab-sec">
              <h4>当前国家精神 (National Spirits)</h4>
              <div class="spirits-wrap">
                <div v-for="sp in campaign.snapshot.spirits" :key="sp.id" class="spirit-badge" :class="sp.tone">
                  <b>{{ sp.name }}</b>
                  <small>{{ sp.description }}</small>
                </div>
              </div>

              <h4>国策树 (National Focus)</h4>
              <div class="focus-list">
                <div
                  v-for="f in campaign.snapshot.focuses"
                  :key="f.id"
                  class="focus-card"
                  :class="{ active: campaign.snapshot.activeFocusId === f.id, done: f.completed }"
                  @click="selectFocus(f)"
                >
                  <div class="focus-top">
                    <b>{{ f.name }}</b>
                    <span>{{ f.completed ? '已完成' : `${f.progress}/${f.duration} 回合` }}</span>
                  </div>
                  <p>{{ f.description }}</p>
                  <small class="focus-eff">效果：{{ f.effects }}</small>
                  <div class="pbar"><i :style="{ width: `${(f.progress / f.duration) * 100}%` }"></i></div>
                </div>
              </div>

              <div class="custom-box">
                <input v-model="newFocusName" type="text" placeholder="自定义国策名称（如：北极航道开发计划）" />
                <button type="button" :disabled="!newFocusName.trim()" @click="addFocus">+ 设为当前国策</button>
              </div>

              <h4>国家法案（切换消耗 30 PP）</h4>
              <div class="laws-grid">
                <label>
                  <span>政体体制</span>
                  <select :value="campaign.snapshot.laws.regimeType" @change="changeLaw('regimeType', $event.target.value)">
                    <option>宪政民主制</option>
                    <option>威权半开放体制</option>
                    <option>高度集权体制</option>
                    <option>战时军事管制</option>
                    <option>议会共和制</option>
                  </select>
                </label>
                <label>
                  <span>征兵法案</span>
                  <select :value="campaign.snapshot.laws.conscription" @change="changeLaw('conscription', $event.target.value)">
                    <option>志愿兵役制</option>
                    <option>有限征兵</option>
                    <option>广泛征兵</option>
                    <option>全国总动员</option>
                    <option>刮地皮式动员</option>
                  </select>
                </label>
                <label>
                  <span>经济法案</span>
                  <select :value="campaign.snapshot.laws.economy" @change="changeLaw('economy', $event.target.value)">
                    <option>平时民用经济</option>
                    <option>早期国家工业化</option>
                    <option>部分战争动员</option>
                    <option>战时经济</option>
                    <option>全面计划统制</option>
                  </select>
                </label>
                <label>
                  <span>贸易法案</span>
                  <select :value="campaign.snapshot.laws.trade" @change="changeLaw('trade', $event.target.value)">
                    <option>开放自由贸易</option>
                    <option>优先出口</option>
                    <option>有限出口管制</option>
                    <option>闭关自守</option>
                  </select>
                </label>
              </div>
              <div v-if="lawNotice" class="law-msg">{{ lawNotice }}</div>
            </div>

            <!-- TAB 2: Civ6 科技、市政与奇观 -->
            <div v-if="activeTab === 'civ'" class="tab-sec">
              <div class="era-banner">
                <span>当前时代：<b>{{ campaign.snapshot.eraName }}</b></span>
                <span>时代分：<b>{{ campaign.snapshot.eraScore }}</b></span>
              </div>

              <h4>当前科技研发 (Tech Slot)</h4>
              <div v-if="campaign.snapshot.activeTech" class="slot-card">
                <div class="focus-top">
                  <b>{{ campaign.snapshot.activeTech.name }}</b>
                  <span>{{ campaign.snapshot.activeTech.completed ? '已突破' : `${campaign.snapshot.activeTech.progress}/${campaign.snapshot.activeTech.cost}` }}</span>
                </div>
                <p>{{ campaign.snapshot.activeTech.description }}</p>
                <div class="pbar"><i :style="{ width: `${(campaign.snapshot.activeTech.progress / campaign.snapshot.activeTech.cost) * 100}%` }"></i></div>
              </div>
              <div class="custom-box">
                <input v-model="newTechName" type="text" placeholder="自由指定新科技方向（如：高超音速导弹 / 芯片自主）" />
                <button type="button" :disabled="!newTechName.trim()" @click="setTech">切换科技</button>
              </div>

              <h4>当前市政改革 (Civic Slot)</h4>
              <div v-if="campaign.snapshot.activeCivic" class="slot-card">
                <div class="focus-top">
                  <b>{{ campaign.snapshot.activeCivic.name }}</b>
                  <span>{{ campaign.snapshot.activeCivic.completed ? '已生效' : `${campaign.snapshot.activeCivic.progress}/${campaign.snapshot.activeCivic.cost}` }}</span>
                </div>
                <p>{{ campaign.snapshot.activeCivic.description }}</p>
                <div class="pbar"><i :style="{ width: `${(campaign.snapshot.activeCivic.progress / campaign.snapshot.activeCivic.cost) * 100}%` }"></i></div>
              </div>
              <div class="custom-box">
                <input v-model="newCivicName" type="text" placeholder="自由指定新市政/制度方向（如：全民社保 / 联邦分权）" />
                <button type="button" :disabled="!newCivicName.trim()" @click="setCivic">切换市政</button>
              </div>

              <h4>国家奇观 / 大工程 (Wonders)</h4>
              <div v-for="w in campaign.snapshot.wonders" :key="w.id" class="slot-card">
                <div class="focus-top">
                  <b>{{ w.name }}</b>
                  <span>{{ w.completed ? '已落成' : `${w.progress}/${w.cost}` }}</span>
                </div>
                <p>{{ w.description }}</p>
                <div class="pbar"><i :style="{ width: `${(w.progress / w.cost) * 100}%` }"></i></div>
              </div>
              <div class="custom-box">
                <input v-model="newWonderName" type="text" placeholder="立项新奇观/大工程（如：跨洲高铁 / 轨道空间站）" />
                <button type="button" :disabled="!newWonderName.trim()" @click="addWonder">+ 发起工程</button>
              </div>

              <div v-if="campaign.snapshot.completedTechs.length || campaign.snapshot.completedCivics.length" class="completed-box">
                <small>已完成里程碑：{{ [...campaign.snapshot.completedTechs, ...campaign.snapshot.completedCivics].join(' · ') }}</small>
              </div>
            </div>

            <!-- TAB 3: PolityLens 国力与制度面板 -->
            <div v-if="activeTab === 'stats'" class="tab-sec">
              <h4>Pp 综合国力方程：Pp = (C + E + M) × (S + W)</h4>
              <div class="pp-big">
                <strong>{{ playerPolity.ppScore }}</strong>
                <span>估算 GDP: ${{ playerPolity.gdpBn }}B · 武装力量: {{ playerPolity.personnel.toLocaleString() }} 人</span>
              </div>
              <div class="metric-bars">
                <div class="m-row"><span>C 基本实体</span><div class="pbar"><i :style="{ width: `${playerPolity.cem.c}%` }"></i></div><b>{{ playerPolity.cem.c }}</b></div>
                <div class="m-row"><span>E 经济能力</span><div class="pbar"><i :style="{ width: `${playerPolity.cem.e}%` }"></i></div><b>{{ playerPolity.cem.e }}</b></div>
                <div class="m-row"><span>M 军事能力</span><div class="pbar"><i :style="{ width: `${playerPolity.cem.m}%` }"></i></div><b>{{ playerPolity.cem.m }}</b></div>
                <div class="m-row"><span>S 战略意图</span><div class="pbar"><i :style="{ width: `${playerPolity.sw.s * 100}%` }"></i></div><b>{{ playerPolity.sw.s }}</b></div>
                <div class="m-row"><span>W 国家意志</span><div class="pbar"><i :style="{ width: `${playerPolity.sw.w * 100}%` }"></i></div><b>{{ playerPolity.sw.w }}</b></div>
              </div>

              <h4>国家能力 CAP（决定政令执行折扣）：{{ playerPolity.capScore }} / 10</h4>
              <div class="metric-bars">
                <div v-for="dim in capDims" :key="dim.key" class="m-row">
                  <span>{{ dim.label }}</span>
                  <div class="pbar"><i :style="{ width: `${playerPolity.cap[dim.key] * 10}%` }"></i></div>
                  <b>{{ playerPolity.cap[dim.key].toFixed(1) }}</b>
                </div>
              </div>

              <h4>民主与权利 DRI：{{ playerPolity.driScore }} / 10</h4>
              <div class="metric-bars">
                <div v-for="dim in driDims" :key="dim.key" class="m-row">
                  <span>{{ dim.label }}</span>
                  <div class="pbar"><i :style="{ width: `${playerPolity.dri[dim.key] * 10}%` }"></i></div>
                  <b>{{ playerPolity.dri[dim.key].toFixed(1) }}</b>
                </div>
              </div>
            </div>

            <!-- TAB 4: 外交与情报 -->
            <div v-if="activeTab === 'diplo'" class="tab-sec">
              <div class="diplo-filter">
                <input v-model="diploSearch" type="text" placeholder="搜索国家或领导人…" />
              </div>
              <div class="diplo-list">
                <div v-for="p in filteredOtherPolities" :key="p.adminName" class="diplo-row">
                  <div class="d-top">
                    <b>{{ p.adminName }}</b>
                    <span class="d-badge" :class="p.diploStatus">{{ diploLabel(p.diploStatus) }} · {{ p.relation }}/100</span>
                  </div>
                  <small>{{ p.leader }} · Pp={{ p.ppScore }} · 稳定 {{ p.stability }}%</small>
                  <div class="pbar"><i :style="{ width: `${p.relation}%`, background: p.relation >= 65 ? '#37c978' : p.relation >= 35 ? '#f2b84b' : '#ff5d5d' }"></i></div>
                  <div class="d-acts">
                    <button type="button" @click="appendQuickOrder(`向 ${p.adminName} 派出外交代表团改善双边关系`)">建交/示好</button>
                    <button type="button" @click="appendQuickOrder(`与 ${p.adminName} 签订互不侵犯与自由贸易协定`)">签协定</button>
                    <button type="button" class="danger" @click="appendQuickOrder(`向 ${p.adminName} 提出领土/主权最后通牒，不从则开战`)">施压/宣战</button>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </aside>
      </div>
    </div>
  </div>
</template>

<script>
import { historicalYears } from '../utils/historical'
import { driDimensions, capacityDimensions } from '../data/regimes'
import { loadScenarioGeo, buildInitialCampaign } from '../sandbox/scenarioLoader'
import { loadLlmSettings, saveLlmSettings, runLlmTurn } from '../sandbox/llmClient'
import {
  applyTurnResponse,
  revertLastTurn,
  enactLawChange,
  createCustomFocus,
  listSavedCampaigns,
  saveCampaign,
  deleteCampaignById,
} from '../sandbox/gameEngine'
import SandboxMap from './SandboxMap.vue'
import LlmConfigModal from './LlmConfigModal.vue'

const FEATURED_YEARS = [
  { year: 1914, label: '1914 一战前夜' },
  { year: 1932, label: '1932 危机年代' },
  { year: 1938, label: '1938 慕尼黑' },
  { year: 1945, label: '1945 战后重塑' },
  { year: 1966, label: '1966 冷战对峙' },
  { year: 1995, label: '1995 转型时代' },
  { year: 2024, label: '2024 当代世界' },
]

export default {
  name: 'StrategySandbox',
  components: { SandboxMap, LlmConfigModal },
  props: {
    worldBank: { type: Object, default: null },
    vdemDataset: { type: Object, default: null },
    nmc: { type: Object, default: null },
  },
  data() {
    return {
      historicalYears,
      featuredYears: FEATURED_YEARS,
      driDims: driDimensions,
      capDims: capacityDimensions,
      scenarioYear: 1938,
      loadedGeo: null,
      geoLoading: false,
      geoError: '',
      previewCampaign: null,
      pickedAdmin: '',
      customLeader: '',
      worldRuleNote: '',
      enableCustomStats: false,
      customStats: { stability: 65, warSupport: 45, treasury: 200, c: 50, e: 50, m: 50 },
      savedList: listSavedCampaigns(),
      campaign: null,
      llmSettings: loadLlmSettings(),
      showLlmModal: false,
      activeTab: 'hoi',
      orderInput: '',
      timeStep: 'month',
      timeSteps: [
        { id: 'week', label: '1周' },
        { id: 'month', label: '1月' },
        { id: 'quarter', label: '1季' },
        { id: 'year', label: '1年' },
      ],
      pushStory: false,
      triggerCrisis: false,
      busy: false,
      turnError: '',
      lawNotice: '',
      newFocusName: '',
      newTechName: '',
      newCivicName: '',
      newWonderName: '',
      diploSearch: '',
    }
  },
  computed: {
    llmReady() {
      return Boolean(this.llmSettings.apiKey?.trim() || this.llmSettings.offlineDemo)
    },
    previewPolities() {
      return this.previewCampaign?.snapshot?.polities || {}
    },
    availableAdmins() {
      return Object.values(this.previewPolities).sort((a, b) => b.ppScore - a.ppScore)
    },
    pickedPolityPreview() {
      if (!this.pickedAdmin) return null
      return this.previewPolities[this.pickedAdmin] || null
    },
    playerPolity() {
      if (!this.campaign) return null
      return this.campaign.snapshot.polities[this.campaign.snapshot.playerAdmin]
    },
    filteredOtherPolities() {
      if (!this.campaign) return []
      const q = this.diploSearch.trim().toLowerCase()
      return Object.values(this.campaign.snapshot.polities)
        .filter(p => p.adminName !== this.campaign.snapshot.playerAdmin)
        .filter(p => !q || `${p.adminName} ${p.leader}`.toLowerCase().includes(q))
        .sort((a, b) => (a.diploStatus === 'war' ? -1 : 0) - (b.diploStatus === 'war' ? -1 : 0) || b.ppScore - a.ppScore)
        .slice(0, 60)
    },
  },
  watch: {
    scenarioYear: {
      immediate: true,
      handler(yr) {
        this.loadYearPreview(yr)
      },
    },
    pickedPolityPreview(p) {
      if (!p) return
      this.customStats = {
        stability: p.stability,
        warSupport: p.warSupport,
        treasury: Math.max(80, Math.round(p.gdpBn * 0.25)),
        c: p.cem.c,
        e: p.cem.e,
        m: p.cem.m,
      }
    },
  },
  methods: {
    async loadYearPreview(year) {
      this.geoLoading = true
      this.geoError = ''
      try {
        const geo = await loadScenarioGeo(year)
        this.loadedGeo = geo
        const firstAdmin = Object.keys(geo.adminStats)[0] || ''
        this.previewCampaign = buildInitialCampaign({
          geo,
          playerAdmin: firstAdmin,
          customLeader: '',
          worldRuleNote: '',
          worldBank: this.worldBank,
          vdemDataset: this.vdemDataset,
          nmc: this.nmc,
        })
        if (!geo.adminStats[this.pickedAdmin]) {
          const top = Object.values(this.previewCampaign.snapshot.polities).sort((a, b) => b.ppScore - a.ppScore)[0]
          this.pickedAdmin = top?.adminName || firstAdmin
        }
      } catch (e) {
        this.geoError = e.message
      } finally {
        this.geoLoading = false
      }
    },
    onSaveLlm(newSettings) {
      this.llmSettings = newSettings
      saveLlmSettings(newSettings)
    },
    startCampaign() {
      if (!this.loadedGeo || !this.pickedAdmin) return
      const camp = buildInitialCampaign({
        geo: this.loadedGeo,
        playerAdmin: this.pickedAdmin,
        customLeader: this.customLeader,
        worldRuleNote: this.worldRuleNote,
        customOverrides: this.enableCustomStats ? { ...this.customStats } : undefined,
        worldBank: this.worldBank,
        vdemDataset: this.vdemDataset,
        nmc: this.nmc,
      })
      this.campaign = camp
      saveCampaign(camp)
      this.savedList = listSavedCampaigns()
      this.turnError = ''
    },
    async resumeCampaign(saved) {
      this.geoLoading = true
      try {
        this.loadedGeo = await loadScenarioGeo(saved.scenarioYear)
        this.campaign = saved
        this.turnError = ''
        this.$nextTick(() => this.scrollLogBottom())
      } catch (e) {
        this.geoError = e.message
      } finally {
        this.geoLoading = false
      }
    },
    exitToSetup() {
      if (this.campaign) {
        saveCampaign(this.campaign)
        this.savedList = listSavedCampaigns()
      }
      this.campaign = null
    },
    removeSave(id) {
      deleteCampaignById(id)
      this.savedList = listSavedCampaigns()
    },
    exportCampaign(s) {
      const blob = new Blob([JSON.stringify(s, null, 2)], { type: 'application/json' })
      const url = URL.createObjectURL(blob)
      const a = document.createElement('a')
      a.href = url
      a.download = `${s.title.replace(/[^a-zA-Z0-9\u4e00-\u9fa5_-]/g, '_')}.json`
      a.click()
      URL.revokeObjectURL(url)
    },
    importCampaignFile(e) {
      const file = e.target.files?.[0]
      if (!file) return
      const reader = new FileReader()
      reader.onload = () => {
        try {
          const parsed = JSON.parse(String(reader.result))
          if (!parsed?.snapshot?.playerAdmin || !parsed?.scenarioYear) throw new Error('非合法沙盘存档格式')
          saveCampaign(parsed)
          this.savedList = listSavedCampaigns()
          this.resumeCampaign(parsed)
        } catch (err) {
          this.geoError = `导入存档失败：${err.message}`
        } finally {
          e.target.value = ''
        }
      }
      reader.readAsText(file, 'utf-8')
    },
    splitParas(text) {
      return String(text || '').split(/\n\s*\n/).filter(Boolean)
    },
    diploLabel(st) {
      return { self: '本国', ally: '同盟', friendly: '友好', neutral: '中立', tense: '紧张', war: '交战中', puppet: '附庸', overlord: '宗主国' }[st] || '中立'
    },
    appendQuickOrder(txt) {
      this.orderInput = this.orderInput.trim() ? `${this.orderInput.trim()}；${txt}` : txt
    },
    scrollLogBottom() {
      const el = this.$refs.logRef
      if (el) el.scrollTop = el.scrollHeight
    },
    async submitTurn(onlySkip) {
      if (!this.campaign || this.busy) return
      const rawOrder = onlySkip ? '' : this.orderInput.trim()
      if (!onlySkip && !rawOrder) return
      if (!this.llmReady) {
        this.showLlmModal = true
        this.turnError = '请先配置 DeepSeek API Key，或勾选“启用本地演示引擎”。'
        return
      }

      this.busy = true
      this.turnError = ''
      const stepLabel = this.timeSteps.find(s => s.id === this.timeStep)?.label || '1月'
      const playerLabel = onlySkip ? `【跳过时间：推进 ${stepLabel}】` : rawOrder

      const recentHistory = this.campaign.turns
        .slice(-6)
        .map(t => `${t.role === 'player' ? '玩家' : '世界'}：${t.text.slice(0, 140)}`)

      try {
        const res = await runLlmTurn({
          settings: this.llmSettings,
          snapshot: this.campaign.snapshot,
          recentHistory,
          playerAction: rawOrder,
          timeStep: this.timeStep,
          pushStory: this.pushStory,
          triggerCrisis: this.triggerCrisis,
        })
        this.campaign = applyTurnResponse(this.campaign, playerLabel, res)
        saveCampaign(this.campaign)
        this.savedList = listSavedCampaigns()
        if (!onlySkip) this.orderInput = ''
        this.$nextTick(() => this.scrollLogBottom())
      } catch (e) {
        this.turnError = e.message
      } finally {
        this.busy = false
      }
    },
    handleUndoTurn() {
      if (!this.campaign?.previousSnapshot) return
      this.campaign = revertLastTurn(this.campaign)
      saveCampaign(this.campaign)
    },
    selectFocus(f) {
      if (f.completed) return
      this.campaign.snapshot.activeFocusId = f.id
      saveCampaign(this.campaign)
    },
    addFocus() {
      if (!this.newFocusName.trim()) return
      this.campaign = createCustomFocus(this.campaign, this.newFocusName, '玩家自定义国家战略规划', 3)
      this.newFocusName = ''
      saveCampaign(this.campaign)
    },
    changeLaw(key, value) {
      const res = enactLawChange(this.campaign, key, value, 30)
      if (!res.ok) {
        this.lawNotice = res.error
        setTimeout(() => { this.lawNotice = '' }, 2500)
        return
      }
      this.campaign = res.updated
      saveCampaign(this.campaign)
      this.lawNotice = `已颁布新法案：${value}（消耗 30 PP）`
      setTimeout(() => { this.lawNotice = '' }, 2500)
    },
    setTech() {
      if (!this.newTechName.trim()) return
      this.campaign.snapshot.activeTech = {
        name: this.newTechName.trim(),
        description: '玩家自由设定的科研突破方向',
        progress: 0,
        cost: 4,
        completed: false,
      }
      this.newTechName = ''
      saveCampaign(this.campaign)
    },
    setCivic() {
      if (!this.newCivicName.trim()) return
      this.campaign.snapshot.activeCivic = {
        name: this.newCivicName.trim(),
        description: '玩家自由设定的制度与市政改革',
        progress: 0,
        cost: 4,
        completed: false,
      }
      this.newCivicName = ''
      saveCampaign(this.campaign)
    },
    addWonder() {
      if (!this.newWonderName.trim()) return
      this.campaign.snapshot.wonders.unshift({
        id: `w_${Date.now()}`,
        name: this.newWonderName.trim(),
        description: '玩家立项的国家级奇观与大工程',
        progress: 0,
        cost: 5,
        completed: false,
      })
      this.newWonderName = ''
      saveCampaign(this.campaign)
    },
  },
}
</script>

<style scoped>
.sb-root { margin-top: 16px; color: #dbe4ee; }
.sb-setup-bar { display: flex; justify-content: space-between; align-items: center; gap: 12px; flex-wrap: wrap; margin-bottom: 12px; }
.year-chips { display: flex; align-items: center; gap: 6px; flex-wrap: wrap; }
.bar-label { font-size: 12px; color: #8e9fb2; margin-right: 4px; }
.year-chips button { background: #17202a; border: 1px solid #263445; color: #9db0c4; padding: 6px 11px; border-radius: 999px; font-size: 12px; cursor: pointer; }
.year-chips button.active { background: #3ea6ff; color: #04121f; border-color: #3ea6ff; font-weight: 600; }
.year-chips select { background: #17202a; border: 1px solid #263445; color: #dbe4ee; padding: 6px 10px; border-radius: 8px; font-size: 12.5px; }

.llm-status-btn { display: inline-flex; align-items: center; gap: 8px; background: #18222e; border: 1px solid #2d3e52; color: #dbe4ee; border-radius: 999px; padding: 7px 14px; font-size: 12.5px; cursor: pointer; }
.llm-status-btn .dot { width: 8px; height: 8px; border-radius: 50%; background: #f2b84b; }
.llm-status-btn.ready .dot { background: #37c978; }

.sb-loading { padding: 60px 20px; text-align: center; background: #0e151f; border: 1px solid #233040; border-radius: 14px; color: #9ab0c7; }
.sb-err { margin-top: 8px; padding: 8px 12px; border-radius: 8px; background: rgba(255, 93, 93, 0.14); border: 1px solid rgba(255, 93, 93, 0.35); color: #ff8e8e; font-size: 12.5px; }

.sb-home-grid { display: grid; grid-template-columns: minmax(0, 1.6fr) minmax(300px, 1fr); gap: 16px; margin-top: 14px; align-items: start; }
.sb-card { background: #141b24; border: 1px solid #233040; border-radius: 14px; padding: 18px; }
.card-head h2 { margin: 0; font-size: 20px; }
.card-head p { margin: 4px 0 14px; color: #8ea3b8; font-size: 13px; }
.setup-row { display: grid; grid-template-columns: 1fr 1fr auto; gap: 12px; align-items: end; }
.setup-row label, .world-rule-box { display: flex; flex-direction: column; gap: 6px; font-size: 12px; color: #9db0c4; }
.setup-row select, .setup-row input, .world-rule-box input { background: #0c1117; border: 1px solid #283648; border-radius: 8px; padding: 9px 11px; color: #e8eff7; font-size: 13.5px; }
.world-rule-box { margin-top: 12px; }
.launch-btn { background: #3ea6ff; border: none; color: #04121f; border-radius: 8px; padding: 10px 20px; font-weight: 700; font-size: 14px; cursor: pointer; }
.launch-btn:disabled { opacity: 0.45; cursor: default; }

.dossier-box { margin-top: 16px; border-top: 1px solid #233040; padding-top: 14px; }
.dossier-head { display: flex; justify-content: space-between; align-items: center; gap: 10px; margin-bottom: 10px; }
.dossier-head strong { display: block; font-size: 16px; }
.dossier-head small { color: #8ea3b8; font-size: 12px; }
.custom-tick { display: flex; align-items: center; gap: 6px; font-size: 12.5px; cursor: pointer; }
.dossier-grid { display: grid; grid-template-columns: repeat(6, 1fr); gap: 10px; }
.dossier-grid label { display: flex; flex-direction: column; gap: 4px; font-size: 11.5px; color: #8ea3b8; }
.dossier-grid input { background: #0c1117; border: 1px solid #283648; border-radius: 6px; padding: 6px 8px; color: #e8eff7; font-family: ui-monospace, monospace; }
.dossier-grid input:disabled { opacity: 0.5; }

.saves-head { display: flex; justify-content: space-between; align-items: center; border-bottom: 1px solid #233040; padding-bottom: 10px; margin-bottom: 10px; }
.saves-head h3 { margin: 0; font-size: 15px; }
.import-save-btn { font-size: 12px; color: #3ea6ff; cursor: pointer; }
.empty-saves { color: #7e93a8; font-size: 13px; padding: 14px 0; }
.saves-list { display: flex; flex-direction: column; gap: 8px; max-height: 290px; overflow-y: auto; }
.save-item { display: flex; justify-content: space-between; align-items: center; gap: 8px; background: #18212d; border-radius: 10px; padding: 9px 12px; }
.save-main { flex: 1; cursor: pointer; }
.save-main b { display: block; font-size: 14px; color: #eef4fa; }
.save-main small { font-size: 11.5px; color: #8ea3b8; }
.save-btns { display: flex; gap: 6px; }
.save-btns button { background: #222e3d; border: none; color: #c4d2e0; padding: 4px 9px; border-radius: 6px; font-size: 11.5px; cursor: pointer; }
.save-btns button.del:hover { background: rgba(255, 93, 93, 0.25); color: #ff8e8e; }

/* Play HUD */
.hud-bar { display: flex; align-items: center; justify-content: space-between; gap: 12px; flex-wrap: wrap; background: #141b24; border: 1px solid #233040; border-radius: 12px; padding: 10px 14px; margin-bottom: 12px; }
.hud-identity b { display: block; font-size: 15px; color: #f1f6fb; }
.hud-identity span { font-size: 12px; color: #f2b84b; }
.hud-resources { display: flex; gap: 8px; flex-wrap: wrap; }
.res-pill { background: #0e141c; border: 1px solid #243243; border-radius: 8px; padding: 4px 10px; display: flex; align-items: baseline; gap: 6px; font-size: 12px; }
.res-pill span { color: #8b9eb2; }
.res-pill b { font-family: ui-monospace, monospace; font-size: 13.5px; color: #e8eff7; }
.res-pill small { color: #37c978; margin-left: 3px; font-size: 11px; }
.res-pill.pp b { color: #64a8ff; }
.res-pill.gold b { color: #f2b84b; }
.res-pill.sci b { color: #70d8c7; }
.res-pill.tension b { color: #ff7b72; }
.res-pill.power b { color: #c084fc; }
.hud-actions { display: flex; gap: 8px; }
.hud-btn { background: #1d2734; border: 1px solid #2d3e52; color: #dbe4ee; border-radius: 8px; padding: 6px 12px; font-size: 12px; cursor: pointer; }
.hud-btn.warn { border-color: #f2b84b; color: #f2b84b; }

.play-cols { display: grid; grid-template-columns: minmax(0, 1.45fr) minmax(320px, 1fr); gap: 14px; margin-top: 14px; align-items: stretch; }
.story-pane { display: flex; flex-direction: column; padding: 0; overflow: hidden; height: 560px; }
.turn-log { flex: 1; overflow-y: auto; padding: 14px 16px; display: flex; flex-direction: column; gap: 14px; }
.player-msg { border-left: 3px solid #3ea6ff; padding: 4px 0 4px 12px; background: rgba(62, 166, 255, 0.06); border-radius: 0 8px 8px 0; }
.player-msg small { font-size: 11px; color: #64a8ff; display: block; }
.player-msg p { margin: 2px 0 0; font-size: 13.5px; }
.engine-msg p { margin: 0 0 10px; font-size: 14px; line-height: 1.65; color: #dce6f0; }
.crisis-banner { background: rgba(255, 93, 93, 0.16); border: 1px solid rgba(255, 93, 93, 0.45); color: #ff9494; padding: 7px 10px; border-radius: 8px; font-size: 12.5px; font-weight: 600; margin-bottom: 8px; }
.changes-row, .stat-chips { display: flex; flex-wrap: wrap; gap: 6px; margin: 6px 0; }
.map-chip { background: rgba(62, 166, 255, 0.15); border: 1px solid rgba(62, 166, 255, 0.4); color: #8bc8ff; font-size: 11.5px; padding: 2px 8px; border-radius: 999px; }
.stat-chip { background: #1b2430; border: 1px solid #2b3a4d; color: #b7c6d6; font-size: 11px; padding: 2px 8px; border-radius: 6px; font-family: ui-monospace, monospace; }
.stat-chip.good { border-color: rgba(55, 201, 120, 0.4); color: #6be09f; }
.stat-chip.bad { border-color: rgba(255, 93, 93, 0.4); color: #ff8e8e; }
.turn-meta { display: flex; gap: 10px; align-items: center; font-size: 11.5px; color: #7e92a6; margin-top: 4px; }
.redo-btn { background: none; border: none; color: #9cb3c9; text-decoration: underline; cursor: pointer; font-size: 11.5px; padding: 0; }

.thinking-box { padding: 8px 0; color: #8ea3b8; font-size: 12.5px; }
.skel-line { height: 10px; border-radius: 5px; background: linear-gradient(90deg, #1b2430, #283648, #1b2430); background-size: 200% 100%; animation: sk 1.2s linear infinite; margin-top: 8px; }
.skel-line.short { width: 65%; }
@keyframes sk { to { background-position: -200% 0; } }

.composer-box { border-top: 1px solid #233040; padding: 10px 14px 12px; background: #10161e; }
.quick-prompts { display: flex; gap: 6px; flex-wrap: wrap; margin-bottom: 8px; }
.quick-prompts button { background: #1a2431; border: 1px solid #29384a; color: #a9bacb; border-radius: 999px; padding: 3px 10px; font-size: 11.5px; cursor: pointer; }
.quick-prompts button:hover { border-color: #3ea6ff; color: #fff; }
.composer-box textarea { width: 100%; box-sizing: border-box; background: #0a0f15; border: 1px solid #263445; border-radius: 8px; padding: 9px 11px; color: #e8eff7; font-size: 13.5px; resize: vertical; }
.composer-box textarea:focus { outline: none; border-color: #3ea6ff; }
.composer-foot { display: flex; justify-content: space-between; align-items: center; gap: 10px; flex-wrap: wrap; margin-top: 8px; }
.step-select { display: flex; align-items: center; gap: 4px; font-size: 12px; color: #8ea3b8; }
.step-select button { background: #18212d; border: 1px solid #273648; color: #9cb0c5; border-radius: 6px; padding: 4px 8px; font-size: 11.5px; cursor: pointer; }
.step-select button.active { background: #263b52; border-color: #3ea6ff; color: #fff; }
.submit-btns { display: flex; gap: 8px; }
.skip-btn { background: #1b2430; border: 1px solid #2c3c50; color: #cbd6e2; border-radius: 8px; padding: 7px 12px; font-size: 12.5px; cursor: pointer; }
.send-btn { background: #3ea6ff; border: none; color: #04121f; border-radius: 8px; padding: 7px 18px; font-weight: 700; font-size: 13px; cursor: pointer; }
.send-btn:disabled, .skip-btn:disabled { opacity: 0.45; cursor: default; }
.composer-opts { display: flex; gap: 16px; flex-wrap: wrap; margin-top: 8px; font-size: 12px; color: #8ea3b8; }
.composer-opts label { display: flex; align-items: center; gap: 5px; cursor: pointer; }

/* Advisor Tabs */
.advisor-pane { display: flex; flex-direction: column; padding: 0; height: 560px; overflow: hidden; }
.advisor-tabs { display: flex; border-bottom: 1px solid #233040; }
.advisor-tabs button { flex: 1; background: none; border: none; border-bottom: 2px solid transparent; padding: 12px 4px; color: #8296aa; font-size: 12.5px; cursor: pointer; }
.advisor-tabs button.active { color: #f1f6fb; border-bottom-color: #3ea6ff; font-weight: 600; }
.advisor-body { flex: 1; overflow-y: auto; padding: 14px 16px; }
.tab-sec h4 { margin: 14px 0 8px; font-size: 13px; color: #9ab0c7; }
.tab-sec h4:first-child { margin-top: 0; }

.spirits-wrap { display: flex; flex-wrap: wrap; gap: 8px; }
.spirit-badge { background: #18212d; border: 1px solid #29384a; border-radius: 8px; padding: 6px 10px; font-size: 12px; }
.spirit-badge.good { border-color: rgba(55, 201, 120, 0.4); }
.spirit-badge.bad { border-color: rgba(255, 93, 93, 0.4); }
.spirit-badge b { display: block; font-size: 12.5px; }
.spirit-badge small { color: #8ea3b8; font-size: 11px; }

.focus-list { display: flex; flex-direction: column; gap: 8px; }
.focus-card, .slot-card { background: #18212d; border: 1px solid #263445; border-radius: 10px; padding: 10px 12px; cursor: pointer; }
.focus-card.active { border-color: #3ea6ff; background: rgba(62, 166, 255, 0.08); }
.focus-card.done { opacity: 0.65; cursor: default; }
.focus-top { display: flex; justify-content: space-between; font-size: 13px; }
.focus-top span { font-size: 11.5px; color: #f2b84b; font-family: ui-monospace, monospace; }
.focus-card p, .slot-card p { margin: 4px 0; font-size: 12px; color: #9cb0c5; }
.focus-eff { display: block; font-size: 11px; color: #6be09f; margin-bottom: 6px; }
.pbar { height: 5px; background: #0f161f; border-radius: 3px; overflow: hidden; margin-top: 4px; }
.pbar i { display: block; height: 100%; background: #3ea6ff; }

.custom-box { display: flex; gap: 8px; margin-top: 8px; }
.custom-box input { flex: 1; background: #0c1117; border: 1px solid #283648; border-radius: 7px; padding: 6px 9px; color: #e8eff7; font-size: 12px; }
.custom-box button { background: #213042; border: 1px solid #30445b; color: #dbe4ee; border-radius: 7px; padding: 6px 10px; font-size: 12px; cursor: pointer; }

.laws-grid { display: grid; grid-template-columns: 1fr 1fr; gap: 8px; }
.laws-grid label { display: flex; flex-direction: column; gap: 4px; font-size: 11.5px; color: #8ea3b8; }
.laws-grid select { background: #0c1117; border: 1px solid #283648; border-radius: 7px; padding: 6px 8px; color: #e8eff7; font-size: 12px; }
.law-msg { margin-top: 8px; font-size: 12px; color: #6be09f; }

.era-banner { display: flex; justify-content: space-between; background: #18212d; border-radius: 8px; padding: 8px 12px; font-size: 12.5px; margin-bottom: 10px; }
.completed-box { margin-top: 12px; color: #7e93a8; }

.pp-big { display: flex; align-items: baseline; gap: 12px; margin-bottom: 8px; }
.pp-big strong { font-size: 28px; color: #c084fc; font-family: ui-monospace, monospace; }
.pp-big span { font-size: 12px; color: #8ea3b8; }
.metric-bars { display: flex; flex-direction: column; gap: 6px; }
.m-row { display: grid; grid-template-columns: 92px 1fr 38px; align-items: center; gap: 8px; font-size: 12px; }
.m-row b { text-align: right; font-family: ui-monospace, monospace; }

.diplo-filter input { width: 100%; box-sizing: border-box; background: #0c1117; border: 1px solid #283648; border-radius: 8px; padding: 7px 10px; color: #e8eff7; font-size: 12.5px; margin-bottom: 10px; }
.diplo-list { display: flex; flex-direction: column; gap: 8px; }
.diplo-row { background: #18212d; border-radius: 9px; padding: 9px 11px; }
.d-top { display: flex; justify-content: space-between; align-items: center; font-size: 13px; }
.d-badge { font-size: 11px; padding: 1px 7px; border-radius: 999px; background: #233040; color: #c4d2e0; }
.d-badge.war { background: rgba(255, 93, 93, 0.25); color: #ff8e8e; }
.d-badge.ally { background: rgba(55, 201, 120, 0.22); color: #6be09f; }
.diplo-row small { display: block; color: #8ea3b8; font-size: 11.5px; margin: 2px 0 5px; }
.d-acts { display: flex; gap: 6px; margin-top: 7px; }
.d-acts button { background: #222e3d; border: none; color: #dbe4ee; padding: 3px 8px; border-radius: 5px; font-size: 11px; cursor: pointer; }
.d-acts button.danger { color: #ff8e8e; }

@media (max-width: 980px) {
  .sb-home-grid, .play-cols { grid-template-columns: 1fr; }
  .setup-row { grid-template-columns: 1fr; }
  .dossier-grid { grid-template-columns: repeat(2, 1fr); }
  .story-pane, .advisor-pane { height: auto; max-height: 600px; }
}
</style>
