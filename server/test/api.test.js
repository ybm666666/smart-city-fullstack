/**
 * 后端接口测试（node:test + supertest）
 *
 * 用临时数据库文件（DB_FILE）隔离，跑测试不会污染 server/data.db。
 * 覆盖：健康检查 / 登录鉴权 / 大屏总览（明细表聚合）/ 实时数据（读写分离）/
 *       地图区县（38 个）/ 大模型代理（Key 不出服务端）/ 参数校验 / 404。
 *
 * 运行：npm --workspace server run test
 */
const path = require('node:path');
const fs = require('node:fs');
const os = require('node:os');
const http = require('node:http');
const { before, after, describe, it } = require('node:test');
const assert = require('node:assert/strict');

// 必须在 require app 之前设置：NODE_ENV=test 关闭限流与请求日志，DB_FILE 指向临时库
const tmpDb = path.join(os.tmpdir(), `smart-city-test-${process.pid}.db`);
process.env.NODE_ENV = 'test';
process.env.DB_FILE = tmpDb;
process.env.JWT_SECRET = 'test-secret';
process.env.ADMIN_PASSWORD = '123456';

const request = require('supertest');
const app = require('../app');

let token = '';

const auth = (req) => req.set('Authorization', `Bearer ${token}`);

before(async () => {
  const res = await request(app).post('/api/login').send({ username: 'admin', password: '123456' });
  assert.equal(res.status, 200);
  token = res.body.data.token;
});

after(() => {
  // 清理临时库文件
  for (const suffix of ['', '-wal', '-shm']) {
    try {
      fs.unlinkSync(tmpDb + suffix);
    } catch {
      // 文件可能不存在，忽略
    }
  }
});

describe('基础', () => {
  it('GET /api/health 返回 running', async () => {
    const res = await request(app).get('/api/health');
    assert.equal(res.status, 200);
    assert.equal(res.body.code, 0);
    assert.equal(res.body.data.status, 'running');
    assert.equal(res.body.data.db, 'sqlite');
  });

  it('未知接口返回 404 统一结构', async () => {
    const res = await request(app).get('/api/not-exist');
    assert.equal(res.status, 404);
    assert.equal(res.body.code, 404);
  });

  it('模板残留的 /api/items 已移除', async () => {
    const res = await request(app).get('/api/items');
    assert.equal(res.status, 404);
  });

  it('Swagger 文档可访问且路径已同步', async () => {
    const spec = await request(app).get('/api-docs.json');
    assert.equal(spec.status, 200);
    assert.equal(spec.body.openapi, '3.0.3');
    assert.ok(spec.body.paths['/api/login']);
    assert.ok(spec.body.paths['/api/chat']);
    assert.ok(spec.body.paths['/api/dashboard/overview'].get);
    assert.equal(spec.body.paths['/api/dashboard/overview'].put, undefined);
    assert.ok(spec.body.paths['/api/dashboard/realtime'].post);
    assert.equal(spec.body.paths['/api/items'], undefined);
    const ui = await request(app).get('/api-docs/');
    assert.equal(ui.status, 200);
  });
});

describe('登录鉴权', () => {
  it('账号密码正确返回 token', async () => {
    const res = await request(app).post('/api/login').send({ username: 'admin', password: '123456' });
    assert.equal(res.status, 200);
    assert.equal(res.body.code, 0);
    assert.ok(res.body.data.token);
    assert.equal(res.body.data.username, 'admin');
  });

  it('密码错误返回 401', async () => {
    const res = await request(app).post('/api/login').send({ username: 'admin', password: 'wrong' });
    assert.equal(res.status, 401);
    assert.equal(res.body.code, 401);
  });

  it('缺少用户名 / 密码返回 400（zod 校验）', async () => {
    const res = await request(app).post('/api/login').send({ username: 'admin' });
    assert.equal(res.status, 400);
    assert.equal(res.body.code, 400);
    assert.match(res.body.msg, /密码/);
  });

  it('GET /api/me 带 token 返回当前用户', async () => {
    const res = await auth(request(app).get('/api/me'));
    assert.equal(res.status, 200);
    assert.equal(res.body.data.username, 'admin');
  });

  it('GET /api/me 不带 token 返回 401', async () => {
    const res = await request(app).get('/api/me');
    assert.equal(res.status, 401);
  });

  it('GET /api/me 带无效 token 返回 401', async () => {
    const res = await request(app).get('/api/me').set('Authorization', 'Bearer not-a-token');
    assert.equal(res.status, 401);
  });
});

describe('大屏总览（明细表 SQL 聚合）', () => {
  it('GET /api/dashboard/overview 返回 DashboardData 契约', async () => {
    const res = await request(app).get('/api/dashboard/overview');
    assert.equal(res.status, 200);
    for (const key of ['gdp', 'industry', 'region', 'population', 'traffic', 'indicators']) {
      assert.ok(key in res.body.data, `缺少字段 ${key}`);
    }
    assert.ok(Array.isArray(res.body.data.indicators));
  });

  it('六张图都有真实聚合结果（不是空壳）', async () => {
    const { data } = (await request(app).get('/api/dashboard/overview')).body;
    assert.equal(data.gdp.xAxis.length, 6, 'gdp 应有 6 年（2019-2024）');
    assert.equal(data.gdp.series.length, 6);
    assert.ok(data.industry.data.length >= 3, '产业结构应至少 3 个分类');
    assert.equal(data.region.xAxis.length, 8, '区县 GDP 排行 Top 8');
    assert.equal(data.population.xAxis.length, 6, '常住人口排行 Top 6');
    assert.equal(data.traffic.xAxis.length, 24, '分时指数应有 24 小时');
    assert.equal(data.traffic.xAxis[0], '00:00');
    assert.ok(data.indicators.length >= 3);
  });

  it('底部指标由 district 表 COUNT / SUM 算出来（覆盖 38 个区县）', async () => {
    const { data } = (await request(app).get('/api/dashboard/overview')).body;
    const cover = data.indicators.find((i) => i.label.includes('覆盖区县数'));
    assert.equal(cover.value, 38);
  });

  it('没有「整份写入 ECharts 配置」的接口了', async () => {
    const res = await auth(request(app).put('/api/dashboard/overview')).send({ gdp: {} });
    assert.equal(res.status, 404);
  });
});

describe('地图接口', () => {
  it('GET geojson 返回原生 FeatureCollection', async () => {
    const res = await request(app).get('/api/dashboard/map/geojson');
    assert.equal(res.status, 200);
    assert.equal(res.body.type, 'FeatureCollection');
    assert.ok(Array.isArray(res.body.features));
    assert.ok(res.body.features.length > 0);
  });

  it('不存在的 geojson 返回 404', async () => {
    const res = await request(app).get('/api/dashboard/map/geojson?name=no-such-map');
    assert.equal(res.status, 404);
  });

  it('geojson 名称里的路径穿越字符被剔除', async () => {
    const res = await request(app).get(
      '/api/dashboard/map/geojson?name=' + encodeURIComponent('../../etc/passwd')
    );
    // 剔除后为 etcpasswd，不存在 → 404，而不是读到别的文件
    assert.equal(res.status, 404);
    assert.match(res.body.msg, /etcpasswd/);
  });

  it('GET districts 返回 38 个区县（与 geojson 对齐）且按 GDP 降序', async () => {
    const res = await request(app).get('/api/dashboard/map/districts');
    assert.equal(res.status, 200);
    assert.equal(res.body.data.total, 38);
    const gdps = res.body.data.list.map((d) => d.gdp);
    assert.deepEqual(gdps, [...gdps].sort((a, b) => b - a));
    assert.ok(Array.isArray(res.body.data.list[0].industry));

    // 名称必须和 geojson 的 feature.name 一一对应，否则地图上有空白区县
    const geo = await request(app).get('/api/dashboard/map/geojson');
    const geoNames = geo.body.features.map((f) => f.properties.name).sort();
    const dbNames = res.body.data.list.map((d) => d.name).sort();
    assert.deepEqual(dbNames, geoNames);
  });

  it('PUT districts 未登录返回 401', async () => {
    const res = await request(app).put('/api/dashboard/map/districts/渝北区').send({ gdp: 1 });
    assert.equal(res.status, 401);
  });

  it('PUT districts 修改成功并可读回', async () => {
    const res = await auth(request(app).put('/api/dashboard/map/districts/渝北区')).send({
      gdp: 321.5,
      industry: [1, 2, 3]
    });
    assert.equal(res.status, 200);
    assert.equal(res.body.data.gdp, 321.5);
    assert.deepEqual(res.body.data.industry, [1, 2, 3]);

    const list = await request(app).get('/api/dashboard/map/districts');
    const hit = list.body.data.list.find((d) => d.name === '渝北区');
    assert.equal(hit.gdp, 321.5);
  });

  it('改区县 GDP 后，大屏总览自动跟着变（业务闭环）', async () => {
    const before = (await request(app).get('/api/dashboard/overview')).body.data;
    const beforeGdp2024 = before.gdp.series[before.gdp.series.length - 1];

    const res = await auth(request(app).put('/api/dashboard/map/districts/渝北区')).send({
      gdp: 500
    });
    assert.equal(res.status, 200);

    const after = (await request(app).get('/api/dashboard/overview')).body.data;
    // 区县 GDP 排行：渝北仍是第一，数值变成 500
    assert.equal(after.region.xAxis[0], '渝北');
    assert.equal(after.region.series[0], 500);
    // 年度 GDP 明细同事务更新过，折线最后一年应当 += 500 - 321.5
    const afterGdp2024 = after.gdp.series[after.gdp.series.length - 1];
    assert.equal(Math.round((afterGdp2024 - beforeGdp2024) * 10) / 10, 178.5);

    // 改回原值，避免影响后面的用例
    await auth(request(app).put('/api/dashboard/map/districts/渝北区')).send({ gdp: 220 });
  });

  it('PUT districts 非数字返回 400', async () => {
    const res = await auth(request(app).put('/api/dashboard/map/districts/渝北区')).send({
      gdp: 'abc'
    });
    assert.equal(res.status, 400);
  });

  it('PUT districts 未知字段返回 400', async () => {
    const res = await auth(request(app).put('/api/dashboard/map/districts/渝北区')).send({
      hack: 1
    });
    assert.equal(res.status, 400);
  });

  it('PUT districts 不存在的区县返回业务错误', async () => {
    const res = await auth(request(app).put('/api/dashboard/map/districts/不存在区')).send({
      gdp: 1
    });
    assert.equal(res.body.code, 1);
    assert.match(res.body.msg, /不存在/);
  });
});

describe('实时数据（读写分离）', () => {
  it('GET /api/dashboard/realtime 只读：没有样本时返回 null，且不会写库', async () => {
    const empty = await request(app).get('/api/dashboard/realtime');
    assert.equal(empty.status, 200);
    assert.equal(empty.body.data, null);

    // 连刷 3 次 GET，库里还是 0 条 —— 证明 GET 没有副作用
    await request(app).get('/api/dashboard/realtime');
    await request(app).get('/api/dashboard/realtime');
    await request(app).get('/api/dashboard/realtime');
    const history = await request(app).get('/api/dashboard/realtime/history?limit=100');
    assert.equal(history.body.data.total, 0);
  });

  it('POST /api/dashboard/realtime 未登录返回 401', async () => {
    const res = await request(app).post('/api/dashboard/realtime');
    assert.equal(res.status, 401);
  });

  it('POST /api/dashboard/realtime 采集一个点并落库，GET 能读到', async () => {
    const post = await auth(request(app).post('/api/dashboard/realtime'));
    assert.equal(post.status, 200);
    assert.match(post.body.data.time, /^\d{2}:\d{2}:\d{2}$/);
    assert.equal(typeof post.body.data.value, 'number');
    // 基线来自 traffic_record 的当前小时均值（0.5 ~ 2.7 之间），不可能是「正弦波」那种几十
    assert.ok(post.body.data.value > 0 && post.body.data.value < 5);

    const latest = await request(app).get('/api/dashboard/realtime');
    assert.equal(latest.body.data.time, post.body.data.time);

    const history = await request(app).get('/api/dashboard/realtime/history?limit=5');
    assert.equal(history.body.data.total, 1);
  });

  it('再采集一次：history 增加一条，最新点是最新那次', async () => {
    const post = await auth(request(app).post('/api/dashboard/realtime'));
    const history = await request(app).get('/api/dashboard/realtime/history?limit=5');
    assert.equal(history.body.data.total, 2);
    assert.equal(history.body.data.list[history.body.data.list.length - 1].time, post.body.data.time);
  });
});

describe('大模型代理（Key 不出服务端）', () => {
  // 起一个假的「上游大模型」服务，验证后端确实转发、且不会把 Key 回给浏览器
  let upstream;
  let baseUrl;
  let lastUpstreamBody;

  before(async () => {
    upstream = http.createServer((req, res) => {
      let raw = '';
      req.on('data', (c) => (raw += c));
      req.on('end', () => {
        lastUpstreamBody = JSON.parse(raw || '{}');
        const auth2 = req.headers.authorization;

        // 用特定模型名模拟「上游 Key 失效」：返回 401，验证 errorCode 归类
        if (lastUpstreamBody.model === 'trigger-401') {
          res.writeHead(401, { 'Content-Type': 'application/json' });
          return res.end(JSON.stringify({ error: { message: 'invalid api key' } }));
        }

        if (req.url === '/v1/chat/completions' && lastUpstreamBody.stream) {
          res.writeHead(200, { 'Content-Type': 'text/event-stream' });
          res.write('data: {"choices":[{"delta":{"content":"你好"}}]}\n\n');
          res.write('data: {"choices":[{"delta":{"content":"，世界"}}]}\n\n');
          res.write('data: [DONE]\n\n');
          return res.end();
        }

        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(
          JSON.stringify({
            choices: [
              {
                message: {
                  role: 'assistant',
                  content: `ok from upstream (auth=${auth2 ? 'present' : 'missing'})`,
                  tool_calls: [
                    { function: { name: 'render_chart', arguments: '{"type":"line"}' } }
                  ]
                }
              }
            ]
          })
        );
      });
    });
    await new Promise((resolve) => upstream.listen(0, '127.0.0.1', resolve));
    baseUrl = `http://127.0.0.1:${upstream.address().port}/v1`;
  });

  after(async () => {
    await new Promise((resolve) => upstream.close(resolve));
    delete process.env.LLM_API_KEY;
    delete process.env.LLM_BASE_URL;
  });

  it('未配置 Key 时 /api/chat/status 返回 available=false', async () => {
    delete process.env.LLM_API_KEY;
    const res = await request(app).get('/api/chat/status');
    assert.equal(res.status, 200);
    assert.equal(res.body.data.available, false);
    assert.equal(res.body.data.model, null);
  });

  it('未配置 Key 时 /api/chat 返回 503，不会去调上游', async () => {
    delete process.env.LLM_API_KEY;
    const res = await request(app)
      .post('/api/chat')
      .send({ messages: [{ role: 'user', content: 'hi' }] });
    assert.equal(res.status, 503);
    assert.equal(res.body.code, 503);
    // 错误码是前端「要不要给重试按钮」的分类依据，必须稳定返回
    assert.equal(res.body.errorCode, 'LLM_NOT_CONFIGURED');
  });

  it('messages 为空 / 结构不合法返回 400', async () => {
    process.env.LLM_API_KEY = 'sk-test-key-not-real';
    process.env.LLM_BASE_URL = baseUrl;

    const empty = await request(app).post('/api/chat').send({ messages: [] });
    assert.equal(empty.status, 400);
    assert.equal(empty.body.code, 400);

    const bad = await request(app)
      .post('/api/chat')
      .send({ messages: [{ role: 'hacker', content: 'x' }] });
    assert.equal(bad.status, 400);
  });

  it('配置了 Key：后端代发请求，响应里只有 content / toolArguments', async () => {
    process.env.LLM_API_KEY = 'sk-test-key-not-real';
    process.env.LLM_BASE_URL = baseUrl;
    process.env.LLM_MODEL = 'test-model';

    const status = await request(app).get('/api/chat/status');
    assert.equal(status.body.data.available, true);
    assert.equal(status.body.data.model, 'test-model');

    const res = await request(app)
      .post('/api/chat')
      .send({ messages: [{ role: 'user', content: '用折线图看 GDP' }] });
    assert.equal(res.status, 200);
    assert.equal(res.body.data.toolArguments, '{"type":"line"}');
    assert.match(res.body.data.content, /upstream/);

    // 上游收到了 Key（在请求头里），但响应体里绝不能出现它
    assert.equal(JSON.stringify(res.body).includes('sk-test-key-not-real'), false);
    // 模型名与 messages 确实透传给了上游
    assert.equal(lastUpstreamBody.model, 'test-model');
    assert.equal(lastUpstreamBody.messages[0].content, '用折线图看 GDP');
  });

  it('tools / toolChoice 会透传给上游', async () => {
    process.env.LLM_API_KEY = 'sk-test-key-not-real';
    process.env.LLM_BASE_URL = baseUrl;

    const res = await request(app)
      .post('/api/chat')
      .send({
        messages: [{ role: 'user', content: 'x' }],
        tools: [{ type: 'function', function: { name: 'render_chart', parameters: {} } }],
        toolChoice: { type: 'function', function: { name: 'render_chart' } }
      });
    assert.equal(res.status, 200);
    assert.equal(lastUpstreamBody.tools[0].function.name, 'render_chart');
    assert.equal(lastUpstreamBody.tool_choice.function.name, 'render_chart');
  });

  it('/api/chat/stream 以 SSE 原样转发', async () => {
    process.env.LLM_API_KEY = 'sk-test-key-not-real';
    process.env.LLM_BASE_URL = baseUrl;

    const res = await request(app)
      .post('/api/chat/stream')
      .send({ messages: [{ role: 'user', content: '你好' }] });
    assert.equal(res.status, 200);
    assert.match(res.headers['content-type'], /text\/event-stream/);
    assert.match(res.text, /你好/);
    assert.match(res.text, /\[DONE\]/);
    assert.equal(res.text.includes('sk-test-key-not-real'), false);
  });

  it('上游挂了返回 502，且不回带上游报错原文', async () => {
    process.env.LLM_API_KEY = 'sk-test-key-not-real';
    // 指向一个不监听的端口
    process.env.LLM_BASE_URL = 'http://127.0.0.1:1/v1';

    const res = await request(app)
      .post('/api/chat')
      .send({ messages: [{ role: 'user', content: 'hi' }] });
    assert.equal(res.status, 502);
    assert.equal(res.body.msg, '无法连接模型服务');
    assert.equal(res.body.errorCode, 'LLM_UPSTREAM');
  });

  it('上游 Key 失效（401）→ 502 但 errorCode=LLM_UNAUTHORIZED（前端据此不再给重试）', async () => {
    process.env.LLM_API_KEY = 'sk-test-key-not-real';
    process.env.LLM_BASE_URL = baseUrl;
    process.env.LLM_MODEL = 'trigger-401';

    const res = await request(app)
      .post('/api/chat')
      .send({ messages: [{ role: 'user', content: 'hi' }] });
    assert.equal(res.status, 502);
    assert.equal(res.body.errorCode, 'LLM_UNAUTHORIZED');
    // 上游原文（可能含账号/额度信息）不能透给浏览器
    assert.equal(JSON.stringify(res.body).includes('invalid api key'), false);

    delete process.env.LLM_MODEL;
  });

  it('流式接口未配置 Key 同样带 LLM_NOT_CONFIGURED', async () => {
    delete process.env.LLM_API_KEY;
    const res = await request(app)
      .post('/api/chat/stream')
      .send({ messages: [{ role: 'user', content: 'hi' }] });
    assert.equal(res.status, 503);
    assert.equal(res.body.errorCode, 'LLM_NOT_CONFIGURED');
  });
});
