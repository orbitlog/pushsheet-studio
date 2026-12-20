import { createApp, nextTick } from 'vue';
import { expect, it, vi } from 'vitest';
import { chat, providers } from '../src/chat';
import ChatWindow from '../src/components/ChatWindow.vue';

it('keeps chat context across closing, restores failed drafts and clears history', async () => {
  const fetchChat = vi
    .fn()
    .mockResolvedValueOnce({
      ok: true,
      json: async () => ({ choices: [{ message: { content: '第一条回复' } }] }),
    })
    .mockResolvedValueOnce({
      ok: false,
      status: 401,
      json: async () => ({ message: '未配置密钥' }),
    });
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
    expect(el.querySelector('textarea')).toBeNull();
    const password = el.querySelector<HTMLInputElement>('input[type=password]')!;
    password.value = 'test-secret';
    await click('.start');
    expect(fetchChat).not.toHaveBeenCalled();
    await click('.modes button:last-child');
    await send('测试');
    const [url, request] = fetchChat.mock.calls[0];
    expect(url).toBe('https://api.deepseek.com/chat/completions');
    expect(request.headers.Authorization).toBe('Bearer test-secret');
    expect(request.body).not.toContain('test-secret');
    expect(request.redirect).toBe('error');
    await click('[aria-label="收起聊天"]');
    await click('.launch');
    expect(el.textContent).toContain('第一条回复');
    await send('再写一次');
    expect(JSON.parse(fetchChat.mock.calls[1][1].body).messages).toHaveLength(4);
    expect(el.querySelector('textarea')!.value).toBe('再写一次');
    expect(el.textContent).toContain('密钥无效');
    await click('[aria-label="清空对话"]');
    expect(el.textContent).not.toContain('第一条回复');
    await click('.disconnect');
    const input = el.querySelector<HTMLInputElement>('input[type=password]')!;
    expect(input.value).toBe('');
    input.value = 'other-secret';
    const select = el.querySelector('select')!;
    select.value = 'OpenAI';
    select.dispatchEvent(new Event('change'));
    await nextTick();
    expect(input.value).toBe('');
    await click('.start');
    expect(el.querySelector('textarea')).toBeNull();
  } finally {
    app.unmount();
    vi.unstubAllGlobals();
  }
});

it.each([
  ['DeepSeek', 'api.deepseek.com'],
  ['OpenAI', 'api.openai.com'],
  ['Gemini', 'generativelanguage.googleapis.com'],
] as const)('sends layout requests only to %s and renders the result', async (provider, host) => {
  const content = JSON.stringify({ items: [{ language: 'ES', title: 'Hola', subtitle: 'Hoy' }] });
  const request = vi
    .fn()
    .mockResolvedValue({ ok: true, json: async () => ({ choices: [{ message: { content } }] }) });
  vi.stubGlobal('fetch', request);
  try {
    const result = await chat(
      provider,
      'mock-secret',
      providers[provider].model,
      [{ role: 'user', content: 'Hola' }],
      true,
      new AbortController().signal,
    );
    expect(result.message).toBe('ES\n主：Hola\n副：Hoy');
    expect(request).toHaveBeenCalledTimes(1);
    const [url, options] = request.mock.calls[0];
    expect(new URL(url).origin).toBe('https://' + host);
    expect(JSON.parse(options.body).response_format.type).toBe('json_object');
    expect(options.credentials).toBe('omit');
  } finally {
    vi.unstubAllGlobals();
  }
});
