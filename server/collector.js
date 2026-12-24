const { stmts } = require('./db');

/**
 * 实时采集器（服务端定时任务）
 *
 * 为什么不在接口里造数：早期版本是 `GET /api/dashboard/realtime` 每次被访问就
 * 用「正弦波 + 随机数」编一个点再 INSERT 进库。GET 是安全方法（浏览器预取、爬虫、
 * 多开几个大屏终端都会触发），既会产生脏数据，又让「实时」变成了前端轮询驱动。
 *
 * 现在拆成两条腿：
 *   - 写入：本文件每 COLLECTOR_INTERVAL_MS（默认 3000ms）采一次样，由 index.js 启动；
 *          也能通过 `POST /api/dashboard/realtime`（需登录）手动触发一次。
 *   - 读取：`GET /api/dashboard/realtime` 只读最新一条，不再写库。
 *
 * 采样基线取自 `traffic_record` 里「当前小时」的真实均值（SQL AVG），再加小幅扰动。
 * 没有外部交通数据源时这是演示用的模拟采集；接真实数据只需把 collectSample 里的
 * value 换成实际读数，表结构与接口都不用动。
 */

const pad = (n) => String(n).padStart(2, '0');

/** 采集并落库一个实时点 */
function collectSample() {
  const d = new Date();
  const time = `${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}`;

  const hourRow = stmts.trafficHourAvg.get(d.getHours());
  const baseline = hourRow && typeof hourRow.avg === 'number' ? hourRow.avg : 1.2;
  // 在小时均值附近小幅波动（±0.1）
  const value = Math.round((baseline + (Math.random() - 0.5) * 0.2) * 100) / 100;

  stmts.rtInsert.run(time, value, new Date().toISOString());
  stmts.rtCleanup.run(); // 只保留最近 200 个点，防止表无限增长

  return { time, value };
}

let timer = null;

/**
 * 启动定时采集
 * @param {number} [intervalMs] 采集间隔，默认取 COLLECTOR_INTERVAL_MS 或 3000ms
 */
function startCollector(intervalMs) {
  if (timer) return timer;
  const ms = Number(intervalMs ?? process.env.COLLECTOR_INTERVAL_MS) || 3000;

  // 启动先采一个点，打开大屏就有数据，不用等第一个间隔
  try {
    collectSample();
  } catch (e) {
    console.error('[collector] 首次采样失败', e);
  }

  timer = setInterval(() => {
    try {
      collectSample();
    } catch (e) {
      console.error('[collector] 采样失败', e);
    }
  }, ms);
  // 不让采集定时器拖住进程退出（Ctrl+C / 测试退出）
  if (typeof timer.unref === 'function') timer.unref();
  return timer;
}

function stopCollector() {
  if (timer) {
    clearInterval(timer);
    timer = null;
  }
}

module.exports = { collectSample, startCollector, stopCollector };
