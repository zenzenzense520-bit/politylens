<template>
  <div
    ref="boxRef"
    class="pm-mapbox"
    :class="{ pick: pickMode, zoomed: view.k > 1, drag: dragging, full: isFull }"
    @mouseleave="onMouseLeave"
    @wheel="onWheel"
  >
    <div v-if="!pickMode" class="pm-map-modes" role="group" aria-label="疫情地图图层">
      <button type="button" :class="{ active: mapMode === 'infection' }" @click="mapMode = 'infection'">疫情热力</button>
      <button type="button" :class="{ active: mapMode === 'response' }" @click="mapMode = 'response'">防控态势</button>
      <button type="button" :class="{ active: mapMode === 'medical' }" @click="mapMode = 'medical'">医疗能力 CAP</button>
    </div>

    <div class="pm-zoom" role="group" aria-label="地图缩放控制">
      <button type="button" aria-label="放大地图" title="放大" @click="zoomBy(1.6)">+</button>
      <button type="button" aria-label="缩小地图" title="缩小" :disabled="view.k <= 1" @click="zoomBy(0.625)">−</button>
      <button type="button" aria-label="重置地图视野" title="重置视野" :disabled="view.k <= 1" @click="resetView">⌖</button>
      <button
        v-if="!pickMode"
        type="button"
        :aria-label="isFull ? '退出全屏地图' : '全屏地图'"
        :title="isFull ? '退出全屏' : '全屏地图'"
        @click="isFull = !isFull"
      >
        {{ isFull ? '✕' : '⛶' }}
      </button>
    </div>

    <svg
      ref="svgRef"
      :viewBox="`${view.x.toFixed(1)} ${view.y.toFixed(1)} ${(mapW / view.k).toFixed(1)} ${(mapH / view.k).toFixed(1)}`"
      role="img"
      :aria-label="pickMode ? '选择零号病人所在国家地图' : '全球瘟疫双AI实时沙盘地图'"
      @mousedown="onMouseDown"
      @click="onSvgClick"
    >
      <defs>
        <pattern id="pm-collapse-hatch" width="7" height="7" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
          <rect width="3" height="7" fill="#050608" opacity="0.72" />
        </pattern>
        <filter id="pm-glow" x="-30%" y="-30%" width="160%" height="160%">
          <feGaussianBlur stdDeviation="1.8" result="blur" />
          <feMerge>
            <feMergeNode in="blur" />
            <feMergeNode in="SourceGraphic" />
          </feMerge>
        </filter>
      </defs>

      <g class="pm-grid" stroke="#141e2c" stroke-width="0.8">
        <line v-for="x in gridXs" :key="`gx-${x}`" :x1="x" y1="0" :x2="x" :y2="mapH" />
        <line v-for="y in gridYs" :key="`gy-${y}`" x1="0" :y1="y" :x2="mapW" :y2="y" />
      </g>

      <g class="pm-lands">
        <path
          v-for="f in features"
          :key="f.uid"
          class="pm-land"
          :class="{
            sel: f.owner === selectedHighlight,
            pulse: isPulsing(f.owner),
          }"
          :data-uid="f.uid"
          :d="f.d"
          :style="{ fill: fillFor(f) }"
          @mousemove="onPathMove(f, $event)"
        />
      </g>

      <!-- 秩序崩溃国家斜纹层 -->
      <g v-if="!pickMode" class="pm-collapsed-layer" pointer-events="none">
        <path
          v-for="f in collapsedFeatures"
          :key="`col-${f.uid}`"
          :d="f.d"
          fill="url(#pm-collapse-hatch)"
        />
      </g>

      <!-- 跨国传播航线/海运/陆路弧线 -->
      <g v-if="!pickMode && recentArcs.length" class="pm-arcs" pointer-events="none">
        <path
          v-for="arc in renderedArcs"
          :key="arc.id"
          class="pm-arc"
          :class="`mode-${arc.mode}`"
          :d="arc.d"
          fill="none"
        />
        <circle
          v-for="arc in renderedArcs"
          :key="`dot-${arc.id}`"
          :cx="arc.toX"
          :cy="arc.toY"
          r="3.2"
          class="pm-arc-hit"
          :class="`mode-${arc.mode}`"
        />
      </g>

      <!-- 零号点 & 主要疫区脉冲标点 -->
      <g v-if="!pickMode" class="pm-markers" pointer-events="none">
        <g v-for="m in activeHotspots" :key="m.adminName" :transform="`translate(${m.cx.toFixed(1)}, ${m.cy.toFixed(1)})`">
          <circle
            v-if="m.isPatientZero"
            r="9"
            class="pm-pz-ring"
            fill="none"
          />
          <circle
            :r="m.radius"
            class="pm-hotspot"
            :class="{ collapsed: m.collapsed, cured: m.curedDominant }"
          />
          <circle
            v-if="!m.collapsed && !m.curedDominant && m.fresh"
            :r="m.radius + 5"
            class="pm-hotspot-wave"
            fill="none"
          />
        </g>
      </g>
    </svg>

    <!-- 悬停信息卡 -->
    <div v-if="hoverCountry && !pinnedCountry" class="pm-tip" :style="tipStyle">
      <b>{{ hoverCountry.adminName }}</b>
      <span class="sub">{{ hoverCountry.leader }} · {{ hoverCountry.ideology }}</span>
      <div class="tip-tags">
        <span>{{ climateLabel(hoverCountry.climate) }}</span>
        <span>{{ wealthLabel(hoverCountry.wealth) }}</span>
        <span v-if="!pickMode && hoverCountry.adminName === patientZeroAdmin" class="pz">零号爆发点</span>
        <span v-if="!pickMode && hoverCountry.collapsed" class="dead">秩序崩溃</span>
      </div>
      <table>
        <tbody>
          <template v-if="pickMode">
            <tr><td>预估人口</td><td>{{ formatPop(hoverCountry.population) }}</td></tr>
            <tr><td>国力 Pp / CAP</td><td>{{ hoverCountry.ppScore }} / {{ hoverCountry.capScore }}</td></tr>
            <tr><td>医疗 / 行政</td><td>{{ hoverCountry.cap.services }} / {{ hoverCountry.cap.administration }}</td></tr>
            <tr><td>制度 DRI</td><td>{{ hoverCountry.driScore }} / 10</td></tr>
          </template>
          <template v-else>
            <tr><td>总人口</td><td>{{ formatPop(hoverCountry.population) }}</td></tr>
            <tr><td>当前感染</td><td class="c-red">{{ formatPop(hoverCountry.infected) }} ({{ pct(hoverCountry.infected, hoverCountry.population) }})</td></tr>
            <tr><td>累计死亡</td><td class="c-ash">{{ formatPop(hoverCountry.dead) }} ({{ pct(hoverCountry.dead, hoverCountry.population) }})</td></tr>
            <tr v-if="hoverCountry.cured > 0"><td>已治愈</td><td class="c-teal">{{ formatPop(hoverCountry.cured) }}</td></tr>
            <tr><td>封控 / 稳定</td><td>{{ lockdownLabel(hoverCountry.lockdownLevel) }} · {{ Math.round(hoverCountry.stability) }}%</td></tr>
            <tr><td>口岸状态</td><td>航:{{ hoverCountry.airportsOpen ? '开' : '关' }} · 境:{{ hoverCountry.bordersOpen ? '开' : '关' }}</td></tr>
          </template>
        </tbody>
      </table>
    </div>

    <!-- 点击固定国家卡片（支持定点上帝干预） -->
    <div v-if="pinnedCountry && !pickMode" class="pm-pinned">
      <div class="pinned-head">
        <div>
          <b>{{ pinnedCountry.adminName }}</b>
          <small>{{ pinnedCountry.leader }} · {{ pinnedCountry.ideology }}</small>
        </div>
        <button type="button" aria-label="关闭国家情报卡" @click="pinnedAdmin = null">×</button>
      </div>
      <div class="pinned-grid">
        <div><span>感染率</span><b class="c-red">{{ pct(pinnedCountry.infected, pinnedCountry.population) }}</b></div>
        <div><span>死亡率</span><b class="c-ash">{{ pct(pinnedCountry.dead, pinnedCountry.population) }}</b></div>
        <div><span>CAP / DRI</span><b>{{ pinnedCountry.capScore }} / {{ pinnedCountry.driScore }}</b></div>
        <div><span>稳定度</span><b>{{ Math.round(pinnedCountry.stability) }}%</b></div>
      </div>
      <div class="pinned-flags">
        <span :class="{ off: !pinnedCountry.airportsOpen }">✈ 机场{{ pinnedCountry.airportsOpen ? '开放' : '停航' }}</span>
        <span :class="{ off: !pinnedCountry.bordersOpen }">🚧 边境{{ pinnedCountry.bordersOpen ? '开放' : '封锁' }}</span>
        <span>🛡 {{ lockdownLabel(pinnedCountry.lockdownLevel) }}</span>
        <span v-if="pinnedCountry.cureFundingLevel > 0" class="good">🧪 解药资助 Lv.{{ pinnedCountry.cureFundingLevel }}</span>
      </div>
      <p v-if="pinnedCountry.lastActionNote" class="pinned-note">最新动向：{{ pinnedCountry.lastActionNote }}</p>
      <div class="poke-row">
        <button
          v-if="pinnedCountry.infected === 0"
          type="button"
          class="virus"
          @click="emitPoke('seed')"
        >
          ☣ 空投零号病例
        </button>
        <button type="button" @click="emitPoke('lockdown')">🛡 强制全面封锁</button>
        <button type="button" class="warn" @click="emitPoke('open')">✈ 强制解除封锁</button>
      </div>
    </div>

    <!-- 图例 -->
    <div class="pm-legend">
      <template v-if="pickMode">
        <span><i style="background:#ff4d5a"></i>已选零号国家</span>
        <span>点击地图任意政权作为病原体首发地</span>
      </template>
      <template v-else-if="mapMode === 'infection'">
        <span><i style="background:#162230"></i>未感染</span>
        <span><i style="background:#b42336"></i>蔓延中</span>
        <span><i style="background:#ff3b4e"></i>重度爆发</span>
        <span><i style="background:#26080d"></i>高死/崩溃</span>
        <span><i style="background:#2ec4b6"></i>解药清零</span>
        <span class="arc-key"><i class="arc-air"></i>航空传播</span>
        <span class="arc-key"><i class="arc-sea"></i>海运传播</span>
      </template>
      <template v-else-if="mapMode === 'response'">
        <span><i style="background:#1c2a3a"></i>未管控</span>
        <span><i style="background:#eab308"></i>轻度/停航</span>
        <span><i style="background:#f97316"></i>严格封城</span>
        <span><i style="background:#9333ea"></i>戒严/全面封锁</span>
        <span><i style="background:#22c55e"></i>重点资助解药</span>
      </template>
      <template v-else>
        <span><i style="background:#2dd4bf"></i>顶尖医疗 (≥7.5)</span>
        <span><i style="background:#3ea6ff"></i>良好 (≥5.5)</span>
        <span><i style="background:#33506e"></i>中等 (≥4.0)</span>
        <span><i style="background:#1c2836"></i>薄弱 (&lt;4.0)</span>
      </template>
    </div>
  </div>
</template>

<script>
import { MAP_HEIGHT, MAP_WIDTH } from '../sandbox/scenarioLoader'

function hashPickColor(str) {
  let h = 0
  for (const ch of String(str || '')) h = (h * 31 + ch.charCodeAt(0)) >>> 0
  return `hsl(${h % 360} ${18 + ((h >> 9) % 12)}% ${21 + ((h >> 5) % 10)}%)`
}

export default {
  name: 'PlagueMap',
  props: {
    features: { type: Array, required: true },
    countries: { type: Object, required: true },
    recentArcs: { type: Array, default: () => [] },
    patientZeroAdmin: { type: String, default: '' },
    selectedAdmin: { type: String, default: '' },
    pickMode: { type: Boolean, default: false },
    currentDay: { type: Number, default: 0 },
  },
  emits: ['pick-country', 'god-poke'],
  data() {
    return {
      mapW: MAP_WIDTH,
      mapH: MAP_HEIGHT,
      mapMode: 'infection',
      isFull: false,
      view: { k: 1, x: 0, y: 0 },
      dragging: false,
      dragMoved: false,
      dragStart: null,
      hoverFeature: null,
      tipPos: { x: 0, y: 0 },
      pinnedAdmin: null,
    }
  },
  computed: {
    gridXs() {
      const arr = []
      for (let x = 0; x <= this.mapW; x += 100) arr.push(x)
      return arr
    },
    gridYs() {
      const arr = []
      for (let y = 0; y <= this.mapH; y += 100) arr.push(y)
      return arr
    },
    selectedHighlight() {
      return this.pickMode ? this.selectedAdmin : this.pinnedAdmin || this.patientZeroAdmin
    },
    collapsedFeatures() {
      return this.features.filter(f => Boolean(this.countries[f.owner]?.collapsed))
    },
    renderedArcs() {
      return (this.recentArcs || []).slice(-14).map(a => {
        const mx = (a.fromX + a.toX) / 2
        const my = (a.fromY + a.toY) / 2
        const dist = Math.hypot(a.toX - a.fromX, a.toY - a.fromY)
        const lift = Math.min(130, dist * 0.24 + 14)
        const cy = Math.max(12, my - lift)
        return {
          ...a,
          d: `M ${a.fromX.toFixed(1)} ${a.fromY.toFixed(1)} Q ${mx.toFixed(1)} ${cy.toFixed(1)} ${a.toX.toFixed(1)} ${a.toY.toFixed(1)}`,
        }
      })
    },
    activeHotspots() {
      return Object.values(this.countries)
        .filter(c => c.infected > 0 || c.collapsed || c.adminName === this.patientZeroAdmin)
        .sort((a, b) => (b.infected / b.population + b.dead / b.population) - (a.infected / a.population + a.dead / a.population))
        .slice(0, 32)
        .map(c => {
          const infRatio = c.infected / Math.max(1, c.population)
          const curedDominant = c.cured > c.infected && c.cured > c.population * 0.1
          const fresh = c.infectedOnDay !== null && this.currentDay - c.infectedOnDay <= 14
          return {
            adminName: c.adminName,
            cx: c.cx,
            cy: c.cy,
            collapsed: c.collapsed,
            curedDominant,
            isPatientZero: c.adminName === this.patientZeroAdmin,
            fresh,
            radius: Math.max(2.6, Math.min(8.5, 2.6 + Math.sqrt(infRatio) * 6.5)),
          }
        })
    },
    hoverCountry() {
      if (!this.hoverFeature) return null
      return this.countries[this.hoverFeature.owner] || null
    },
    pinnedCountry() {
      if (!this.pinnedAdmin) return null
      return this.countries[this.pinnedAdmin] || null
    },
    tipStyle() {
      return { left: `${this.tipPos.x}px`, top: `${this.tipPos.y}px` }
    },
  },
  mounted() {
    window.addEventListener('mousemove', this.onWindowMove)
    window.addEventListener('mouseup', this.onWindowUp)
  },
  beforeUnmount() {
    window.removeEventListener('mousemove', this.onWindowMove)
    window.removeEventListener('mouseup', this.onWindowUp)
  },
  methods: {
    isPulsing(owner) {
      const c = this.countries[owner]
      return Boolean(c && (c.changedThisTurn === 'infected' || c.changedThisTurn === 'collapsed'))
    },
    fillFor(f) {
      const owner = f.owner
      const c = this.countries[owner]
      if (this.pickMode) {
        return owner === this.selectedAdmin ? '#ff4d5a' : hashPickColor(owner)
      }
      if (!c) return '#15202e'

      if (this.mapMode === 'medical') {
        const s = c.cap?.services || 4
        if (s >= 7.5) return '#2dd4bf'
        if (s >= 5.5) return '#3ea6ff'
        if (s >= 4.0) return '#2e4e6e'
        return '#1b2735'
      }

      if (this.mapMode === 'response') {
        if (c.collapsed) return '#200c12'
        if (c.lockdownLevel >= 3 || (!c.airportsOpen && !c.bordersOpen)) return '#7e22ce'
        if (c.lockdownLevel === 2) return '#ea580c'
        if (c.cureFundingLevel >= 2) return '#16a34a'
        if (c.lockdownLevel === 1 || !c.airportsOpen || !c.bordersOpen) return '#ca8a04'
        if (c.cureFundingLevel === 1) return '#2563eb'
        return '#1a2736'
      }

      // infection heatmap mode
      if (c.collapsed) return '#2a080f'
      const pop = Math.max(1, c.population)
      const infFrac = c.infected / pop
      const deadFrac = c.dead / pop
      const curedFrac = c.cured / pop

      if (curedFrac > 0.08 && infFrac < 0.02 && deadFrac < 0.35) {
        return '#1f8a7c'
      }
      if (c.infected === 0 && c.dead === 0) {
        return '#162230'
      }
      const severityMix = Math.min(1, Math.pow(infFrac + deadFrac * 1.15, 0.42))
      const ashMix = Math.min(0.85, deadFrac * 1.45)
      const r = Math.round((78 + 177 * severityMix) * (1 - ashMix * 0.72))
      const g = Math.round((32 + 24 * (1 - severityMix)) * (1 - ashMix * 0.85))
      const b = Math.round((48 + 20 * (1 - severityMix)) * (1 - ashMix * 0.8))
      return `rgb(${r} ${g} ${b})`
    },
    formatPop(n) {
      if (!Number.isFinite(n) || n <= 0) return '0'
      if (n >= 1e8) return `${(n / 1e8).toFixed(2)} 亿`
      if (n >= 1e4) return `${(n / 1e4).toFixed(1)} 万`
      return n.toLocaleString()
    },
    pct(part, total) {
      const p = (part / Math.max(1, total)) * 100
      if (p > 0 && p < 0.01) return '<0.01%'
      return `${p.toFixed(p >= 10 ? 1 : 2)}%`
    },
    climateLabel(c) {
      return { cold: '寒冷气候', temperate: '温带气候', hot: '炎热气候' }[c] || c
    },
    wealthLabel(w) {
      return { rich: '发达医疗', developing: '中等医疗', poor: '医疗薄弱' }[w] || w
    },
    lockdownLabel(lvl) {
      return ['无封控', '轻度防疫', '严格封城', '全面戒严'][lvl] || '无封控'
    },
    clampView(v) {
      const w = this.mapW / v.k
      const h = this.mapH / v.k
      return {
        k: v.k,
        x: Math.max(0, Math.min(this.mapW - w, v.x)),
        y: Math.max(0, Math.min(this.mapH - h, v.y)),
      }
    },
    zoomBy(factor, cx, cy) {
      const svg = this.$refs.svgRef
      if (!svg) return
      const r = svg.getBoundingClientRect()
      const px = cx ?? r.left + r.width / 2
      const py = cy ?? r.top + r.height / 2
      const s = Math.min(r.width / this.mapW, r.height / this.mapH) || 1
      const left = r.left + (r.width - this.mapW * s) / 2
      const top = r.top + (r.height - this.mapH * s) / 2
      const newK = Math.max(1, Math.min(12, this.view.k * factor))
      if (Math.abs(newK - this.view.k) < 1e-4) return
      const sx = px - left
      const sy = py - top
      const mx = this.view.x + sx / (s * this.view.k)
      const my = this.view.y + sy / (s * this.view.k)
      this.view = this.clampView({ k: newK, x: mx - sx / (s * newK), y: my - sy / (s * newK) })
    },
    resetView() {
      this.view = { k: 1, x: 0, y: 0 }
    },
    onWheel(e) {
      if (!e.deltaY) return
      if (e.deltaY > 0 && this.view.k <= 1) return
      e.preventDefault()
      const factor = Math.exp(-Math.max(-240, Math.min(240, e.deltaY)) * 0.002)
      this.zoomBy(factor, e.clientX, e.clientY)
    },
    onMouseDown(e) {
      if (e.button !== 0 || this.view.k <= 1) return
      this.dragMoved = false
      this.dragStart = { x: e.clientX, y: e.clientY }
    },
    onWindowMove(e) {
      if (!this.dragStart) return
      const dx = e.clientX - this.dragStart.x
      const dy = e.clientY - this.dragStart.y
      if (Math.abs(dx) + Math.abs(dy) > 4) {
        this.dragMoved = true
        this.dragging = true
        const r = this.$refs.svgRef?.getBoundingClientRect()
        if (r) {
          const s = Math.min(r.width / this.mapW, r.height / this.mapH) || 1
          this.view = this.clampView({
            k: this.view.k,
            x: this.view.x - dx / (s * this.view.k),
            y: this.view.y - dy / (s * this.view.k),
          })
        }
        this.dragStart = { x: e.clientX, y: e.clientY }
      }
    },
    onWindowUp() {
      this.dragStart = null
      this.dragging = false
    },
    onPathMove(f, e) {
      if (this.dragging) return
      this.hoverFeature = f
      const box = this.$refs.boxRef?.getBoundingClientRect()
      if (!box) return
      let x = e.clientX - box.left + 14
      let y = e.clientY - box.top + 14
      if (x + 265 > box.width) x = e.clientX - box.left - 265
      if (y + 205 > box.height) y = e.clientY - box.top - 195
      this.tipPos = { x: Math.max(8, x), y: Math.max(8, y) }
    },
    onMouseLeave() {
      this.hoverFeature = null
    },
    onSvgClick(e) {
      if (this.dragMoved) {
        this.dragMoved = false
        return
      }
      const pathEl = e.target.closest('.pm-land')
      if (!pathEl) {
        this.pinnedAdmin = null
        return
      }
      const uid = pathEl.dataset.uid
      const feat = this.features.find(f => f.uid === uid)
      if (!feat) return
      if (this.pickMode) {
        this.$emit('pick-country', feat.owner)
      } else {
        this.pinnedAdmin = this.pinnedAdmin === feat.owner ? null : feat.owner
      }
    },
    emitPoke(action) {
      if (!this.pinnedAdmin) return
      this.$emit('god-poke', { adminName: this.pinnedAdmin, action })
    },
  },
}
</script>

<style scoped>
.pm-mapbox {
  position: relative;
  background: radial-gradient(circle at 50% 40%, #101826, #080d14 78%);
  border: 1px solid #2a2433;
  border-radius: 14px;
  overflow: hidden;
  user-select: none;
}
.pm-mapbox.full {
  position: fixed;
  inset: 12px;
  z-index: 80;
}
.pm-mapbox > svg {
  display: block;
  width: 100%;
  height: 43vh;
  min-height: 300px;
}
.pm-mapbox.full > svg {
  height: 100%;
}
.pm-mapbox.zoomed > svg {
  cursor: grab;
}
.pm-mapbox.drag > svg {
  cursor: grabbing;
}

.pm-land {
  stroke: #070b10;
  stroke-width: 0.65;
  vector-effect: non-scaling-stroke;
  transition: fill 0.45s ease;
  cursor: pointer;
}
.pm-land:hover {
  stroke: #ffffff;
  stroke-width: 1.3;
}
.pm-land.sel {
  stroke: #ffffff;
  stroke-width: 1.7;
}
.pm-land.pulse {
  @media (prefers-reduced-motion: no-preference) {
    animation: pmPulse 1.4s ease-in-out 2;
  }
}
@keyframes pmPulse {
  50% {
    filter: brightness(1.45);
    stroke: #ff7b72;
    stroke-width: 1.6;
  }
}

.pm-arc {
  stroke-width: 1.7;
  stroke-linecap: round;
  opacity: 0.88;
}
.pm-arc.mode-air {
  stroke: #ff5c6c;
  stroke-dasharray: 6 5;
  @media (prefers-reduced-motion: no-preference) {
    animation: pmArcFlow 1.6s linear infinite;
  }
}
.pm-arc.mode-sea {
  stroke: #38bdf8;
  stroke-dasharray: 3 4;
  @media (prefers-reduced-motion: no-preference) {
    animation: pmArcFlow 2.1s linear infinite;
  }
}
.pm-arc.mode-land {
  stroke: #f59e0b;
  stroke-width: 2;
}
@keyframes pmArcFlow {
  to {
    stroke-dashoffset: -22;
  }
}
.pm-arc-hit.mode-air { fill: #ff5c6c; }
.pm-arc-hit.mode-sea { fill: #38bdf8; }
.pm-arc-hit.mode-land { fill: #f59e0b; }

.pm-hotspot {
  fill: rgba(255, 68, 88, 0.78);
  stroke: rgba(255, 210, 214, 0.8);
  stroke-width: 0.8;
}
.pm-hotspot.collapsed {
  fill: #1f0a10;
  stroke: #ff5c6c;
}
.pm-hotspot.cured {
  fill: rgba(46, 196, 182, 0.82);
  stroke: #d5fff9;
}
.pm-pz-ring {
  stroke: #fbbf24;
  stroke-width: 1.4;
  stroke-dasharray: 3 2;
}
.pm-hotspot-wave {
  stroke: #ff5c6c;
  stroke-width: 1.2;
  opacity: 0.55;
  @media (prefers-reduced-motion: no-preference) {
    animation: pmWave 2.2s ease-out infinite;
    transform-box: fill-box;
    transform-origin: center;
  }
}
@keyframes pmWave {
  0% { opacity: 0.75; transform: scale(0.7); }
  100% { opacity: 0; transform: scale(1.65); }
}

.pm-map-modes {
  position: absolute;
  inset-inline-start: 10px;
  inset-block-start: 10px;
  z-index: 4;
  display: flex;
  gap: 4px;
  background: rgba(7, 11, 16, 0.86);
  padding: 4px;
  border-radius: 8px;
  border: 1px solid #2b3242;
}
.pm-map-modes button {
  background: transparent;
  border: none;
  color: #93a4b8;
  padding: 5px 10px;
  min-block-size: 26px;
  border-radius: 6px;
  font-size: 12px;
  cursor: pointer;
}
.pm-map-modes button.active {
  background: #ff4d5a;
  color: #160508;
  font-weight: 700;
}
.pm-map-modes button:focus-visible,
.pm-zoom button:focus-visible,
.pm-pinned button:focus-visible {
  outline: 2px solid #ff7b85;
  outline-offset: 2px;
}

.pm-zoom {
  position: absolute;
  inset-inline-end: 10px;
  inset-block-start: 10px;
  z-index: 4;
  display: flex;
  flex-direction: column;
  gap: 4px;
}
.pm-zoom button {
  min-inline-size: 30px;
  min-block-size: 30px;
  border-radius: 7px;
  border: 1px solid #293647;
  background: rgba(7, 11, 16, 0.88);
  color: #dbe4ee;
  font-size: 16px;
  cursor: pointer;
  display: flex;
  align-items: center;
  justify-content: center;
}
.pm-zoom button:disabled {
  opacity: 0.4;
  cursor: default;
}

.pm-tip {
  position: absolute;
  z-index: 6;
  pointer-events: none;
  background: rgba(7, 10, 16, 0.95);
  border: 1px solid #353f52;
  border-radius: 9px;
  padding: 9px 11px;
  font-size: 12px;
  min-width: 230px;
  box-shadow: 0 10px 26px rgba(0, 0, 0, 0.65);
}
.pm-tip b { display: block; font-size: 13.5px; color: #f1f6fb; }
.pm-tip .sub { display: block; color: #90a4ba; font-size: 11px; margin-top: 2px; }
.tip-tags { display: flex; flex-wrap: wrap; gap: 4px; margin-top: 5px; }
.tip-tags span { background: #192230; color: #b7c8da; font-size: 10.5px; padding: 1px 6px; border-radius: 999px; }
.tip-tags span.pz { background: rgba(251, 191, 36, 0.2); color: #fcd34d; }
.tip-tags span.dead { background: rgba(255, 77, 90, 0.25); color: #ff8c94; }
.pm-tip table { width: 100%; border-collapse: collapse; margin-top: 6px; }
.pm-tip td { padding: 2px 0; color: #9db0c4; }
.pm-tip td:last-child { text-align: right; color: #e8eff7; font-family: ui-monospace, monospace; }

.c-red { color: #ff6b78 !important; }
.c-ash { color: #a7b4c2 !important; }
.c-teal { color: #45e0cd !important; }

.pm-pinned {
  position: absolute;
  inset-inline-end: 50px;
  inset-block-start: 10px;
  z-index: 7;
  width: 300px;
  background: rgba(12, 16, 24, 0.96);
  border: 1px solid #39445a;
  border-radius: 10px;
  padding: 12px;
  box-shadow: 0 14px 34px rgba(0, 0, 0, 0.72);
}
.pinned-head { display: flex; justify-content: space-between; align-items: flex-start; gap: 8px; }
.pinned-head b { display: block; font-size: 14px; color: #f5f9ff; }
.pinned-head small { display: block; font-size: 11px; color: #8ea3b8; }
.pinned-head button { background: none; border: none; color: #98adc2; font-size: 18px; cursor: pointer; min-inline-size: 26px; min-block-size: 26px; }
.pinned-grid { display: grid; grid-template-columns: repeat(2, 1fr); gap: 6px; margin-top: 9px; background: #141c28; border-radius: 8px; padding: 8px; }
.pinned-grid span { display: block; font-size: 10.5px; color: #8b9eb2; }
.pinned-grid b { font-size: 13px; color: #eef4fa; font-family: ui-monospace, monospace; }
.pinned-flags { display: flex; flex-wrap: wrap; gap: 5px; margin-top: 8px; font-size: 11px; }
.pinned-flags span { background: #1a2433; border: 1px solid #2b394d; color: #c9d6e4; padding: 2px 7px; border-radius: 6px; }
.pinned-flags span.off { border-color: rgba(255, 93, 93, 0.45); color: #ff9494; }
.pinned-flags span.good { border-color: rgba(45, 212, 191, 0.45); color: #5eead4; }
.pinned-note { margin: 8px 0 0; font-size: 11.5px; color: #fbbf24; line-height: 1.45; }
.poke-row { display: flex; flex-wrap: wrap; gap: 6px; margin-top: 10px; }
.poke-row button {
  background: #1b2533;
  border: 1px solid #2e3f54;
  color: #dce7f3;
  border-radius: 6px;
  padding: 5px 8px;
  min-block-size: 28px;
  font-size: 11.5px;
  cursor: pointer;
}
.poke-row button:hover:not(:disabled) { border-color: #3ea6ff; color: #fff; }
.poke-row button.virus { border-color: rgba(255, 77, 90, 0.5); color: #ff8c94; }
.poke-row button.warn { border-color: rgba(242, 184, 75, 0.45); color: #fcd34d; }

.pm-legend {
  position: absolute;
  inset-inline-start: 10px;
  inset-block-end: 8px;
  z-index: 4;
  display: flex;
  gap: 11px;
  flex-wrap: wrap;
  align-items: center;
  background: rgba(7, 11, 16, 0.84);
  padding: 4px 10px;
  border-radius: 6px;
  font-size: 11px;
  color: #9cb0c5;
}
.pm-legend i {
  display: inline-block;
  width: 10px;
  height: 10px;
  border-radius: 2px;
  margin-inline-end: 4px;
  vertical-align: -1px;
}
.arc-key i { width: 14px; height: 2px; border-radius: 0; vertical-align: 3px; }
.arc-air { background: repeating-linear-gradient(90deg, #ff5c6c, #ff5c6c 4px, transparent 4px, transparent 7px); }
.arc-sea { background: repeating-linear-gradient(90deg, #38bdf8, #38bdf8 3px, transparent 3px, transparent 6px); }
</style>
