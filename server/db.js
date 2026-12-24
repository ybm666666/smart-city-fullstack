// 用 Node 内置的 node:sqlite（DatabaseSync），不再依赖 better-sqlite3 这种原生模块：
// 不需要 node-gyp / Python / MSVC 编译，Windows 上 npm install 不会再因为编译失败而中断。
// 要求 Node >= 22.5（Node 22 里仍标记为 experimental，但不影响使用；Node 24+ 已转正）。
const { DatabaseSync } = require('node:sqlite');
const path = require('path');

// 数据库文件默认落在 server/data.db；测试可通过 DB_FILE 指向临时文件，互不干扰
const dbFile = process.env.DB_FILE || path.join(__dirname, 'data.db');
const db = new DatabaseSync(dbFile);

// 等价于 better-sqlite3 的 db.pragma('journal_mode = WAL')：DatabaseSync 没有 pragma 方法，直接 exec
db.exec('PRAGMA journal_mode = WAL;');

// 建表：记录表
db.exec(`
  CREATE TABLE IF NOT EXISTS items (
    id          INTEGER PRIMARY KEY AUTOINCREMENT,
    title       TEXT NOT NULL,
    content     TEXT DEFAULT '',
    status      TEXT DEFAULT 'doing',
    create_time TEXT NOT NULL,
    update_time TEXT NOT NULL
  );
`);

// 建表：用户表（给后面登录用）
db.exec(`
  CREATE TABLE IF NOT EXISTS users (
    id          INTEGER PRIMARY KEY AUTOINCREMENT,
    username    TEXT NOT NULL UNIQUE,
    password    TEXT NOT NULL,
    create_time TEXT NOT NULL
  );
`);

// 建表：大屏总览数据（图表配置存 JSON）
db.exec(`
  CREATE TABLE IF NOT EXISTS dashboard (
    id          INTEGER PRIMARY KEY AUTOINCREMENT,
    payload     TEXT NOT NULL,
    update_time TEXT NOT NULL
  );
`);

// 建表：大屏实时数据点
db.exec(`
  CREATE TABLE IF NOT EXISTS realtime_log (
    id          INTEGER PRIMARY KEY AUTOINCREMENT,
    time        TEXT NOT NULL,
    value       REAL NOT NULL,
    create_time TEXT NOT NULL
  );
`);

// 建表：区县指标（地图热力 + 联动详情）
db.exec(`
  CREATE TABLE IF NOT EXISTS district (
    id          INTEGER PRIMARY KEY AUTOINCREMENT,
    name        TEXT NOT NULL UNIQUE,
    gdp         REAL NOT NULL,
    population  REAL NOT NULL,
    index_val   REAL NOT NULL,
    industry    TEXT NOT NULL,
    update_time TEXT NOT NULL
  );
`);

// 索引：让高频查询走索引而不是全表扫描
// - items.create_time：按时间排序 / 筛选（后续分页、报表类查询常用）
// - items.status：按状态筛选
// - realtime_log.create_time：实时历史按时间查询
// - district.gdp：地图区县列表按 GDP 降序（district.name 已有 UNIQUE 约束，自带唯一索引）
db.exec(`
  CREATE INDEX IF NOT EXISTS idx_items_create_time ON items (create_time);
  CREATE INDEX IF NOT EXISTS idx_items_status ON items (status);
  CREATE INDEX IF NOT EXISTS idx_realtime_log_create_time ON realtime_log (create_time);
  CREATE INDEX IF NOT EXISTS idx_district_gdp ON district (gdp DESC);
`);

// 首次启动塞一条演示数据
const count = db.prepare('SELECT COUNT(*) AS n FROM items').get().n;
if (count === 0) {
  const now = new Date().toISOString();
  db.prepare(
    'INSERT INTO items (title, content, status, create_time, update_time) VALUES (?, ?, ?, ?, ?)'
  ).run('示例数据：第一条记录', '这是初始化生成的演示数据', 'doing', now, now);
}

// 首次启动塞一份大屏默认数据
const dashCount = db.prepare('SELECT COUNT(*) AS n FROM dashboard').get().n;
if (dashCount === 0) {
  const overview = {
    gdp: {
      type: 'line',
      xAxis: ['2019', '2020', '2021', '2022', '2023', '2024'],
      series: [2.36, 2.5, 2.78, 2.92, 3.01, 3.15],
    },
    industry: {
      type: 'pie',
      data: [
        { value: 42, name: '电子信息' },
        { value: 28, name: '汽车制造' },
        { value: 18, name: '智能装备' },
        { value: 12, name: '新材料' },
      ],
    },
    region: {
      type: 'bar',
      xAxis: ['渝北', '九龙坡', '渝中', '江北', '沙坪坝', '南岸', '巴南', '北碚'],
      series: [220, 148, 121, 96, 92, 78, 65, 52],
    },
    population: {
      type: 'bar',
      xAxis: ['渝中', '江北', '渝北', '沙坪坝', '九龙坡', '南岸'],
      series: [57, 92, 220, 148, 121, 96],
    },
    traffic: {
      type: 'line',
      xAxis: ['07:00', '09:00', '11:00', '13:00', '17:00', '19:00', '21:00'],
      series: [1.2, 2.8, 1.6, 1.1, 3.0, 2.4, 1.5],
    },
    indicators: [
      { label: '智慧城市覆盖率', value: 87.5, unit: '%', decimals: 1 },
      { label: 'IoT设备接入数', value: 128, unit: '万' },
      { label: '数据中心PUE', value: 1.25, decimals: 2 },
      { label: '5G基站数', value: 8.6, unit: '万', decimals: 1 },
    ],
  };
  db.prepare('INSERT INTO dashboard (payload, update_time) VALUES (?, ?)').run(
    JSON.stringify(overview),
    new Date().toISOString()
  );
}

// 首次启动塞一份区县指标数据（地图热力 + 联动详情）
const districtCount = db.prepare('SELECT COUNT(*) AS n FROM district').get().n;
if (districtCount === 0) {
  const rows = [
    ['渝中区', 121, 57, 92, [0, 20, 80]],
    ['江北区', 96, 92, 88, [1, 35, 64]],
    ['渝北区', 220, 220, 90, [3, 52, 45]],
    ['沙坪坝区', 92, 148, 85, [2, 40, 58]],
    ['九龙坡区', 148, 121, 83, [2, 45, 53]],
    ['南岸区', 78, 96, 80, [2, 42, 56]],
    ['北碚区', 65, 82, 76, [4, 55, 41]],
    ['巴南区', 90, 105, 74, [6, 58, 36]],
    ['大渡口区', 42, 35, 70, [1, 60, 39]],
  ];
  const now = new Date().toISOString();
  const insert = db.prepare(
    'INSERT INTO district (name, gdp, population, index_val, industry, update_time) VALUES (?, ?, ?, ?, ?, ?)'
  );
  for (const r of rows) insert.run(r[0], r[1], r[2], r[3], JSON.stringify(r[4]), now);
}

// 预编译语句，复用提升性能
const stmts = {
  listAll: db.prepare(`
    SELECT id, title, content, status, create_time, update_time
    FROM items ORDER BY id DESC LIMIT ? OFFSET ?
  `),
  listByKeyword: db.prepare(`
    SELECT id, title, content, status, create_time, update_time
    FROM items WHERE title LIKE ? ESCAPE '\\' ORDER BY id DESC LIMIT ? OFFSET ?
  `),
  countAll: db.prepare('SELECT COUNT(*) AS n FROM items'),
  countByKeyword: db.prepare(`SELECT COUNT(*) AS n FROM items WHERE title LIKE ? ESCAPE '\\'`),
  findById: db.prepare('SELECT * FROM items WHERE id = ?'),
  insert: db.prepare(`
    INSERT INTO items (title, content, status, create_time, update_time)
    VALUES (?, ?, ?, ?, ?)
  `),
  update: db.prepare(`
    UPDATE items SET title = ?, content = ?, status = ?, update_time = ?
    WHERE id = ?
  `),
  remove: db.prepare('DELETE FROM items WHERE id = ?'),

  // 大屏数据
  dashGet: db.prepare('SELECT payload, update_time FROM dashboard ORDER BY id DESC LIMIT 1'),
  dashReplace: db.prepare('DELETE FROM dashboard'),
  dashInsert: db.prepare('INSERT INTO dashboard (payload, update_time) VALUES (?, ?)'),
  rtInsert: db.prepare('INSERT INTO realtime_log (time, value, create_time) VALUES (?, ?, ?)'),
  rtLatest: db.prepare('SELECT time, value FROM realtime_log ORDER BY id DESC LIMIT ?'),
  // 实时点只保留最近 200 条，防止表无限增长（每次写入后调用）
  rtCleanup: db.prepare(`
    DELETE FROM realtime_log
    WHERE id NOT IN (SELECT id FROM realtime_log ORDER BY id DESC LIMIT 200)
  `),

  // 区县指标（地图）
  districtList: db.prepare(`
    SELECT name, gdp, population, index_val, industry
    FROM district ORDER BY gdp DESC
  `),
  districtFind: db.prepare('SELECT name, gdp, population, index_val, industry FROM district WHERE name = ?'),
  districtUpsert: db.prepare(`
    INSERT INTO district (name, gdp, population, index_val, industry, update_time)
    VALUES (?, ?, ?, ?, ?, ?)
    ON CONFLICT(name) DO UPDATE SET
      gdp = excluded.gdp,
      population = excluded.population,
      index_val = excluded.index_val,
      industry = excluded.industry,
      update_time = excluded.update_time
  `),
};

// node:sqlite 没有 better-sqlite3 的 db.transaction(fn)，这里补一个等价实现：
// 用法与原来一致 —— const run = transaction(() => { ... }); run();
// 出错自动回滚，避免「先删后插」中途失败把数据清空。
function transaction(fn) {
  return (...args) => {
    db.exec('BEGIN');
    try {
      const result = fn(...args);
      db.exec('COMMIT');
      return result;
    } catch (err) {
      db.exec('ROLLBACK');
      throw err;
    }
  };
}

module.exports = { db, stmts, transaction };
