<script setup lang="ts">
import { nextTick, ref } from 'vue';
import { MessageCircle, X, Trash2, Copy, Send, Square } from '@lucide/vue';

type Message = { role: 'user' | 'assistant'; content: string };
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
  if (!content || busy.value) return;
  if (/sk-(?:proj-)?[\w-]{20,}/.test(content)) {
    error.value = '请移除消息中的密钥，密钥只应填写在 .env.local 中。';
    return;
  }
  controller = new AbortController();
  let received = false;
  busy.value = true;
  error.value = draft.value = '';
  messages.value.push({ role: 'user', content });
  scroll();
  try {
    const response = await fetch('/api/chat', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(messages.value.slice(-11)),
      signal: controller.signal,
    });
    const data = await response.json();
    if (!response.ok) {
      error.value = data.message;
      return;
    }
    received = true;
    const formatted = data.message.replace(/^```\r?\n|\r?\n```$/g, '');
    messages.value.push({ role: 'assistant', content: formatted });
  } catch {
    error.value = controller.signal.aborted
      ? '已停止生成。'
      : '无法连接本机服务，请确认开发服务正在运行。';
  } finally {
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
          title="清空对话"
          aria-label="清空对话"
          :disabled="busy || !messages.length"
          @click="clear"
        >
          <Trash2 :size="17" />
        </button>
        <button aria-label="收起聊天" title="收起聊天" @click="toggle"><X :size="20" /></button>
      </header>
      <div class="history" ref="log" role="log">
        <div class="intro-chat" v-if="!messages.length">
          <strong>AliExpress 多语言文案排版</strong>
          <p>
            粘贴 Push 或 EDM
            原文，支持混排、表格和编号列表。自动按语言分组、配对主副标题，默认保留原文。
          </p>
        </div>
        <article v-for="(m, i) in messages" :key="i" :class="m.role">
          <pre v-if="m.role === 'assistant'"><code>{{ m.content }}</code></pre>
          <p v-else>{{ m.content }}</p>
          <button v-if="m.role === 'assistant'" @click="copy(m, i)">
            <Copy :size="13" />{{ copied === i ? '已复制' : '复制' }}
          </button>
        </article>
        <p v-if="busy">正在整理文案…</p>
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
            placeholder="粘贴营销文案，Shift + Enter 换行"
            @keydown="keydown"
          ></textarea>
          <button v-if="busy" aria-label="停止生成" @click="controller?.abort()">
            <Square :size="16" />
          </button>
          <button v-else aria-label="发送" :disabled="!draft.trim()" @click="send">
            <Send :size="17" />
          </button>
        </div>
        <small>仅将聊天消息发送至 OpenAI，刷新后清空对话。</small>
      </footer>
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
</style>
