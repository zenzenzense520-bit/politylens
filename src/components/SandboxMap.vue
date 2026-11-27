<template>
  <div
    ref="boxRef"
    class="wl-mapbox"
    :class="{ pick: pickMode, zoomed: view.k > 1, drag: dragging, full: isFull }"
    @mouseleave="onMouseLeave"
    @wheel="onWheel"
  >
    <div class="wl-map-modes" v-if="!pickMode">
      <button type="button" :class="{ active: mapMode === 'political' }" @click="mapMode = 'political'">势力版图</button>
      <button type="button" :class="{ active: mapMode === 'diplomatic' }" @click="mapMode = 'diplomatic'">外交关系</button>
      <button type="button" :class="{ active: mapMode === 'power' }" @click="mapMode = 'power'">综合国力 Pp</button>
    </div>

    <div class="wl-zoom">
      <button type="button" title="放大" @click="zoomBy(1.6)">+</button>
      <button type="button" title="缩小" :disabled="view.k <= 1" @click="zoomBy(0.625)">−</button>
      <button type="button" title="重置视野" :disabled="view.k <= 1" @click="resetView">⌖</button>
      <button v-if="!pickMode" type="button" :title="isFull ? '退出全屏' : '全屏地图'" @click="isFull = !isFull">
        {{ isFull ? '✕' : '⛶' }}
      </button>
    </div>

    <svg
      ref="svgRef"
      :viewBox="`${view.x.toFixed(1)} ${view.y.toFixed(1)} ${(mapW / view.k).toFixed(1)} ${(mapH / view.k).toFixed(1)}`"
      role="img"
      aria-label="世界战略沙盘地图"
      @mousedown="onMouseDown"
      @click="onSvgClick"
    >
      <defs>
        <pattern id="sb-hatch" width="6" height="6" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
          <rect width="2.5" height="6" fill="#070b10" opacity="0.72" />
        </pattern>
      </defs>
      <g class="wl-grid" stroke="#152232" stroke-width="0.8">
        <line v-for="x in gridXs" :key="`gx-${x}`" :x1="x" y1="0" :x2="x" :y2="mapH" />
        <line v-for="y in gridYs" :key="`gy-${y}`" x1="0" :y1="y" :x2="mapW" :y2="y" />
      </g>
      <g class="wl-lands">
        <path
          v-for="f in features"
          :key="f.uid"
          class="wl-land"
          :class="{
            sel: effectiveOwner(f) === selectedHighlight,
            hit: isHit(f),
          }"
          :data-uid="f.uid"
          :d="f.d"
          :style="{ fill: fillFor(f) }"
          @mousemove="onPathMove(f, $event)"
        />
      </g>
      <g class="wl-hatches" pointer-events="none">
        <path
          v-for="f in unintegratedFeatures"
          :key="`h-${f.uid}`"
          :d="f.d"
          fill="url(#sb-hatch)"
        />
      </g>
    </svg>

    <!-- 悬停气泡 -->
    <div v-if="hoverInfo && !pinnedAdmin" class="wl-tip" :style="tipStyle">
      <b>{{ hoverInfo.displayName }}</b>
      <span v-if="hoverInfo.owner !== hoverInfo.displayName" class="sub">归属：{{ hoverInfo.owner }}（{{ integrationLabel(hoverInfo.integration) }}）</span>
      <span v-if="hoverInfo.owner === playerAdmin" class="mine-tag">我方控制政权</span>
      <table v-if="hoverPolity">
        <tr><td>领导人</td><td>{{ hoverPolity.leader }}</td></tr>
        <tr><td>综合国力 Pp</td><td>{{ hoverPolity.ppScore }}</td></tr>
        <tr><td>CAP / DRI</td><td>{{ hoverPolity.capScore }} / {{ hoverPolity.driScore }}</td></tr>
        <tr><td>稳定度</td><td>{{ hoverPolity.stability }}%</td></tr>
        <tr v-if="!pickMode && hoverInfo.owner !== playerAdmin">
          <td>外交关系</td><td>{{ hoverPolity.relation }}/100 · {{ diploLabel(hoverPolity.diploStatus) }}</td>
        </tr>
      </table>
    </div>

    <!-- 点击固定后的战略简报卡（支持直接下达外交指令） -->
    <div v-if="pinnedPolity && !pickMode" class="wl-pinned-card">
      <div class="pinned-head">
        <div>
          <b>{{ pinnedPolity.adminName }}</b>
          <small>{{ pinnedPolity.leader }} · {{ pinnedPolity.ideology }}</small>
        </div>
        <button type="button" @click="pinnedAdmin = null">×</button>
      </div>
      <div class="pinned-stats">
        <div><span>国力 Pp</span><b>{{ pinnedPolity.ppScore }}</b></div>
        <div><span>经济 E</span><b>{{ pinnedPolity.cem.e }}</b></div>
        <div><span>军事 M</span><b>{{ pinnedPolity.cem.m }}</b></div>
        <div><span>稳定度</span><b>{{ pinnedPolity.stability }}%</b></div>
      </div>
      <div v-if="pinnedPolity.adminName !== playerAdmin" class="pinned-rel">
        <div class="rel-top">
          <span>关系：{{ pinnedPolity.relation }}/100</span>
          <span class="badge" :class="pinnedPolity.diploStatus">{{ diploLabel(pinnedPolity.diploStatus) }}</span>
        </div>
        <div class="rel-bar"><i :style="{ width: `${pinnedPolity.relation}%`, background: relBarColor(pinnedPolity.relation) }"></i></div>
        <p v-if="pinnedPolity.lastWhy" class="why-note">{{ pinnedPolity.lastWhy }}</p>
        <div class="diplo-btns">
          <button type="button" @click="emitQuickAction(`向 ${pinnedPolity.adminName} 派遣特使改善外交关系并推进经贸互利合作`)">改善关系</button>
          <button type="button" @click="emitQuickAction(`提议与 ${pinnedPolity.adminName} 缔结军事防御同盟`)">缔结同盟</button>
          <button type="button" @click="emitQuickAction(`对 ${pinnedPolity.adminName} 实施全面经济制裁与外交孤立`)">经济制裁</button>
          <button type="button" @click="emitQuickAction(`向 ${pinnedPolity.adminName} 发出最后通牒，要求其让渡边境主权或成为附庸`)">施压附庸</button>
          <button type="button" class="danger" @click="emitQuickAction(`正式向 ${pinnedPolity.adminName} 宣战，调动主力兵力发起全面进攻`)">宣战</button>
        </div>
      </div>
      <div v-else class="pinned-self">当前由你直接执政（可用下方指令台下达任意政令）。</div>
    </div>

    <div class="wl-legend">
      <template v-if="mapMode === 'political'">
        <span><i style="background:#3ea6ff"></i>我方领土</span>
        <span><i style="background:#37c978"></i>盟友</span>
        <span><i style="background:#ff5d5d"></i>交战敌国</span>
        <span><i class="hatch-dot"></i>殖民/傀儡/未整合</span>
      </template>
      <template v-else-if="mapMode === 'diplomatic'">
        <span><i style="background:#3ea6ff"></i>本国</span>
        <span><i style="background:#37c978"></i>同盟/友好</span>
        <span><i style="background:#f2b84b"></i>紧张警戒</span>
        <span><i style="background:#ff5d5d"></i>交战</span>
      </template>
      <template v-else>
        <span><i style="background:#f59e0b"></i>超强 (Pp≥200)</span>
        <span><i style="background:#3ea6ff"></i>强国 (Pp≥100)</span>
        <span><i style="background:#34699a"></i>中等</span>
        <span><i style="background:#1c2a3a"></i>较弱</span>
      </template>
    </div>
  </div>
</template>

<script>
import { MAP_HEIGHT, MAP_WIDTH } from '../sandbox/scenarioLoader'

function hashColour(str) {
  let h = 0
  for (const ch of String(str || '')) h = (h * 31 + ch.charCodeAt(0)) >>> 0
  return `hsl(${h % 360} ${18 + ((h >> 9) % 14)}% ${24 + ((h >> 5) % 12)}%)`
}

export default {
  name: 'SandboxMap',
  props: {
    features: { type: Array, required: true },
    polities: { type: Object, required: true },
    territoryOwners: { type: Object, default: () => ({}) },
    playerAdmin: { type: String, default: '' },
    selectedAdmin: { type: String, default: '' },
    pickMode: { type: Boolean, default: false },
  },
  emits: ['pick-country', 'quick-action'],
  data() {
    return {
      mapW: MAP_WIDTH,
      mapH: MAP_HEIGHT,
      mapMode: 'political',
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
      return this.pickMode ? this.selectedAdmin : this.pinnedAdmin || this.playerAdmin
    },
    unintegratedFeatures() {
      return this.features.filter(f => this.effectiveIntegration(f) !== 'integrated')
    },
    hoverInfo() {
      if (!this.hoverFeature) return null
      return {
        displayName: this.hoverFeature.displayName,
        owner: this.effectiveOwner(this.hoverFeature),
        integration: this.effectiveIntegration(this.hoverFeature),
      }
    },
    hoverPolity() {
      if (!this.hoverInfo) return null
      return this.polities[this.hoverInfo.owner] || null
    },
    pinnedPolity() {
      if (!this.pinnedAdmin) return null
      return this.polities[this.pinnedAdmin] || null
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
    effectiveOwner(f) {
      return this.territoryOwners?.[f.uid]?.owner || f.owner
    },
    effectiveIntegration(f) {
      return this.territoryOwners?.[f.uid]?.integration || f.integration
    },
    isHit(f) {
      const p = this.polities[this.effectiveOwner(f)]
      return Boolean(p?.changedThisTurn)
    },
    fillFor(f) {
      const owner = this.effectiveOwner(f)
      const p = this.polities[owner]
      if (this.pickMode) {
        return owner === this.selectedAdmin ? '#3ea6ff' : hashColour(owner)
      }
      if (this.mapMode === 'power') {
        const pp = p?.ppScore || 0
        if (pp >= 200) return '#f59e0b'
        if (pp >= 120) return '#3ea6ff'
        if (pp >= 65) return '#34699a'
        if (pp >= 30) return '#24405c'
        return '#192533'
      }
      if (this.mapMode === 'diplomatic') {
        if (owner === this.playerAdmin) return '#3ea6ff'
        const st = p?.diploStatus
        if (st === 'ally') return '#37c978'
        if (st === 'friendly') return '#2b8a6b'
        if (st === 'war') return '#e5484d'
        if (st === 'tense') return '#d99326'
        return '#263445'
      }
      // political mode
      if (owner === this.playerAdmin) return '#3ea6ff'
      if (p?.diploStatus === 'war') return '#d94c53'
      if (p?.diploStatus === 'ally') return '#34a86e'
      return hashColour(owner)
    },
    integrationLabel(st) {
      return { integrated: '核心领土', unintegrated: '未整合控制区', puppet: '傀儡政权', colony: '殖民地/属地' }[st] || st
    },
    diploLabel(st) {
      return { self: '本国', ally: '同盟', friendly: '友好', neutral: '中立', tense: '紧张', war: '交战中', puppet: '附庸', overlord: '宗主国' }[st] || '中立'
    },
    relBarColor(val) {
      if (val >= 65) return '#37c978'
      if (val >= 35) return '#f2b84b'
      return '#ff5d5d'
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
      if (x + 250 > box.width) x = e.clientX - box.left - 250
      if (y + 180 > box.height) y = e.clientY - box.top - 170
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
      const pathEl = e.target.closest('.wl-land')
      if (!pathEl) {
        this.pinnedAdmin = null
        return
      }
      const uid = pathEl.dataset.uid
      const feat = this.features.find(f => f.uid === uid)
      if (!feat) return
      const owner = this.effectiveOwner(feat)
      if (this.pickMode) {
        this.$emit('pick-country', owner)
      } else {
        this.pinnedAdmin = this.pinnedAdmin === owner ? null : owner
      }
    },
    emitQuickAction(text) {
      this.$emit('quick-action', text)
      this.pinnedAdmin = null
    },
  },
}
</script>

<style scoped>
.wl-mapbox { position: relative; background: #0c141d; border: 1px solid #233040; border-radius: 14px; overflow: hidden; user-select: none; }
.wl-mapbox.full { position: fixed; inset: 12px; z-index: 80; }
.wl-mapbox > svg { display: block; width: 100%; height: 42vh; min-height: 290px; }
.wl-mapbox.full > svg { height: 100%; }
.wl-mapbox.zoomed > svg { cursor: grab; }
.wl-mapbox.drag > svg { cursor: grabbing; }
.wl-land { stroke: #080c12; stroke-width: 0.65; vector-effect: non-scaling-stroke; transition: fill 0.35s ease; cursor: pointer; }
.wl-land:hover { stroke: #ffffff; stroke-width: 1.3; }
.wl-land.sel { stroke: #ffffff; stroke-width: 1.7; }
.wl-land.hit { animation: wlHit 1.1s ease-in-out 3; }
@keyframes wlHit { 50% { filter: brightness(1.75) saturate(1.4); stroke: #f2b84b; stroke-width: 1.8; } }

.wl-map-modes { position: absolute; left: 10px; top: 10px; z-index: 4; display: flex; gap: 4px; background: rgba(7, 11, 16, 0.84); padding: 4px; border-radius: 8px; border: 1px solid #233040; }
.wl-map-modes button { background: transparent; border: none; color: #8b9bb0; padding: 4px 10px; border-radius: 6px; font-size: 12px; cursor: pointer; }
.wl-map-modes button.active { background: #3ea6ff; color: #04121f; font-weight: 600; }

.wl-zoom { position: absolute; right: 10px; top: 10px; z-index: 4; display: flex; flex-direction: column; gap: 4px; }
.wl-zoom button { width: 30px; height: 30px; border-radius: 7px; border: 1px solid #263445; background: rgba(7, 11, 16, 0.86); color: #dbe4ee; font-size: 16px; cursor: pointer; display: flex; align-items: center; justify-content: center; }
.wl-zoom button:disabled { opacity: 0.4; cursor: default; }

.wl-tip { position: absolute; z-index: 6; pointer-events: none; background: rgba(5, 9, 14, 0.94); border: 1px solid #2b3b4e; border-radius: 8px; padding: 8px 11px; font-size: 12px; min-width: 210px; box-shadow: 0 8px 24px rgba(0, 0, 0, 0.6); }
.wl-tip b { display: block; font-size: 13px; color: #f1f6fb; }
.wl-tip .sub { display: block; color: #9ab0c7; font-size: 11.5px; margin-top: 2px; }
.wl-tip .mine-tag { display: inline-block; margin-top: 3px; font-size: 11px; color: #3ea6ff; font-weight: 600; }
.wl-tip table { width: 100%; border-collapse: collapse; margin-top: 6px; }
.wl-tip td { padding: 2px 0; color: #9db0c4; }
.wl-tip td:last-child { text-align: right; color: #e8eff7; font-family: ui-monospace, monospace; }

.wl-pinned-card { position: absolute; right: 50px; top: 10px; z-index: 7; width: 290px; background: rgba(12, 18, 26, 0.96); border: 1px solid #2d3e53; border-radius: 10px; padding: 12px; box-shadow: 0 12px 32px rgba(0, 0, 0, 0.65); }
.pinned-head { display: flex; justify-content: space-between; align-items: flex-start; gap: 8px; }
.pinned-head b { display: block; font-size: 14px; color: #f1f6fb; }
.pinned-head small { display: block; font-size: 11.5px; color: #8ea3b8; }
.pinned-head button { background: none; border: none; color: #8ea3b8; font-size: 18px; cursor: pointer; line-height: 1; }
.pinned-stats { display: grid; grid-template-columns: repeat(4, 1fr); gap: 6px; margin-top: 10px; background: #131c27; border-radius: 8px; padding: 7px; text-align: center; }
.pinned-stats span { display: block; font-size: 10.5px; color: #8ea3b8; }
.pinned-stats b { font-size: 13px; color: #e8eff7; font-family: ui-monospace, monospace; }
.pinned-rel { margin-top: 10px; }
.rel-top { display: flex; justify-content: space-between; font-size: 12px; margin-bottom: 4px; }
.badge { padding: 1px 7px; border-radius: 999px; font-size: 11px; background: #1e2a38; color: #c4d2e0; }
.badge.ally { background: rgba(55, 201, 120, 0.2); color: #5ce096; }
.badge.war { background: rgba(255, 93, 93, 0.22); color: #ff8585; }
.badge.tense { background: rgba(242, 184, 75, 0.2); color: #f2b84b; }
.rel-bar { height: 5px; background: #1d2836; border-radius: 3px; overflow: hidden; }
.rel-bar i { display: block; height: 100%; }
.why-note { margin: 6px 0 0; font-size: 11.5px; color: #f2b84b; }
.diplo-btns { display: flex; flex-wrap: wrap; gap: 6px; margin-top: 10px; }
.diplo-btns button { background: #1a2533; border: 1px solid #2d3e53; color: #d5e1ed; border-radius: 6px; padding: 4px 8px; font-size: 11.5px; cursor: pointer; }
.diplo-btns button:hover { border-color: #3ea6ff; color: #fff; }
.diplo-btns button.danger { border-color: rgba(255, 93, 93, 0.45); color: #ff8f8f; }
.diplo-btns button.danger:hover { background: rgba(255, 93, 93, 0.2); }
.pinned-self { margin-top: 10px; font-size: 12px; color: #64a8ff; }

.wl-legend { position: absolute; left: 10px; bottom: 8px; z-index: 4; display: flex; gap: 12px; flex-wrap: wrap; background: rgba(7, 11, 16, 0.8); padding: 4px 9px; border-radius: 6px; font-size: 11px; color: #9cb0c5; }
.wl-legend i { display: inline-block; width: 10px; height: 10px; border-radius: 2px; margin-right: 4px; vertical-align: -1px; }
.hatch-dot { background: repeating-linear-gradient(45deg, #3ea6ff, #3ea6ff 2px, #0a0e13 2px, #0a0e13 4px); }
</style>
