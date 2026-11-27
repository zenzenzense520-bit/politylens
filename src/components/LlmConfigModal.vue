<template>
  <div class="sb-modal-backdrop" @click.self="$emit('close')">
    <div class="sb-modal">
      <div class="sb-modal-head">
        <div>
          <span class="sb-eyebrow">DEEPSEEK / LLM ENGINE</span>
          <h3>接入推演大模型</h3>
        </div>
        <button class="sb-close" @click="$emit('close')">×</button>
      </div>

      <div class="sb-presets">
        <button
          v-for="p in presetList"
          :key="p.id"
          type="button"
          :class="{ active: draft.preset === p.id }"
          @click="applyPreset(p)"
        >
          {{ p.label }}
        </button>
      </div>

      <div class="sb-form-grid">
        <label>
          <span>API Base URL</span>
          <input v-model="draft.baseUrl" type="text" placeholder="https://api.deepseek.com" />
        </label>
        <label>
          <span>模型名称 (Model)</span>
          <input v-model="draft.model" type="text" placeholder="deepseek-chat" />
        </label>
        <label class="full">
          <span>API Key（仅保存在本地浏览器 localStorage，不上传任何第三方）</span>
          <div class="key-row">
            <input
              v-model="draft.apiKey"
              :type="showKey ? 'text' : 'password'"
              placeholder="sk-..."
              autocomplete="off"
            />
            <button type="button" class="mini-btn" @click="showKey = !showKey">{{ showKey ? '隐藏' : '显示' }}</button>
          </div>
        </label>
        <label>
          <span>创意自由度 Temperature ({{ draft.temperature.toFixed(2) }})</span>
          <input v-model.number="draft.temperature" type="range" min="0" max="1.3" step="0.05" />
        </label>
        <label class="toggle-cell">
          <input v-model="draft.offlineDemo" type="checkbox" />
          <span>启用本地演示引擎（无 Key 时亦可体验界面与基础推演）</span>
        </label>
      </div>

      <div v-if="testStatus" class="test-status" :class="{ ok: testOk, err: !testOk }">
        {{ testStatus }}
      </div>

      <div class="sb-modal-actions">
        <button type="button" class="sec-btn" :disabled="testing" @click="runTest">
          {{ testing ? '测试连接中…' : '测试连通性' }}
        </button>
        <button type="button" class="pri-btn" @click="saveAndClose">保存配置</button>
      </div>
    </div>
  </div>
</template>

<script>
import { testLlmConnection } from '../sandbox/llmClient'

const PRESETS = [
  { id: 'deepseek-chat', label: 'DeepSeek V3 (推荐)', baseUrl: 'https://api.deepseek.com', model: 'deepseek-chat' },
  { id: 'deepseek-reasoner', label: 'DeepSeek R1 深度推理', baseUrl: 'https://api.deepseek.com', model: 'deepseek-reasoner' },
  { id: 'siliconflow', label: '硅基流动 DeepSeek', baseUrl: 'https://api.siliconflow.cn/v1', model: 'deepseek-ai/DeepSeek-V3' },
  { id: 'openai', label: 'OpenAI 兼容', baseUrl: 'https://api.openai.com/v1', model: 'gpt-4o-mini' },
  { id: 'custom', label: '自定义 / Ollama', baseUrl: 'http://localhost:11434/v1', model: 'qwen2.5:14b' },
]

export default {
  name: 'LlmConfigModal',
  props: {
    modelValue: { type: Object, required: true },
  },
  emits: ['close', 'save'],
  data() {
    return {
      presetList: PRESETS,
      draft: { ...this.modelValue },
      showKey: false,
      testing: false,
      testStatus: '',
      testOk: false,
    }
  },
  methods: {
    applyPreset(p) {
      this.draft.preset = p.id
      this.draft.baseUrl = p.baseUrl
      this.draft.model = p.model
    },
    async runTest() {
      this.testing = true
      this.testStatus = ''
      try {
        const res = await testLlmConnection(this.draft)
        this.testOk = res.ok
        this.testStatus = res.message
      } catch (e) {
        this.testOk = false
        this.testStatus = `请求异常（注意部分本地服务需支持浏览器 CORS）：${e.message}`
      } finally {
        this.testing = false
      }
    },
    saveAndClose() {
      this.$emit('save', { ...this.draft })
      this.$emit('close')
    },
  },
}
</script>

<style scoped>
.sb-modal-backdrop { position: fixed; inset: 0; z-index: 90; background: rgba(4, 7, 11, 0.78); backdrop-filter: blur(8px); display: flex; align-items: center; justify-content: center; padding: 16px; }
.sb-modal { width: 100%; max-width: 560px; background: #141b24; border: 1px solid #263445; border-radius: 16px; padding: 22px 24px; color: #e2eaf3; box-shadow: 0 24px 64px rgba(0, 0, 0, 0.65); }
.sb-modal-head { display: flex; justify-content: space-between; align-items: flex-start; margin-bottom: 14px; }
.sb-eyebrow { font-size: 11px; letter-spacing: 0.1em; color: #64a8ff; font-weight: 600; display: block; }
.sb-modal-head h3 { margin: 2px 0 0; font-size: 20px; }
.sb-close { background: #1f2a38; border: 1px solid #2e3e52; color: #b9c7d6; width: 30px; height: 30px; border-radius: 50%; font-size: 18px; line-height: 1; cursor: pointer; }
.sb-presets { display: flex; flex-wrap: wrap; gap: 8px; margin-bottom: 16px; }
.sb-presets button { background: #1b2430; border: 1px solid #2b3a4d; color: #9fb1c4; padding: 6px 12px; border-radius: 999px; font-size: 12px; cursor: pointer; }
.sb-presets button.active { background: #3ea6ff; color: #041320; border-color: #3ea6ff; font-weight: 600; }
.sb-form-grid { display: grid; grid-template-columns: 1fr 1fr; gap: 12px; }
.sb-form-grid label { display: flex; flex-direction: column; gap: 6px; font-size: 12px; color: #9fb1c4; }
.sb-form-grid label.full { grid-column: 1 / -1; }
.sb-form-grid input[type="text"], .sb-form-grid input[type="password"] { background: #0c1117; border: 1px solid #283648; border-radius: 8px; padding: 9px 11px; color: #e8eff7; font-size: 13px; }
.sb-form-grid input:focus { outline: none; border-color: #64a8ff; }
.key-row { display: flex; gap: 8px; }
.key-row input { flex: 1; }
.mini-btn { background: #1f2a38; border: 1px solid #2e3e52; border-radius: 8px; padding: 0 12px; color: #d5e0ec; font-size: 12px; cursor: pointer; }
.toggle-cell { flex-direction: row !important; align-items: center; gap: 8px !important; cursor: pointer; padding-top: 14px; color: #d5e0ec !important; }
.test-status { margin-top: 12px; padding: 10px 12px; border-radius: 8px; font-size: 12.5px; word-break: break-all; }
.test-status.ok { background: rgba(55, 201, 120, 0.14); border: 1px solid rgba(55, 201, 120, 0.4); color: #5ce096; }
.test-status.err { background: rgba(255, 93, 93, 0.14); border: 1px solid rgba(255, 93, 93, 0.4); color: #ff8c8c; }
.sb-modal-actions { display: flex; justify-content: flex-end; gap: 10px; margin-top: 18px; }
.sec-btn { background: #1c2633; border: 1px solid #2e3d52; color: #dbe4ee; border-radius: 8px; padding: 9px 16px; font-size: 13px; cursor: pointer; }
.pri-btn { background: #3ea6ff; border: none; color: #041320; border-radius: 8px; padding: 9px 18px; font-size: 13px; font-weight: 600; cursor: pointer; }
@media (max-width: 600px) { .sb-form-grid { grid-template-columns: 1fr; } }
</style>
