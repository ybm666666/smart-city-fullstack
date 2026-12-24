/**
 * Day6：地图数据配置中心
 *
 * - CHONGQING_MAP：地图元信息（mapName + GeoJSON 地址）
 * - districtStats：区县指标数据，供地图热力渲染与联动详情使用。
 *
 * Day12-hotfix：GeoJSON 改为**本地内置**，不再依赖阿里云 DataV 外链。
 *
 * 背景：原先直接请求 `https://geo.datav.aliyun.com/...`，本地开发可用，
 * 但部署到 GitHub Pages 后该域名返回 403（外链被拒 / 跨域限制），
 * 地图页直接白屏。因为这份 GeoJSON 是**静态且不变**的，
 * 放在 public/ 下随站点一起发布最稳：
 *   - 不受第三方限流、跨域、可访问性变化影响
 *   - 同源请求，无 CORS 问题
 *   - 走静态资源缓存，二次访问几乎零成本
 *
 * 路径用 `import.meta.env.BASE_URL` 拼接：GitHub Pages 部署在
 * `/smart-city-dashboard/` 子路径下（见 vite.config.ts 的 base），
 * 硬编码 `/geojson/...` 会 404。
 * 数据来自 DataV.GeoAtlas 的 500000_full（重庆，含下辖全部区县），
 * 已固化到 public/geojson/chongqing.json。
 */

export interface DistrictStat {
  name: string
  /** GDP（亿元） */
  gdp: number
  /** 常住人口（万人） */
  population: number
  /** 综合发展指数（0-100） */
  index: number
  /** 三次产业结构占比 [一产, 二产, 三产] */
  industry: [number, number, number]
}

export const CHONGQING_MAP = {
  name: 'chongqing',
  // 有后端时走接口（后端返回原生 GeoJSON，useMap 的 fetch 可直接消费）
  // 无后端（GitHub Pages 线上 / Mock 模式）回落本地静态资源，保证永不白屏
  url:
    import.meta.env.VITE_USE_MOCK === 'false'
      ? `${import.meta.env.VITE_API_BASE_URL || '/api'}/dashboard/map/geojson`
      : `${import.meta.env.BASE_URL}geojson/chongqing.json`
} as const

// 重庆 38 个区县（名称与 GeoJSON 的 feature.name 一一对齐，如「渝中区」）
// 与后端 server/db.js 的 DISTRICT_SEED 保持一致：Mock 模式 / 线上静态站点也拿得到全量数据，
// 不会出现「地图上 29 个区县是空白」的情况。
export const districtStats: DistrictStat[] = [
  { name: '万州区', gdp: 118, population: 156, index: 78, industry: [8, 45, 47] },
  { name: '涪陵区', gdp: 152, population: 112, index: 81, industry: [6, 55, 39] },
  { name: '渝中区', gdp: 121, population: 57, index: 92, industry: [0, 20, 80] },
  { name: '大渡口区', gdp: 42, population: 35, index: 70, industry: [1, 60, 39] },
  { name: '江北区', gdp: 96, population: 92, index: 88, industry: [1, 35, 64] },
  { name: '沙坪坝区', gdp: 92, population: 148, index: 85, industry: [2, 40, 58] },
  { name: '九龙坡区', gdp: 148, population: 121, index: 83, industry: [2, 45, 53] },
  { name: '南岸区', gdp: 78, population: 96, index: 80, industry: [2, 42, 56] },
  { name: '北碚区', gdp: 65, population: 82, index: 76, industry: [4, 55, 41] },
  { name: '綦江区', gdp: 55, population: 88, index: 68, industry: [10, 52, 38] },
  { name: '大足区', gdp: 62, population: 78, index: 69, industry: [9, 54, 37] },
  { name: '渝北区', gdp: 220, population: 220, index: 90, industry: [3, 52, 45] },
  { name: '巴南区', gdp: 90, population: 105, index: 74, industry: [6, 58, 36] },
  { name: '黔江区', gdp: 38, population: 48, index: 66, industry: [11, 50, 39] },
  { name: '长寿区', gdp: 105, population: 82, index: 77, industry: [7, 60, 33] },
  { name: '江津区', gdp: 128, population: 138, index: 79, industry: [8, 58, 34] },
  { name: '合川区', gdp: 88, population: 132, index: 72, industry: [12, 50, 38] },
  { name: '永川区', gdp: 112, population: 114, index: 78, industry: [7, 56, 37] },
  { name: '南川区', gdp: 48, population: 62, index: 68, industry: [13, 48, 39] },
  { name: '璧山区', gdp: 75, population: 72, index: 75, industry: [5, 62, 33] },
  { name: '铜梁区', gdp: 68, population: 82, index: 71, industry: [10, 55, 35] },
  { name: '潼南区', gdp: 52, population: 88, index: 67, industry: [14, 48, 38] },
  { name: '荣昌区', gdp: 66, population: 74, index: 72, industry: [10, 56, 34] },
  { name: '开州区', gdp: 72, population: 158, index: 68, industry: [15, 42, 43] },
  { name: '梁平区', gdp: 54, population: 92, index: 66, industry: [14, 46, 40] },
  { name: '武隆区', gdp: 32, population: 40, index: 71, industry: [16, 38, 46] },
  { name: '城口县', gdp: 22, population: 26, index: 58, industry: [22, 34, 44] },
  { name: '丰都县', gdp: 42, population: 70, index: 62, industry: [17, 42, 41] },
  { name: '垫江县', gdp: 48, population: 78, index: 63, industry: [15, 45, 40] },
  { name: '忠县', gdp: 45, population: 76, index: 62, industry: [18, 40, 42] },
  { name: '云阳县', gdp: 56, population: 130, index: 64, industry: [17, 44, 39] },
  { name: '奉节县', gdp: 48, population: 106, index: 60, industry: [21, 36, 43] },
  { name: '巫山县', gdp: 32, population: 62, index: 58, industry: [22, 32, 46] },
  { name: '巫溪县', gdp: 22, population: 52, index: 55, industry: [24, 30, 46] },
  { name: '石柱土家族自治县', gdp: 38, population: 54, index: 60, industry: [20, 38, 42] },
  { name: '秀山土家族苗族自治县', gdp: 42, population: 64, index: 60, industry: [20, 40, 40] },
  { name: '酉阳土家族苗族自治县', gdp: 36, population: 82, index: 56, industry: [23, 32, 45] },
  { name: '彭水苗族土家族自治县', gdp: 34, population: 68, index: 57, industry: [21, 36, 43] }
]
