<script setup lang="ts">
import { nextTick, ref } from 'vue';
import { MessageCircle, X, Trash2, Copy, Send, Square, Settings } from '@lucide/vue';

import { chat, providers, type Provider, type Message } from '../chat';
const provider = ref<Provider>('DeepSeek');
const model = ref(providers.DeepSeek.model);
const ready = ref(false);
const layout = ref(true);
const password = ref<HTMLInputElement>();
let key = '';
function resetConnection() {
  if (busy.value) return;
  key = '';
  if (password.value) password.value.value = '';
  ready.value = false;
  clear();
}
function changeProvider() {
  resetConnection();
  model.value = providers[provider.value].model;
}
function start() {
  const value = password.value?.value.trim();
  if (
    !value ||
    !/^[!-~]+$/.test(value) ||
    !model.value.trim() ||
    model.value.includes(value) ||
    /sk-/.test(model.value)
  ) {
    error.value = '请检查模型名称和 API Key，密钥只能填在密码框。';
    return;
  }
  key = value;
  password.value!.value = '';
  ready.value = true;
  error.value = '';
  nextTick(() => field.value?.focus());
}
const open = ref(false);
const messages = ref<Message[]>([]);
const draft = ref('');
const error = ref('');
const busy = ref(false);
const log = ref<HTMLElement>();
const field = ref<HTMLTextAreaElement>();
const trigger = ref<HTMLButtonElement>();
const copied = ref(-1);
let controller: AbortController | undefined;

function scroll() {
  nextTick(() => {
    if (log.value) log.value.scrollTop = log.value.scrollHeight;
  });
}
function toggle() {
  if (!ready.value && password.value) password.value.value = '';
  open.value = !open.value;
  nextTick(() => (open.value ? field.value : trigger.value)?.focus());
  if (open.value) scroll();
}
function clear() {
  messages.value = [];
  copied.value = -1;
  error.value = draft.value = '';
  field.value?.focus();
}
async function copy(message: Message, i: number) {
  try {
    await navigator.clipboard.writeText(message.content);
    copied.value = i;
    setTimeout(() => {
      if (copied.value === i) copied.value = -1;
    }, 1800);
  } catch {
    error.value = '无法访问剪贴板，请手动选择文字复制。';
  }
}
function keydown(e: KeyboardEvent) {
  if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) {
    e.preventDefault();
    void send();
  }
}
async function send() {
  const content = draft.value.trim();
  if (!ready.value || !content || busy.value) return;
  if (content.includes(key) || /sk-(?:proj-)?[\w-]{20,}/.test(content)) {
    error.value = '请移除消息中的密钥，密钥只应填写在 设置的 API Key 输入框 中。';
    return;
  }
  controller = new AbortController();
  const timer = setTimeout(() => controller?.abort('timeout'), 120000);
  let received = false;
  busy.value = true;
  error.value = draft.value = '';
  messages.value.push({ role: 'user', content });
  scroll();
  try {
    const data = await chat(
      provider.value,
      key,
      model.value.trim(),
      messages.value,
      layout.value,
      controller.signal,
    );
    if (!data.message) {
      error.value = data.error || '回复为空。';
      return;
    }
    received = true;
    messages.value.push({ role: 'assistant', content: data.message });
  } catch {
    error.value =
      controller.signal.reason === 'timeout'
        ? '请求超时，请重试。'
        : controller.signal.aborted
          ? '已停止生成。'
          : '连接失败，请检查网络或服务商是否允许浏览器访问。';
  } finally {
    clearTimeout(timer);
    if (!received) {
      messages.value.pop();
      draft.value = content;
    }
    busy.value = false;
    if (open.value) nextTick(() => field.value?.focus());
    scroll();
  }
}
</script>

<template>
  <div class="chat" @keydown.esc="open && toggle()">
    <button v-if="!open" ref="trigger" class="launch" @click="toggle">
      <MessageCircle :size="20" /> AI 助手
    </button>
    <section v-else aria-label="AI 文案助手">
      <header>
        <MessageCircle :size="21" /><strong>AI 文案助手</strong>
        <button
          v-if="ready"
          :disabled="busy"
          title="清除密钥和对话，重新设置"
          aria-label="重新设置"
          @click="resetConnection"
        >
          <Settings :size="17" />
        </button>
        <button
          v-if="ready"
          title="清空对话"
          aria-label="清空对话"
          :disabled="busy || !messages.length"
          @click="clear"
        >
          <Trash2 :size="17" />
        </button>
        <button aria-label="收起聊天" title="收起聊天" @click="toggle"><X :size="20" /></button>
      </header>
      <div class="settings" v-if="!ready">
        <strong>连接你的 AI 账户</strong>
        <label
          >服务商<select v-model="provider" @change="changeProvider">
            <option v-for="(_, name) in providers" :key="name">{{ name }}</option>
          </select></label
        >
        <label>模型名称<input v-model.trim="model" maxlength="100" autocomplete="off" /></label>
        <label
          >API Key<input
            ref="password"
            type="password"
            placeholder="输入所选服务商的密钥"
            autocomplete="off"
            spellcheck="false"
            @keydown.enter.prevent="start"
        /></label>
        <small
          >发送时，浏览器将密钥和最近的对话直接发往
          {{
            providers[provider].url.split('/')[2]
          }}，费用由你的账户承担。请使用受限密钥，仅在可信设备上操作。</small
        >
        <small>密钥只保存在当前页面内存中。收起窗口会保留密钥，刷新页面或重新设置可清除。</small>
        <p v-if="error" role="alert">{{ error }}</p>
        <button class="start" @click="start">开始对话</button>
      </div>
      <template v-else>
        <div class="modes">
          <button
            v-for="mode in [true, false]"
            :key="String(mode)"
            :disabled="busy"
            :aria-pressed="layout === mode"
            @click="
              layout = mode;
              error = '';
            "
          >
            {{ mode ? '文案排版' : '自由对话' }}
          </button>
        </div>
        <div class="history" ref="log" role="log">
          <div class="intro-chat" v-if="!messages.length">
            <strong v-if="!layout">你好，有什么可以帮你？</strong
            ><template v-else
              ><strong>AliExpress 多语言文案排版</strong>
              <p>
                粘贴 Push 或 EDM
                原文，支持混排、表格和编号列表。自动按语言分组、配对主副标题，默认保留原文。
              </p></template
            >
          </div>
          <article v-for="(m, i) in messages" :key="i" :class="m.role">
            <pre v-if="m.role === 'assistant'"><code>{{ m.content }}</code></pre>
            <p v-else>{{ m.content }}</p>
            <button v-if="m.role === 'assistant'" @click="copy(m, i)">
              <Copy :size="13" />{{ copied === i ? '已复制' : '复制' }}
            </button>
          </article>
          <p v-if="busy">正在生成…</p>
        </div>
        <footer>
          <p v-if="error" role="alert">{{ error }}</p>
          <div class="compose">
            <textarea
              ref="field"
              v-model="draft"
              :disabled="busy"
              maxlength="4000"
              rows="2"
              aria-label="聊天消息"
              :placeholder="
                layout ? '粘贴营销文案，Shift + Enter 换行' : '输入消息，Shift + Enter 换行'
              "
              @keydown="keydown"
            ></textarea>
            <button v-if="busy" aria-label="停止生成" @click="controller?.abort()">
              <Square :size="16" />
            </button>
            <button v-else aria-label="发送" :disabled="!draft.trim()" @click="send">
              <Send :size="17" />
            </button>
          </div>
          <small>{{ provider }} · {{ model }}</small
          ><button class="disconnect" :disabled="busy" @click="resetConnection">
            清除密钥和对话
          </button>
        </footer></template
      >
    </section>
  </div>
</template>

<style scoped>
.chat {
  position: fixed;
  right: clamp(12px, 3vw, 32px);
  bottom: clamp(12px, 3vw, 30px);
  z-index: 20;
  font-size: 14px;
}
button,
header,
.compose {
  display: flex;
  align-items: center;
  gap: 7px;
}
button {
  border: none;
  background: transparent;
  color: inherit;
  cursor: pointer;
  border-radius: 9px;
  padding: 8px;
}
button:hover {
  background: #e5f1eb;
}
.launch,
.compose button {
  background: var(--accent);
  color: white;
}
.launch:hover,
.compose button:hover {
  background: #10513f;
}
.launch {
  padding: 13px 19px;
  border-radius: 28px;
  font-size: 16px;
  font-weight: 600;
  box-shadow: 0 5px 20px #125c4733;
}
section {
  display: flex;
  flex-direction: column;
  width: min(388px, calc(100vw - 24px));
  height: min(560px, calc(100dvh - 64px));
  border: 1px solid var(--line);
  border-radius: 20px;
  background: white;
  box-shadow: 0 12px 48px #143f3226;
  overflow: hidden;
}
header {
  padding: 12px 14px 12px 19px;
  color: var(--accent);
  border-bottom: 1px solid var(--line);
}
header strong {
  font-size: 16px;
  flex: 1;
}
.history {
  flex: 1;
  overflow: auto;
  padding: 18px;
  background: #f6f9f7;
  overscroll-behavior: contain;
}
.intro-chat {
  padding: 14px 0;
}
.intro-chat strong {
  font-size: 18px;
}
.intro-chat p {
  margin: 6px 0 20px;
  color: var(--muted);
}
.compose:focus-within {
  border-color: var(--accent);
}
article {
  margin-bottom: 12px;
}
article pre {
  margin: 0;
  font-size: 14px;
}
article pre,
article p {
  white-space: pre-wrap;
  overflow-wrap: anywhere;
  line-height: 1.65;
  padding: 10px 13px;
  background: white;
  border: 1px solid var(--line);
  width: fit-content;
  max-width: 94%;
  border-radius: 4px 14px 14px;
}
.user p {
  margin-left: auto;
  background: var(--accent);
  color: white;
  border-radius: 14px 4px 14px 14px;
}
article button,
small {
  font-size: 12px;
  color: var(--muted);
}
footer {
  padding: 12px 14px;
}
[role='alert'] {
  color: #98391f;
  margin-bottom: 8px;
}
.compose {
  padding: 9px;
  border: 1px solid var(--line);
  border-radius: 13px;
  align-items: flex-end;
  margin-bottom: 7px;
}
textarea {
  resize: none;
  min-width: 0;
  flex: 1;
  font: inherit;
  color: inherit;
  border: none;
  outline: none;
}

.settings {
  display: grid;
  gap: 12px;
  padding: 18px;
  overflow: auto;
  align-content: start;
}
.settings label {
  display: grid;
  gap: 5px;
  font-weight: 600;
}
.settings input,
.settings select {
  width: 100%;
  min-width: 0;
  font: inherit;
  font-weight: 400;
  color: inherit;
  background: white;
  border: 1px solid var(--line);
  border-radius: 9px;
  padding: 9px;
}
.settings small {
  line-height: 1.55;
  overflow-wrap: anywhere;
}
.start {
  background: var(--accent);
  color: white;
  justify-content: center;
  padding: 11px;
}
.start:hover {
  background: #10513f;
}
.modes {
  display: flex;
  padding: 8px 14px;
  gap: 6px;
}
.modes [aria-pressed='true'] {
  background: #e5f1eb;
  color: var(--accent);
  font-weight: 600;
}
.disconnect {
  float: right;
  color: var(--accent);
  font-size: 12px;
  padding: 2px;
}
footer small {
  overflow-wrap: anywhere;
}
button:disabled {
  opacity: 0.55;
  cursor: default;
}
</style>
