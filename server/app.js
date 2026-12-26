require('dotenv').config();
const express = require('express');
const cors = require('cors');
const fs = require('fs');
const path = require('path');
const { rateLimit } = require('express-rate-limit');
const swaggerUi = require('swagger-ui-express');
const { stmts, transaction } = require('./db');
const { seedAdmin, login, authRequired } = require('./auth');
const { validate, schemas } = require('./validation');
const { requestLogger } = require('./logger');
const { openapi } = require('./openapi');
const { buildOverview } = require('./dashboard');
const { collectSample } = require('./collector');
const { router: llmRouter } = require('./llm');

/**
 * 应用组装（不监听端口）
 *
 * 拆成 app.js + index.js 两个文件，是为了让测试可以直接 require 这个 app，
 * 用 supertest 在进程内发请求，不需要真的占一个端口。
 */
const app = express();

seedAdmin();

// 跨域：开发环境默认放行本机任意端口；生产用 CORS_ORIGIN（逗号分隔）精确配置
const corsOrigins = (process.env.CORS_ORIGIN || '')
  .split(',')
  .map((s) => s.trim())
  .filter(Boolean);
app.use(
  cors({
    origin(origin, callback) {
      // 同源请求、curl、服务端到服务端调用不带 Origin，直接放行
      if (!origin) return callback(null, true);
      if (corsOrigins.length > 0) return callback(null, corsOrigins.includes(origin));
      if (/^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(origin)) return callback(null, true);
      return callback(null, false);
    }
  })
);
app.use(express.json({ limit: '1mb' }));

// 请求日志：每个请求结束时打印 方法 / 路径 / 状态码 / 耗时
app.use(requestLogger());

// ---------- 限流 ----------

// 部署在 Render / Nginx 这类反向代理后面时，X-Forwarded-For 才是真实客户端 IP。
// 不声明 trust proxy，express-rate-limit 会每条请求报 ERR_ERL_UNEXPECTED_X_FORWARDED_FOR，
// 并且把所有人都算成代理的同一个 IP（限流形同虚设）。这里信任一层代理。
app.set('trust proxy', 1);

// 全局限流：单 IP 每分钟 300 次（防止脚本刷接口打满 SQLite）
const globalLimiter = rateLimit({
  windowMs: 60 * 1000,
  limit: 300,
  standardHeaders: 'draft-7',
  legacyHeaders: false,
  // 测试环境关闭限流，否则批量用例会互相影响
  skip: () => process.env.NODE_ENV === 'test' || process.env.DISABLE_RATE_LIMIT === 'true',
  message: { code: 429, msg: '请求过于频繁，请稍后再试', data: null }
});

// 登录限流：单 IP 每 15 分钟 20 次，防暴力猜测密码
const loginLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 20,
  standardHeaders: 'draft-7',
  legacyHeaders: false,
  skip: () => process.env.NODE_ENV === 'test' || process.env.DISABLE_RATE_LIMIT === 'true',
  message: { code: 429, msg: '登录尝试过于频繁，请 15 分钟后再试', errorCode: 'RATE_LIMITED', data: null }
});

// 大模型限流：单 IP 每分钟 30 次。Key 在服务端，被刷等于刷的是自己的账单
const chatLimiter = rateLimit({
  windowMs: 60 * 1000,
  limit: 30,
  standardHeaders: 'draft-7',
  legacyHeaders: false,
  skip: () => process.env.NODE_ENV === 'test' || process.env.DISABLE_RATE_LIMIT === 'true',
  message: { code: 429, msg: '对话请求过于频繁，请稍后再试', errorCode: 'LLM_RATE_LIMIT', data: null }
});

app.use('/api', globalLimiter);

// ---------- 工具 ----------

// 统一响应格式
const ok = (res, data = null, msg = 'success') => res.json({ code: 0, msg, data });
const fail = (res, msg = 'error', code = 1) => res.json({ code, msg, data: null });

// 当前时间字符串
const now = () => new Date().toISOString();

function next500(res, e) {
  console.error(e);
  res.status(500).json({ code: 500, msg: '数据库操作失败', data: null });
}

// ---------- 接口文档 ----------

app.get('/api-docs.json', (req, res) => res.json(openapi));
app.use(
  '/api-docs',
  swaggerUi.serve,
  swaggerUi.setup(openapi, {
    customSiteTitle: '智慧大屏 API 文档',
    swaggerOptions: { persistAuthorization: true }
  })
);

// 首页：接口导航
app.get('/', (req, res) => {
  res.type('html').send(`
    <html><head><meta charset="utf-8"><title>My App API</title></head>
    <body style="font-family:system-ui;padding:40px;background:#f7f8fa">
      <h2>✅ 服务运行中（SQLite 版）</h2>
      <p>后端地址：<code>http://localhost:${app.get('port') || process.env.PORT || 3000}</code></p>
      <p>📖 <a href="/api-docs"><b>打开 Swagger 交互文档 →</b></a></p>
      <h3>可用接口</h3>
      <ul style="line-height:2">
        <li><a href="/api/health">GET /api/health</a> — 健康检查</li>
        <li><b>POST /api/login</b> — 登录，body: {username, password}</li>
        <li><b>GET /api/me</b> — 当前用户（需 Bearer token）</li>
        <li><a href="/api/dashboard/overview">GET /api/dashboard/overview</a> — 大屏总览（明细表 SQL 聚合）</li>
        <li><a href="/api/dashboard/realtime">GET /api/dashboard/realtime</a> — 最新实时点（只读）</li>
        <li><a href="/api/dashboard/realtime/history">GET /api/dashboard/realtime/history</a> — 实时历史</li>
        <li><b>POST /api/dashboard/realtime</b> — 手动采集一个实时点（需登录）</li>
        <li><a href="/api/dashboard/map/geojson">GET /api/dashboard/map/geojson</a> — 地图 GeoJSON（原生）</li>
        <li><a href="/api/dashboard/map/districts">GET /api/dashboard/map/districts</a> — 区县指标（38 个）</li>
        <li>PUT /api/dashboard/map/districts/:name — 改区县指标（需登录，会同步当年 GDP 明细）</li>
        <li><b>GET /api/chat/status</b> — 服务端是否已配置大模型</li>
        <li><b>POST /api/chat</b> — 大模型对话代理（非流式）</li>
        <li><b>POST /api/chat/stream</b> — 大模型对话代理（SSE 流式）</li>
      </ul>
      <p style="color:#888">默认账号：admin / 123456</p>
    </body></html>
  `);
});

// 健康检查
app.get('/api/health', (req, res) => {
  ok(res, { status: 'running', time: now(), db: 'sqlite' });
});

// ---------- 鉴权 ----------

// 登录：返回 token
app.post('/api/login', loginLimiter, validate(schemas.login), (req, res) => {
  const { username, password } = req.body;
  const result = login(username, password);
  if (!result) return res.status(401).json({ code: 401, msg: '账号或密码错误', data: null });
  ok(res, result);
});

// 获取当前登录用户信息（测试 token 是否有效）
app.get('/api/me', authRequired, (req, res) => {
  ok(res, { uid: req.user.uid, username: req.user.username });
});

// ---------- 大模型代理（Key 只存在服务端）----------

app.use('/api/chat', chatLimiter);
app.use('/api', llmRouter);

// ============ 大屏数据接口 ============

// 大屏总览：全部由明细表 SQL 聚合而来（不再存一份 ECharts 配置 JSON）
// 改一条明细 / 改一个区县的 gdp，下次请求图表数字就会变
app.get('/api/dashboard/overview', (req, res) => {
  try {
    ok(res, buildOverview());
  } catch (e) {
    next500(res, e);
  }
});

// 最新一个实时点（只读，不写库）
// 写入交给服务端定时采集器（collector.js）或 POST /api/dashboard/realtime
app.get('/api/dashboard/realtime', (req, res) => {
  try {
    ok(res, stmts.rtLatestOne.get() || null);
  } catch (e) {
    next500(res, e);
  }
});

// 手动采集一个实时点并落库（需登录）
// GET 是安全方法：浏览器预取 / 爬虫 / 多开终端都会触发，写操作放 GET 会产生脏数据
app.post('/api/dashboard/realtime', authRequired, (req, res) => {
  try {
    ok(res, collectSample());
  } catch (e) {
    next500(res, e);
  }
});

// 最近 N 个实时点（方便看历史曲线是否真落库）
app.get('/api/dashboard/realtime/history', (req, res) => {
  try {
    const { limit } = schemas.realtimeHistoryQuery.parse(req.query);
    const list = stmts.rtLatest.all(limit).reverse();
    ok(res, { list, total: list.length });
  } catch (e) {
    next500(res, e);
  }
});

// ============ 地图数据接口 ============

// GeoJSON 读一次进内存（体积大、内容稳定，避免每次请求都读磁盘）
const geoCache = new Map();

function readGeoJson(name) {
  if (geoCache.has(name)) return geoCache.get(name);
  const file = path.join(__dirname, 'geojson', `${name}.json`);
  if (!fs.existsSync(file)) return null;
  const text = fs.readFileSync(file, 'utf8');
  geoCache.set(name, text);
  return text;
}

// 区县行 → 前端 DistrictStat 契约（index_val 映射回 index）
function toDistrict(row) {
  return {
    name: row.name,
    gdp: row.gdp,
    population: row.population,
    index: row.index_val,
    industry: JSON.parse(row.industry)
  };
}

// 地图 GeoJSON：返回原生对象，供 echarts.registerMap 直接消费
// 注意：这里不套 {code,msg,data}，否则 echarts 无法识别
app.get('/api/dashboard/map/geojson', (req, res) => {
  try {
    // 只允许字母数字、下划线、连字符，防路径穿越
    const { name } = schemas.geojsonQuery.parse(req.query);
    const data = readGeoJson(name);
    if (!data) return res.status(404).json({ code: 404, msg: `地图数据不存在：${name}`, data: null });

    res.set('Cache-Control', 'public, max-age=3600');
    res.type('application/json').send(data);
  } catch (e) {
    next500(res, e);
  }
});

// 区县指标列表（地图热力 + 联动详情的数据源）
app.get('/api/dashboard/map/districts', (req, res) => {
  try {
    const list = stmts.districtList.all().map(toDistrict);
    ok(res, { list, total: list.length });
  } catch (e) {
    next500(res, e);
  }
});

// 修改单个区县指标（需登录，演示「后台改数 → 地图热力 / GDP 折线自动变化」）
app.put('/api/dashboard/map/districts/:name', authRequired, (req, res) => {
  try {
    const name = String(req.params.name);
    const row = stmts.districtFind.get(name);
    if (!row) return fail(res, '区县不存在');

    const parsed = schemas.districtUpdate.safeParse(req.body || {});
    if (!parsed.success) {
      return res.status(400).json({
        code: 400,
        msg: parsed.error.issues[0]?.message || '参数格式错误',
        data: null
      });
    }
    const body = parsed.data;

    const gdp = body.gdp !== undefined ? body.gdp : row.gdp;
    const population = body.population !== undefined ? body.population : row.population;
    const indexVal = body.index !== undefined ? body.index : row.index_val;
    const industry = body.industry !== undefined ? body.industry : JSON.parse(row.industry);

    // 两处写入必须在同一事务里：区县指标 + 它当年的 GDP 明细
    // 否则「区县表改了、年度明细没改」，两张图会自相矛盾
    const latestYear = stmts.gdpLatestYear.get()?.year;
    transaction(() => {
      stmts.districtUpsert.run(name, gdp, population, indexVal, JSON.stringify(industry), now());
      if (latestYear) stmts.gdpRecordUpsert.run(name, latestYear, gdp, now());
    })();

    ok(res, toDistrict(stmts.districtFind.get(name)));
  } catch (e) {
    next500(res, e);
  }
});

// 404
app.use((req, res) => {
  res.status(404).json({ code: 404, msg: '接口不存在', data: null });
});

// 全局错误（含 JSON 解析失败）
app.use((err, req, res, next) => {
  if (err && err.type === 'entity.parse.failed') {
    return res.status(400).json({ code: 400, msg: '请求体不是合法的 JSON', data: null });
  }
  console.error(err);
  res.status(500).json({ code: 500, msg: '服务器内部错误', data: null });
});

module.exports = app;
