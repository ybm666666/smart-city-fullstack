const express = require('express');
const { validate, schemas } = require('./validation');

/**
 * 大模型代理（/api/chat、/api/chat/stream、/api/chat/status）
 *
 * 为什么要有这层：早期前端用 `import.meta.env.VITE_LLM_API_KEY` 直接请求模型服务，
 * 而 Vite 的 `VITE_` 变量会被内联进打包产物 —— 任何人打开线上页面按 F12 就能搜出 Key，
 * 等于把账号和账单交给访问者。有后端还这么干，说明没理解后端为什么存在。
 *
 * 现在 Key 只存在于 server/.env，浏览器只跟自己的后端说话：
 *   - POST /api/chat        非流式，透传给 OpenAI 兼容的 /chat/completions（支持 tools / tool_choice）
 *   - POST /api/chat/stream 流式，SSE 原样转发给浏览器
 *   - GET  /api/chat/status 告诉前端「服务端有没有配 Key、用的哪个模型」，前端据此决定走 Mock 还是真实
 *
 * 响应里不会回带 Key，也不会把上游报错原文吐给前端（避免泄露 baseUrl / 账号信息）。
 */

const PLACEHOLDER_KEY = /your-key|xxxx|placeholder|^sk-?$/i;

/** 读取当前配置（每次请求读 env，方便测试与热改 .env） */
function llmConfig() {
  const key = String(process.env.LLM_API_KEY || '').trim();
  const baseUrl = String(process.env.LLM_BASE_URL || 'https://api.deepseek.com/v1').replace(/\/+$/, '');
  const model = String(process.env.LLM_MODEL || 'deepseek-chat');
  return {
    key,
    baseUrl,
    model,
    // 未配置 / 还是占位符 → 视为不可用，前端自动回落 Mock
    available: key.length > 0 && !PLACEHOLDER_KEY.test(key)
  };
}

const ok = (res, data, msg = 'success') => res.json({ code: 0, msg, data });

/**
 * 错误响应统一带一个稳定的机器码 errorCode。
 *
 * 前端以前靠正则去猜 `msg` 里的中文/英文关键词来决定「要不要给重试按钮」——
 * 文案一改（哪怕只是加个标点）分类就失效，而且换个语言直接归零。
 * 现在分类契约由后端给出：前端只认 errorCode，msg 只负责给人看。
 */
const error = (res, status, msg, errorCode) =>
  res.status(status).json({ code: status, msg, errorCode: errorCode || null, data: null });

const router = express.Router();

// 服务端是否具备大模型能力（前端只拿这个布尔，拿不到也不能拿 Key）
router.get('/chat/status', (req, res) => {
  const { available, model } = llmConfig();
  ok(res, { available, model: available ? model : null });
});

// 非流式对话：透传 messages / tools / tool_choice，回复收敛成 { content, toolArguments }
router.post('/chat', validate(schemas.chat), async (req, res) => {
  const cfg = llmConfig();
  if (!cfg.available) {
    return error(res, 503, '服务端未配置大模型（请在后端 .env 设置 LLM_API_KEY）', 'LLM_NOT_CONFIGURED');
  }

  const { messages, tools, toolChoice } = req.body;
  const body = { model: cfg.model, messages };
  if (tools && tools.length) {
    body.tools = tools;
    if (toolChoice) body.tool_choice = toolChoice;
  }

  try {
    const upstream = await fetch(`${cfg.baseUrl}/chat/completions`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${cfg.key}`
      },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(30000)
    });

    if (!upstream.ok) {
      const detail = await upstream.text().catch(() => '');
      // 上游报错只记服务端日志，不回给浏览器（可能含账号/额度信息）
      console.error('[llm] upstream error', upstream.status, detail.slice(0, 300));
      // 上游 401/403 = 我们自己的 Key 失效或没额度，归到「配置问题」，别让用户白点重试
      const code = upstream.status === 401 || upstream.status === 403 ? 'LLM_UNAUTHORIZED' : 'LLM_UPSTREAM';
      return error(res, 502, '模型服务返回异常，请稍后重试', code);
    }

    const data = await upstream.json();
    const message = data?.choices?.[0]?.message ?? {};
    ok(res, {
      content: typeof message.content === 'string' ? message.content : '',
      // Function Calling：模型返回的 render_chart 参数（JSON 字符串）
      toolArguments: message?.tool_calls?.[0]?.function?.arguments ?? null
    });
  } catch (e) {
    const timedOut = e && (e.name === 'TimeoutError' || e.name === 'AbortError');
    console.error('[llm] request failed', e && e.message);
    return error(
      res,
      timedOut ? 504 : 502,
      timedOut ? '模型响应超时，请稍后重试' : '无法连接模型服务',
      timedOut ? 'LLM_TIMEOUT' : 'LLM_UPSTREAM'
    );
  }
});

// 流式对话：把上游 SSE 原样转发（浏览器用 fetch + ReadableStream 逐块读取）
router.post('/chat/stream', validate(schemas.chat), async (req, res) => {
  const cfg = llmConfig();
  if (!cfg.available) {
    return error(res, 503, '服务端未配置大模型（请在后端 .env 设置 LLM_API_KEY）', 'LLM_NOT_CONFIGURED');
  }

  const { messages } = req.body;

  try {
    const upstream = await fetch(`${cfg.baseUrl}/chat/completions`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${cfg.key}`
      },
      body: JSON.stringify({ model: cfg.model, messages, stream: true }),
      signal: AbortSignal.timeout(60000)
    });

    if (!upstream.ok || !upstream.body) {
      const detail = await upstream.text().catch(() => '');
      console.error('[llm] stream upstream error', upstream.status, detail.slice(0, 300));
      const code = upstream.status === 401 || upstream.status === 403 ? 'LLM_UNAUTHORIZED' : 'LLM_UPSTREAM';
      return error(res, 502, '模型服务返回异常，请稍后重试', code);
    }

    res.set({
      'Content-Type': 'text/event-stream; charset=utf-8',
      'Cache-Control': 'no-cache, no-transform',
      Connection: 'keep-alive',
      // 关掉 nginx 等反向代理的缓冲，否则流式会被攒成一整块
      'X-Accel-Buffering': 'no'
    });
    res.flushHeaders?.();

    const reader = upstream.body.getReader();
    const decoder = new TextDecoder();

    // 客户端点「停止生成」→ 断连 → 立刻停止读上游，别继续烧 token
    // 注意：这里监听 res 而不是 req —— req 的 close 在请求体被 body parser 读完后就会触发
    let closed = false;
    res.on('close', () => {
      closed = true;
      reader.cancel().catch(() => {});
    });

    while (!closed) {
      const { done, value } = await reader.read();
      if (done) break;
      res.write(decoder.decode(value, { stream: true }));
    }
    res.end();
  } catch (e) {
    console.error('[llm] stream failed', e && e.message);
    if (!res.headersSent) return error(res, 502, '无法连接模型服务', 'LLM_UPSTREAM');
    res.end();
  }
});

module.exports = { router, llmConfig };
