import { instructions, renderCopy } from '../chat-format';

export const providers = {
  DeepSeek: { url: 'https://api.deepseek.com/chat/completions', model: 'deepseek-flash' },
  OpenAI: { url: 'https://api.openai.com/v1/chat/completions', model: 'gpt-5-mini' },
  Gemini: {
    url: 'https://generativelanguage.googleapis.com/v1beta/openai/chat/completions',
    model: 'gemini-3.5-flash-lite',
  },
};
export type Provider = keyof typeof providers;
export type Message = { role: 'user' | 'assistant'; content: string };

export async function chat(
  provider: Provider,
  key: string,
  model: string,
  messages: Message[],
  layout: boolean,
  signal: AbortSignal,
) {
  const system = layout
    ? instructions +
      '\n请直接输出 JSON 对象，示例 {"items":[{"language":"EN","title":"Sale","subtitle":"Today"}]}，不要使用 Markdown。'
    : '你是多语言电商文案助手。请用用户的语言直接回答问题。';
  const response = await fetch(providers[provider].url, {
    method: 'POST',
    credentials: 'omit',
    redirect: 'error',
    referrerPolicy: 'no-referrer',
    headers: { Authorization: 'Bearer ' + key, 'Content-Type': 'application/json' },
    body: JSON.stringify({
      model,
      messages: [{ role: 'system', content: system }, ...messages.slice(-11)],
      ...(layout && { response_format: { type: 'json_object' } }),
      ...(provider === 'OpenAI' && { store: false }),
      ...(provider === 'DeepSeek' && { thinking: { type: 'disabled' } }),
    }),
    signal,
  });
  if (!response.ok) {
    const errors: Record<number, string> = {
      400: '请检查模型名称、密钥和输入长度，或切换到自由对话。',
      401: '密钥无效，请重新设置。',
      402: '账户余额不足，请检查服务商账户。',
      403: '请检查密钥权限和服务地区。',
      404: '模型不可用，请检查模型名称。',
      429: '请求过于频繁或额度不足，请检查用量后重试。',
    };
    return { error: errors[response.status] || '服务商请求失败，请稍后重试。' };
  }
  const choice = (await response.json()).choices?.[0];
  if (choice?.finish_reason === 'length') return { error: '回复过长，请拆分文案后重试。' };
  const raw = choice?.message?.content;
  if (typeof raw === 'string' && raw.trim()) {
    if (!layout) return { message: raw };
    try {
      const message = renderCopy(raw.trim().replace(/^```(?:json)?\s*|\s*```$/gi, ''));
      if (message) return { message: message.slice(4, -4) };
    } catch {
      /* Keep the draft for retry. */
    }
  }
  return { error: '未收到有效回复，请检查文案或切换到自由对话。' };
}
