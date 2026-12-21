require('dotenv').config();
const express = require('express');
const cors = require('cors');
const fs = require('fs');
const path = require('path');
const { db, stmts } = require('./db');
const { seedAdmin, login, authRequired } = require('./auth');

const app = express();
const port = Number(process.env.PORT) || 3000;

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
    },
  })
);
app.use(express.json());

// 统一响应格式
const ok = (res, data = null, msg = 'success') => res.json({ code: 0, msg, data });
const fail = (res, msg = 'error', code = 1) => res.json({ code, msg, data: null });

// 当前时间字符串
const now = () => new Date().toISOString();

// 首页：接口导航
app.get('/', (req, res) => {
  res.type('html').send(`
    <html><head><meta charset="utf-8"><title>My App API</title></head>
    <body style="font-family:system-ui;padding:40px;background:#f7f8fa">
      <h2>✅ 服务运行中（SQLite 版）</h2>
      <p>后端地址：<code>http://localhost:${port}</code></p>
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

// 登录：返回 token
app.post('/api/login', (req, res) => {
  const { username, password } = req.body || {};
  if (!username || !password) return fail(res, '用户名和密码不能为空');

  const result = login(String(username).trim(), String(password));
  if (!result) return res.status(401).json({ code: 401, msg: '账号或密码错误', data: null });

  ok(res, result);
});

// 获取当前登录用户信息（测试 token 是否有效）
app.get('/api/me', authRequired, (req, res) => {
  ok(res, { uid: req.user.uid, username: req.user.username });
});

// 列表：分页 + 关键词
app.get('/api/items', (req, res) => {
  try {
    const page = Math.max(Number(req.query.page) || 1, 1);
    const pageSize = Math.min(Math.max(Number(req.query.pageSize) || 10, 1), 100);
    const keyword = String(req.query.keyword || '').trim();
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
app.post('/api/items', authRequired, (req, res) => {
  try {
    const { title, content = '', status = 'doing' } = req.body || {};
    if (!title || !String(title).trim()) return fail(res, 'title 不能为空');

    const t = now();
    const info = stmts.insert.run(String(title).trim(), content, status, t, t);
    const row = stmts.findById.get(info.lastInsertRowid);
    ok(res, row);
  } catch (e) {
    next500(res, e);
  }
});

// 编辑（需登录）
app.put('/api/items/:id', authRequired, (req, res) => {
  try {
    const id = Number(req.params.id);
    const row = stmts.findById.get(id);
    if (!row) return fail(res, '记录不存在');

    const title = req.body.title !== undefined ? String(req.body.title).trim() : row.title;
    if (!title) return fail(res, 'title 不能为空');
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
    const payload = req.body;
    if (!payload || typeof payload !== 'object') return fail(res, '数据格式错误');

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
    const limit = Math.min(Number(req.query.limit) || 20, 100);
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
    industry: JSON.parse(row.industry),
  };
}

// 地图 GeoJSON：返回原生对象，供 echarts.registerMap 直接消费
// 注意：这里不套 {code,msg,data}，否则 echarts 无法识别
app.get('/api/dashboard/map/geojson', (req, res) => {
  try {
    // 只允许字母数字、下划线、连字符，防路径穿越
    const name = String(req.query.name || 'chongqing').replace(/[^A-Za-z0-9_-]/g, '') || 'chongqing';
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

    const body = req.body || {};
    const gdp = body.gdp !== undefined ? Number(body.gdp) : row.gdp;
    const population = body.population !== undefined ? Number(body.population) : row.population;
    const indexVal = body.index !== undefined ? Number(body.index) : row.index_val;
    const industry = Array.isArray(body.industry) ? body.industry : JSON.parse(row.industry);

    if (!Number.isFinite(gdp) || !Number.isFinite(population) || !Number.isFinite(indexVal)) {
      return fail(res, '数值字段格式错误');
    }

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

// 全局错误
app.use((err, req, res, next) => {
  console.error(err);
  res.status(500).json({ code: 500, msg: '服务器内部错误', data: null });
});

function next500(res, e) {
  console.error(e);
  res.status(500).json({ code: 500, msg: '数据库操作失败', data: null });
}

app.listen(port, () => {
  console.log(`✅ Server running: http://localhost:${port}`);
  console.log(`   首页导航: http://localhost:${port}`);
});
