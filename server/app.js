require('dotenv').config();
const express = require('express');
const cors = require('cors');
const fs = require('fs');
const path = require('path');
const { rateLimit } = require('express-rate-limit');
const swaggerUi = require('swagger-ui-express');
const { db, stmts } = require('./db');
const { seedAdmin, login, authRequired } = require('./auth');
const { validate, schemas } = require('./validation');
const { requestLogger } = require('./logger');
const { openapi } = require('./openapi');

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
  message: { code: 429, msg: '登录尝试过于频繁，请 15 分钟后再试', data: null }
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
        <li><a href="/api/items">GET /api/items</a> — 列表（?page=1&pageSize=10&keyword=x）</li>
        <li>POST /api/items — 新增（需登录）</li>
        <li>PUT /api/items/:id — 编辑（需登录）</li>
        <li>DELETE /api/items/:id — 删除（需登录）</li>
        <li><a href="/api/dashboard/overview">GET /api/dashboard/overview</a> — 大屏总览</li>
        <li>PUT /api/dashboard/overview — 写入大屏总览（需登录）</li>
        <li><a href="/api/dashboard/realtime">GET /api/dashboard/realtime</a> — 实时数据点</li>
        <li><a href="/api/dashboard/realtime/history">GET /api/dashboard/realtime/history</a> — 实时历史</li>
        <li><a href="/api/dashboard/map/geojson">GET /api/dashboard/map/geojson</a> — 地图 GeoJSON（原生）</li>
        <li><a href="/api/dashboard/map/districts">GET /api/dashboard/map/districts</a> — 区县指标</li>
        <li>PUT /api/dashboard/map/districts/:name — 改区县指标（需登录）</li>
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

// ---------- items CRUD ----------

// 列表：分页 + 关键词
app.get('/api/items', (req, res) => {
  try {
    const { page, pageSize, keyword } = schemas.listQuery.parse(req.query);
    const offset = (page - 1) * pageSize;

    let list, total;
    if (keyword) {
      // 转义 LIKE 通配符 % _ 与转义符 \，避免用户输入被当作模式匹配
      const escaped = keyword.replace(/[\\%_]/g, '\\$&');
      const like = `%${escaped}%`;
      list = stmts.listByKeyword.all(like, pageSize, offset);
      total = stmts.countByKeyword.get(like).n;
    } else {
      list = stmts.listAll.all(pageSize, offset);
      total = stmts.countAll.get().n;
    }

    ok(res, { list, total, page, pageSize });
  } catch (e) {
    next500(res, e);
  }
});

// 新增（需登录）
app.post('/api/items', authRequired, validate(schemas.itemCreate), (req, res) => {
  try {
    const { title, content, status } = req.body;
    const t = now();
    const info = stmts.insert.run(title, content, status, t, t);
    const row = stmts.findById.get(info.lastInsertRowid);
    ok(res, row);
  } catch (e) {
    next500(res, e);
  }
});

// 编辑（需登录）
app.put('/api/items/:id', authRequired, validate(schemas.itemUpdate), (req, res) => {
  try {
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id <= 0) return res.status(400).json({ code: 400, msg: 'id 不合法', data: null });

    const row = stmts.findById.get(id);
    if (!row) return fail(res, '记录不存在');

    const title = req.body.title !== undefined ? req.body.title : row.title;
    const content = req.body.content !== undefined ? req.body.content : row.content;
    const status = req.body.status !== undefined ? req.body.status : row.status;

    stmts.update.run(title, content, status, now(), id);
    ok(res, stmts.findById.get(id));
  } catch (e) {
    next500(res, e);
  }
});

// 删除（需登录）
app.delete('/api/items/:id', authRequired, (req, res) => {
  try {
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id <= 0) return res.status(400).json({ code: 400, msg: 'id 不合法', data: null });

    const row = stmts.findById.get(id);
    if (!row) return fail(res, '记录不存在');

    stmts.remove.run(id);
    ok(res, { id });
  } catch (e) {
    next500(res, e);
  }
});

// ============ 大屏数据接口 ============

// 获取大屏总览数据（前端 DashboardData 契约）
app.get('/api/dashboard/overview', (req, res) => {
  try {
    const row = stmts.dashGet.get();
    if (!row) return fail(res, '暂无大屏数据');
    ok(res, JSON.parse(row.payload));
  } catch (e) {
    next500(res, e);
  }
});

// 写入/更新大屏总览数据（需登录，用于后台改数）
app.put('/api/dashboard/overview', authRequired, (req, res) => {
  try {
    const parsed = schemas.overview.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({
        code: 400,
        msg: `数据格式错误：${parsed.error.issues[0]?.message || '结构不合法'}`,
        data: null
      });
    }
    const payload = parsed.data;

    // 先删后插必须在同一事务里，避免插入失败导致大屏配置被清空
    const replaceOverview = db.transaction(() => {
      stmts.dashReplace.run();
      stmts.dashInsert.run(JSON.stringify(payload), now());
    });
    replaceOverview();
    ok(res, { updated: true });
  } catch (e) {
    next500(res, e);
  }
});

// 实时数据点：生成一个点、落库、返回（前端用于 dataset 增量更新）
app.get('/api/dashboard/realtime', (req, res) => {
  try {
    const d = new Date();
    const pad = (n) => String(n).padStart(2, '0');
    const time = `${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}`;

    // 正弦波 + 随机扰动，模拟真实波动
    const base = 60 + Math.sin(Date.now() / 3000) * 15;
    const value = Math.round((base + Math.random() * 10) * 10) / 10;

    stmts.rtInsert.run(time, value, now());
    stmts.rtCleanup.run(); // 仅保留最近 200 个实时点，防止表无限增长
    ok(res, { time, value });
  } catch (e) {
    next500(res, e);
  }
});

// 最近 N 个实时点（可选，方便看历史曲线是否真落库）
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

// 修改单个区县指标（需登录，演示「后台改数 → 地图热力实时变化」）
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

    stmts.districtUpsert.run(name, gdp, population, indexVal, JSON.stringify(industry), now());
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
