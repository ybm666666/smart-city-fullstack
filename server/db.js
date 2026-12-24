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

// ---------- 建表 ----------

// 用户表
db.exec(`
  CREATE TABLE IF NOT EXISTS users (
    id          INTEGER PRIMARY KEY AUTOINCREMENT,
    username    TEXT NOT NULL UNIQUE,
    password    TEXT NOT NULL,
    create_time TEXT NOT NULL
  );
`);

// 区县指标（地图热力 + 联动详情，也是 region / population 两张图的唯一数据来源）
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

// 明细表：各区县逐年 GDP（region 排行 / gdp 折线都由它聚合而来）
// 一行 = 一个区县一年，绝不是「一个 ECharts 配置」
db.exec(`
  CREATE TABLE IF NOT EXISTS gdp_record (
    id          INTEGER PRIMARY KEY AUTOINCREMENT,
    district    TEXT NOT NULL,
    year        INTEGER NOT NULL,
    value       REAL NOT NULL,
    create_time TEXT NOT NULL
  );
`);

// 明细表：分时交通运行记录（traffic 折线 = 按小时 AVG 聚合；也是实时采集器的基线）
db.exec(`
  CREATE TABLE IF NOT EXISTS traffic_record (
    id          INTEGER PRIMARY KEY AUTOINCREMENT,
    stat_date   TEXT NOT NULL,
    hour        INTEGER NOT NULL,
    index_val   REAL NOT NULL,
    flow        REAL NOT NULL,
    create_time TEXT NOT NULL
  );
`);

// 实时采样点（由服务端采集器定时写入，客户端只读）
db.exec(`
  CREATE TABLE IF NOT EXISTS realtime_log (
    id          INTEGER PRIMARY KEY AUTOINCREMENT,
    time        TEXT NOT NULL,
    value       REAL NOT NULL,
    create_time TEXT NOT NULL
  );
`);

// 早期版本把整份 ECharts 配置塞进 dashboard.payload，后端不知道「GDP / 区县」是什么，
// 也就无法聚合、无法随业务数据变化。现已改成上面的明细表 + SQL 聚合，这张旧表不再使用。
db.exec(`
  DROP TABLE IF EXISTS dashboard;
`);

// 早期模板里的 items CRUD 与本项目业务（智慧大屏）无关，整表移除；
// 若库里还留着历史数据，先备份再执行 DROP 即可，这里只在表存在时删除。
db.exec(`
  DROP TABLE IF EXISTS items;
`);

// 索引：让高频查询走索引而不是全表扫描
// - gdp_record(year)：按年 GROUP BY 聚合
// - gdp_record(district, year)：唯一索引，供「改区县 GDP 时同步当年明细」的 upsert 使用
// - traffic_record(hour)：按小时取均值 / 取某小时基线
// - realtime_log(create_time)：实时历史按时间查询
// - district.gdp：地图区县列表按 GDP 降序（district.name 已有 UNIQUE 约束，自带唯一索引）
db.exec(`
  CREATE INDEX IF NOT EXISTS idx_gdp_record_year ON gdp_record (year);
  CREATE UNIQUE INDEX IF NOT EXISTS idx_gdp_record_district_year ON gdp_record (district, year);
  CREATE INDEX IF NOT EXISTS idx_traffic_record_hour ON traffic_record (hour);
  CREATE INDEX IF NOT EXISTS idx_realtime_log_create_time ON realtime_log (create_time);
  CREATE INDEX IF NOT EXISTS idx_district_gdp ON district (gdp DESC);
`);

// ---------- 演示数据（只在表为空 / 行缺失时写入，幂等） ----------

const now = () => new Date().toISOString();

// 重庆 38 个区县（名称与 geojson/chongqing.json 的 feature.name 完全一致）
// gdp 单位：亿元；population 单位：万人；index：综合发展指数 0-100；industry：三次产业结构占比
const DISTRICT_SEED = [
  ['万州区', 118, 156, 78, [8, 45, 47]],
  ['涪陵区', 152, 112, 81, [6, 55, 39]],
  ['渝中区', 121, 57, 92, [0, 20, 80]],
  ['大渡口区', 42, 35, 70, [1, 60, 39]],
  ['江北区', 96, 92, 88, [1, 35, 64]],
  ['沙坪坝区', 92, 148, 85, [2, 40, 58]],
  ['九龙坡区', 148, 121, 83, [2, 45, 53]],
  ['南岸区', 78, 96, 80, [2, 42, 56]],
  ['北碚区', 65, 82, 76, [4, 55, 41]],
  ['綦江区', 55, 88, 68, [10, 52, 38]],
  ['大足区', 62, 78, 69, [9, 54, 37]],
  ['渝北区', 220, 220, 90, [3, 52, 45]],
  ['巴南区', 90, 105, 74, [6, 58, 36]],
  ['黔江区', 38, 48, 66, [11, 50, 39]],
  ['长寿区', 105, 82, 77, [7, 60, 33]],
  ['江津区', 128, 138, 79, [8, 58, 34]],
  ['合川区', 88, 132, 72, [12, 50, 38]],
  ['永川区', 112, 114, 78, [7, 56, 37]],
  ['南川区', 48, 62, 68, [13, 48, 39]],
  ['璧山区', 75, 72, 75, [5, 62, 33]],
  ['铜梁区', 68, 82, 71, [10, 55, 35]],
  ['潼南区', 52, 88, 67, [14, 48, 38]],
  ['荣昌区', 66, 74, 72, [10, 56, 34]],
  ['开州区', 72, 158, 68, [15, 42, 43]],
  ['梁平区', 54, 92, 66, [14, 46, 40]],
  ['武隆区', 32, 40, 71, [16, 38, 46]],
  ['城口县', 22, 26, 58, [22, 34, 44]],
  ['丰都县', 42, 70, 62, [17, 42, 41]],
  ['垫江县', 48, 78, 63, [15, 45, 40]],
  ['忠县', 45, 76, 62, [18, 40, 42]],
  ['云阳县', 56, 130, 64, [17, 44, 39]],
  ['奉节县', 48, 106, 60, [21, 36, 43]],
  ['巫山县', 32, 62, 58, [22, 32, 46]],
  ['巫溪县', 22, 52, 55, [24, 30, 46]],
  ['石柱土家族自治县', 38, 54, 60, [20, 38, 42]],
  ['秀山土家族苗族自治县', 42, 64, 60, [20, 40, 40]],
  ['酉阳土家族苗族自治县', 36, 82, 56, [23, 32, 45]],
  ['彭水苗族土家族自治县', 34, 68, 57, [21, 36, 43]]
];

// 用 INSERT OR IGNORE：老库里已有的 9 条区县不被覆盖，缺的 29 条自动补齐（幂等）
{
  const insert = db.prepare(
    `INSERT OR IGNORE INTO district (name, gdp, population, index_val, industry, update_time)
     VALUES (?, ?, ?, ?, ?, ?)`
  );
  const t = now();
  for (const r of DISTRICT_SEED) insert.run(r[0], r[1], r[2], r[3], JSON.stringify(r[4]), t);
}

const YEARS = [2019, 2020, 2021, 2022, 2023, 2024];
// 逐年增长系数（相对 2024 年基准值）
const YEAR_FACTOR = [0.78, 0.83, 0.89, 0.94, 0.97, 1.0];

// 各区县逐年 GDP：一行 = 一个区县一年（38 × 6 = 228 行），gdp 折线由 SUM + GROUP BY year 聚合而来
if (db.prepare('SELECT COUNT(*) AS n FROM gdp_record').get().n === 0) {
  const insert = db.prepare(
    'INSERT INTO gdp_record (district, year, value, create_time) VALUES (?, ?, ?, ?)'
  );
  const t = now();
  for (const r of DISTRICT_SEED) {
    for (let i = 0; i < YEARS.length; i += 1) {
      insert.run(r[0], YEARS[i], Math.round(r[1] * YEAR_FACTOR[i] * 10) / 10, t);
    }
  }
}

// 分时交通记录：最近 7 天 × 24 小时（168 行）
// traffic 折线 = 按小时 AVG(index_val) 聚合；采集器的实时基线也取自这里
const HOUR_INDEX = [
  0.62, 0.55, 0.5, 0.5, 0.56, 0.78, 1.25, 1.98, 2.35, 1.86, 1.32, 1.24, 1.38, 1.22, 1.18, 1.26,
  1.52, 2.18, 2.46, 1.92, 1.44, 1.18, 0.94, 0.76
];
// 7 天的日波动系数（模拟工作日 / 周末差异）
const DAY_FACTOR = [0.97, 1.02, 1.0, 1.06, 1.01, 0.95, 0.99];

if (db.prepare('SELECT COUNT(*) AS n FROM traffic_record').get().n === 0) {
  const insert = db.prepare(
    'INSERT INTO traffic_record (stat_date, hour, index_val, flow, create_time) VALUES (?, ?, ?, ?, ?)'
  );
  const t = now();
  const base = new Date();
  for (let d = 0; d < DAY_FACTOR.length; d += 1) {
    const day = new Date(base.getTime() - (DAY_FACTOR.length - 1 - d) * 86400000);
    const statDate = `${day.getFullYear()}-${String(day.getMonth() + 1).padStart(2, '0')}-${String(
      day.getDate()
    ).padStart(2, '0')}`;
    for (let h = 0; h < 24; h += 1) {
      const indexVal = Math.round(HOUR_INDEX[h] * DAY_FACTOR[d] * 100) / 100;
      const flow = Math.round(HOUR_INDEX[h] * DAY_FACTOR[d] * 1.6 * 10) / 10; // 万辆/小时
      insert.run(statDate, h, indexVal, flow, t);
    }
  }
}

// ---------- 预编译语句，复用提升性能 ----------

const stmts = {
  // 地图 / 区县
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

  // ---- 聚合查询（大屏总览全部由 SQL 算出来，不再存一份 ECharts 配置）----

  // 逐年 GDP 合计：SUM + GROUP BY year
  gdpYearly: db.prepare(`
    SELECT year, ROUND(SUM(value), 1) AS value
    FROM gdp_record GROUP BY year ORDER BY year
  `),
  // 三次产业结构：把 district.industry（[一产,二产,三产] 占比）用 json_each 展开，
  // 再按 gdp × 占比 折算成增加值后 GROUP BY —— 改一个区县的 gdp 或结构占比，饼图自动变
  industryMix: db.prepare(`
    SELECT CASE CAST(je.key AS INTEGER)
             WHEN 0 THEN '第一产业'
             WHEN 1 THEN '第二产业'
             ELSE '第三产业'
           END AS name,
           ROUND(SUM(d.gdp * CAST(je.value AS REAL) / 100.0), 1) AS value
    FROM district d, json_each(d.industry) je
    GROUP BY je.key ORDER BY value DESC
  `),
  // 明细里的最新年份（改区县 GDP 时把当年明细一起改掉）
  gdpLatestYear: db.prepare('SELECT MAX(year) AS year FROM gdp_record'),
  // 改区县 GDP 时同步它当年的明细行（district + year 唯一，冲突则更新）
  gdpRecordUpsert: db.prepare(`
    INSERT INTO gdp_record (district, year, value, create_time)
    VALUES (?, ?, ?, ?)
    ON CONFLICT(district, year) DO UPDATE SET value = excluded.value
  `),
  // 区县 GDP 排行（bar）
  regionTop: db.prepare('SELECT name, gdp AS value FROM district ORDER BY gdp DESC LIMIT ?'),
  // 区县常住人口排行（bar）
  populationTop: db.prepare('SELECT name, population AS value FROM district ORDER BY population DESC LIMIT ?'),
  // 分时交通指数均值（line）：AVG + GROUP BY hour
  trafficHourly: db.prepare(`
    SELECT hour, ROUND(AVG(index_val), 2) AS value, ROUND(AVG(flow), 1) AS flow
    FROM traffic_record GROUP BY hour ORDER BY hour
  `),
  // 某个小时的指数均值：采集器的实时基线
  trafficHourAvg: db.prepare('SELECT ROUND(AVG(index_val), 2) AS avg FROM traffic_record WHERE hour = ?'),
  // 底部指标：整表统计
  districtTotals: db.prepare(`
    SELECT COUNT(*) AS districts,
           ROUND(SUM(gdp), 1) AS gdp,
           ROUND(SUM(population), 1) AS population,
           ROUND(AVG(index_val), 1) AS index_avg
    FROM district
  `),

  // ---- 实时采样 ----
  rtInsert: db.prepare('INSERT INTO realtime_log (time, value, create_time) VALUES (?, ?, ?)'),
  rtLatestOne: db.prepare('SELECT time, value FROM realtime_log ORDER BY id DESC LIMIT 1'),
  rtLatest: db.prepare('SELECT time, value FROM realtime_log ORDER BY id DESC LIMIT ?'),
  // 实时点只保留最近 200 条，防止表无限增长（每次写入后调用）
  rtCleanup: db.prepare(`
    DELETE FROM realtime_log
    WHERE id NOT IN (SELECT id FROM realtime_log ORDER BY id DESC LIMIT 200)
  `)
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
