import { createApp, nextTick } from 'vue';
import { expect, it, vi } from 'vitest';
import ChatWindow from '../src/components/ChatWindow.vue';

it('keeps chat context across closing, restores failed drafts and clears history', async () => {
  const fetchChat = vi
    .fn()
    .mockResolvedValueOnce({ ok: true, json: async () => ({ message: '第一条回复' }) })
    .mockResolvedValueOnce({ ok: false, json: async () => ({ message: '未配置密钥' }) });
  vi.stubGlobal('fetch', fetchChat);
  const el = document.createElement('div');
  const app = createApp(ChatWindow);
  app.mount(el);
  const click = async (selector: string) => {
    el.querySelector<HTMLButtonElement>(selector)!.click();
    await nextTick();
  };
  const send = async (content: string) => {
    const field = el.querySelector('textarea')!;
    field.value = content;
    field.dispatchEvent(new Event('input'));
    await nextTick();
    await click('[aria-label="发送"]');
    await nextTick();
  };
  try {
    await click('.launch');
    await send('测试');
    await click('[aria-label="收起聊天"]');
    await click('.launch');
    expect(el.textContent).toContain('第一条回复');
    await send('再写一次');
    expect(JSON.parse(fetchChat.mock.calls[1][1].body)).toHaveLength(3);
    expect(el.querySelector('textarea')!.value).toBe('再写一次');
    expect(el.textContent).toContain('未配置密钥');
    await click('[aria-label="清空对话"]');
    expect(el.textContent).not.toContain('第一条回复');
  } finally {
    app.unmount();
    vi.unstubAllGlobals();
  }
});
