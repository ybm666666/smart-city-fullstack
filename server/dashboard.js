const { stmts } = require('./db');

/**
 * 大屏总览：全部由明细表 + SQL 聚合算出来
 *
 * 早期版本是把一份 ECharts 配置 JSON 存进 dashboard.payload，后端根本不知道
 * 「GDP / 区县 / 产业」是什么，面试官问「新增一条业务记录，折线图怎么自动变」答不上来。
 * 现在每张图都有对应的明细表与聚合查询：
 *
 *   gdp        ← gdp_record       SUM(value)  GROUP BY year
 *   industry   ← district.industry json_each 展开后 SUM(gdp × 占比) GROUP BY 产业
 *   region     ← district         ORDER BY gdp DESC LIMIT 8
 *   population ← district         ORDER BY population DESC LIMIT 6
 *   traffic    ← traffic_record   AVG(index_val) GROUP BY hour
 *   indicators ← district         COUNT / SUM / AVG
 *
 * 对外仍然输出前端既有的 DashboardData 契约（{ type, xAxis, series } 等），
 * 所以前端图表组件与类型定义不用改。
 */

/** 区县名去掉后缀，图表 x 轴用短名（石柱土家族自治县 → 石柱） */
function shortName(name) {
  return String(name).replace(/(土家族苗族自治县|苗族土家族自治县|土家族自治县|自治县|区|县)$/, '');
}

/** 'HH:00' 形式的小时标签 */
function hourLabel(hour) {
  return `${String(hour).padStart(2, '0')}:00`;
}

/**
 * 组装大屏总览数据（DashboardData）
 * @returns {object} 与 web/src/types/index.ts 的 DashboardData 一致
 */
function buildOverview() {
  const gdpRows = stmts.gdpYearly.all();
  const industryRows = stmts.industryMix.all();
  const regionRows = stmts.regionTop.all(8);
  const populationRows = stmts.populationTop.all(6);
  const trafficRows = stmts.trafficHourly.all();
  const totals = stmts.districtTotals.get();

  return {
    gdp: {
      type: 'line',
      title: 'GDP 趋势（亿元）',
      xAxis: gdpRows.map((r) => String(r.year)),
      series: gdpRows.map((r) => r.value)
    },
    industry: {
      type: 'pie',
      title: '三次产业结构（增加值）',
      data: industryRows.map((r) => ({ name: r.name, value: r.value }))
    },
    region: {
      type: 'bar',
      title: '区县 GDP 排行（亿元）',
      xAxis: regionRows.map((r) => shortName(r.name)),
      series: regionRows.map((r) => r.value)
    },
    population: {
      type: 'bar',
      title: '常住人口排行（万人）',
      xAxis: populationRows.map((r) => shortName(r.name)),
      series: populationRows.map((r) => r.value)
    },
    traffic: {
      type: 'line',
      title: '分时交通运行指数（日均）',
      xAxis: trafficRows.map((r) => hourLabel(r.hour)),
      series: trafficRows.map((r) => r.value)
    },
    indicators: [
      { label: '覆盖区县数', value: totals.districts, unit: '个' },
      { label: '区县 GDP 合计', value: totals.gdp, unit: '亿元', decimals: 1 },
      { label: '常住人口合计', value: totals.population, unit: '万人', decimals: 1 },
      { label: '平均发展指数', value: totals.index_avg, decimals: 1 }
    ]
  };
}

module.exports = { buildOverview, shortName };
