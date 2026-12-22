/**
 * 后端接口测试（node:test + supertest）
 *
 * 用临时数据库文件（DB_FILE）隔离，跑测试不会污染 server/data.db。
 * 覆盖：健康检查 / 登录鉴权 / items CRUD / 大屏总览 / 实时数据 / 地图区县 / 参数校验 / 404。
 *
 * 运行：npm --workspace server run test
 */
const path = require('node:path');
const fs = require('node:fs');
const os = require('node:os');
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

  it('Swagger 文档可访问', async () => {
    const spec = await request(app).get('/api-docs.json');
    assert.equal(spec.status, 200);
    assert.equal(spec.body.openapi, '3.0.3');
    assert.ok(spec.body.paths['/api/login']);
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

describe('items CRUD', () => {
  let createdId = 0;

  it('未登录新增返回 401', async () => {
    const res = await request(app).post('/api/items').send({ title: 'x' });
    assert.equal(res.status, 401);
  });

  it('新增成功', async () => {
    const res = await auth(request(app).post('/api/items')).send({
      title: '接口测试记录',
      content: '来自 supertest',
      status: 'todo'
    });
    assert.equal(res.status, 200);
    assert.equal(res.body.data.title, '接口测试记录');
    assert.equal(res.body.data.status, 'todo');
    createdId = res.body.data.id;
    assert.ok(createdId > 0);
  });

  it('title 为空返回 400', async () => {
    const res = await auth(request(app).post('/api/items')).send({ title: '   ' });
    assert.equal(res.status, 400);
    assert.equal(res.body.code, 400);
  });

  it('status 非法返回 400', async () => {
    const res = await auth(request(app).post('/api/items')).send({ title: 'x', status: 'bogus' });
    assert.equal(res.status, 400);
  });

  it('列表分页 + 关键词查询', async () => {
    const all = await request(app).get('/api/items?page=1&pageSize=5');
    assert.equal(all.status, 200);
    assert.equal(all.body.data.pageSize, 5);
    assert.ok(all.body.data.total >= 2);

    const kw = await request(app).get('/api/items?keyword=' + encodeURIComponent('接口测试'));
    assert.equal(kw.status, 200);
    assert.ok(kw.body.data.list.some((it) => it.id === createdId));
    assert.equal(kw.body.data.total, 1);
  });

  it('关键词含 LIKE 通配符不会匹配全部', async () => {
    const res = await request(app).get('/api/items?keyword=%25');
    assert.equal(res.status, 200);
    // % 被转义为字面量，正常标题里不含 %，所以应当查不到
    assert.equal(res.body.data.total, 0);
  });

  it('编辑成功', async () => {
    const res = await auth(request(app).put(`/api/items/${createdId}`)).send({ title: '已修改' });
    assert.equal(res.status, 200);
    assert.equal(res.body.data.title, '已修改');
    assert.equal(res.body.data.status, 'todo'); // 未传的字段保留原值
  });

  it('编辑不存在的记录返回业务错误', async () => {
    const res = await auth(request(app).put('/api/items/999999')).send({ title: 'x' });
    assert.equal(res.body.code, 1);
    assert.match(res.body.msg, /不存在/);
  });

  it('非法 id 返回 400', async () => {
    const res = await auth(request(app).put('/api/items/abc')).send({ title: 'x' });
    assert.equal(res.status, 400);
  });

  it('删除成功', async () => {
    const res = await auth(request(app).delete(`/api/items/${createdId}`));
    assert.equal(res.status, 200);
    assert.equal(res.body.data.id, createdId);

    const again = await auth(request(app).delete(`/api/items/${createdId}`));
    assert.equal(again.body.code, 1);
  });
});

describe('大屏接口', () => {
  it('GET /api/dashboard/overview 返回 DashboardData 契约', async () => {
    const res = await request(app).get('/api/dashboard/overview');
    assert.equal(res.status, 200);
    for (const key of ['gdp', 'industry', 'region', 'population', 'traffic', 'indicators']) {
      assert.ok(key in res.body.data, `缺少字段 ${key}`);
    }
    assert.ok(Array.isArray(res.body.data.indicators));
  });

  it('PUT /api/dashboard/overview 未登录返回 401', async () => {
    const res = await request(app).put('/api/dashboard/overview').send({});
    assert.equal(res.status, 401);
  });

  it('PUT /api/dashboard/overview 结构不合法返回 400', async () => {
    const res = await auth(request(app).put('/api/dashboard/overview')).send({ gdp: 'bad' });
    assert.equal(res.status, 400);
    assert.equal(res.body.code, 400);
  });

  it('PUT /api/dashboard/overview 写入后能读回（同事务替换）', async () => {
    const before = await request(app).get('/api/dashboard/overview');
    const payload = before.body.data;
    payload.indicators = [{ label: '测试指标', value: 1, unit: '%' }];

    const put = await auth(request(app).put('/api/dashboard/overview')).send(payload);
    assert.equal(put.status, 200);
    assert.equal(put.body.data.updated, true);

    const after = await request(app).get('/api/dashboard/overview');
    assert.equal(after.body.data.indicators[0].label, '测试指标');
  });

  it('GET /api/dashboard/realtime 生成数据点并落库', async () => {
    const res = await request(app).get('/api/dashboard/realtime');
    assert.equal(res.status, 200);
    assert.match(res.body.data.time, /^\d{2}:\d{2}:\d{2}$/);
    assert.equal(typeof res.body.data.value, 'number');

    const history = await request(app).get('/api/dashboard/realtime/history?limit=5');
    assert.equal(history.status, 200);
    assert.ok(history.body.data.list.length >= 1);
    assert.ok(history.body.data.list.length <= 5);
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

  it('GET districts 返回区县列表（按 GDP 降序）', async () => {
    const res = await request(app).get('/api/dashboard/map/districts');
    assert.equal(res.status, 200);
    assert.ok(res.body.data.list.length >= 9);
    const gdps = res.body.data.list.map((d) => d.gdp);
    assert.deepEqual(gdps, [...gdps].sort((a, b) => b - a));
    assert.ok(Array.isArray(res.body.data.list[0].industry));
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
