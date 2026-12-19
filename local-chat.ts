import type { Plugin } from 'vite';
import { loadEnv } from 'vite';
import { fetch, ProxyAgent } from 'undici';
import { instructions, format, renderCopy } from './chat-format';

const loopback = new Set(['127.0.0.1', '::1', '::ffff:127.0.0.1']);

export function localChat(): Plugin {
  return {
    name: 'pushsheet-local-chat',
    apply: 'serve',
    configureServer(server) {
      const env = loadEnv(server.config.mode, server.config.root, 'OPENAI_');
      const key = env.OPENAI_API_KEY?.trim();
      const proxy = env.OPENAI_PROXY ? new ProxyAgent(env.OPENAI_PROXY) : undefined;
      server.httpServer?.once('close', () => void proxy?.close());
      server.middlewares.use('/api/chat', async (req, res) => {
        const reply = (status: number, message: string) => {
          res.writeHead(status, {
            'Content-Type': 'application/json',
            'Cache-Control': 'no-store',
          });
          res.end(JSON.stringify({ message }));
        };
        const host = req.headers.host ?? '';
        if (
          !loopback.has(req.socket.remoteAddress ?? '') ||
          !/^(127\.0\.0\.1|localhost)(:\d+)?$/.test(host) ||
          req.headers.origin !== 'http://' + host
        )
          return reply(403, '仅允许本机同源访问。');
        if (req.method !== 'POST' || req.headers['content-type'] !== 'application/json')
          return reply(400, '请求格式错误。');
        if (!key)
          return reply(503, '请在项目 .env.local 中设置新的 OPENAI_API_KEY，再重启开发服务。');
        const controller = new AbortController();
        res.on('close', () => controller.abort());
        let input;
        try {
          const chunks: Buffer[] = [];
          let size = 0;
          for await (const chunk of req) {
            size += chunk.length;
            if (size > 128 * 1024) return reply(413, '对话太长，请清空后重试。');
            chunks.push(chunk);
          }
          const data = JSON.parse(Buffer.concat(chunks).toString());
          if (!Array.isArray(data) || !data.length || data.length > 11 || data.length % 2 === 0)
            return reply(400, '对话格式错误。');
          input = data.map(({ role, content }, index) => {
            if (
              role !== (index % 2 ? 'assistant' : 'user') ||
              typeof content !== 'string' ||
              !content.trim() ||
              content.length > 12000
            )
              throw new Error();
            return { role, content };
          });
        } catch {
          return reply(400, '请检查消息格式和长度。');
        }
        try {
          const result = await fetch('https://api.openai.com/v1/responses', {
            method: 'POST',
            dispatcher: proxy,
            signal: AbortSignal.any([controller.signal, AbortSignal.timeout(60000)]),
            headers: { Authorization: 'Bearer ' + key, 'Content-Type': 'application/json' },
            body: JSON.stringify({
              model: env.OPENAI_MODEL || 'gpt-4.1-mini',
              store: false,
              input,
              max_output_tokens: 8192,
              instructions,
              text: { format },
            }),
          });
          if (!result.ok) {
            await result.body?.cancel();
            return reply(
              502,
              result.status === 401
                ? '密钥无效，请更换后重启服务。'
                : result.status === 429
                  ? '请求过于频繁或额度不足，请检查 API 账户。'
                  : 'OpenAI 请求失败（' + result.status + '），请检查模型权限。',
            );
          }
          const data = (await result.json()) as {
            output?: { content?: { type: string; text?: string; refusal?: string }[] }[];
          };
          const text = data.output
            ?.flatMap((item) => item.content ?? [])
            .map((part) => (part.type === 'output_text' ? part.text : part.refusal))
            .filter(Boolean)
            .join('\n');
          if (!text) return reply(502, '没有收到文字回复，请重试。');
          try {
            const message = renderCopy(text);
            if (!message) return reply(422, '未识别到营销文案，请检查输入。');
            reply(200, message);
          } catch {
            reply(502, '排版结果不完整，请分批发送或重试。');
          }
        } catch {
          if (!res.destroyed) reply(502, '连接 OpenAI 失败或超时，请检查网络和 OPENAI_PROXY。');
        }
      });
    },
  };
}
