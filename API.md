# API 接口文档

> 项目：AI 数据可视化大屏 + Node.js 后端
> 后端地址：`http://localhost:3000`
> 前端地址：`http://localhost:5173`（通过 Vite proxy 转发 `/api`）
> 更新时间：2026-12-24
>
> **可交互文档（Swagger UI）**：后端启动后访问 <http://localhost:3000/api-docs>，可在线试调所有接口；
> 机器可读的 OpenAPI 规范见 `docs/openapi.json`（由 `npm run docs:export` 生成，`server/openapi.js` 为唯一来源）。
> 本文档为面向阅读的说明版，新增/修改接口请同步更新 `server/openapi.js` 后执行 `npm run docs:export`。

---

## 目录

- [一、通用约定](#一通用约定)
- [二、基础接口](#二基础接口)
- [三、登录鉴权](#三登录鉴权)
- [四、大屏数据接口](#四大屏数据接口)
- [五、智能对话接口](#五智能对话接口)
- [六、地图数据接口](#六地图数据接口)
- [七、前端调用清单](#七前端调用清单)
- [八、错误码](#八错误码)
- [九、本地启动](#九本地启动)

---

## 一、通用约定

### 响应格式

所有 JSON 接口统一返回：

```json
{
  "code": 0,
  "msg": "success",
  "data": {}
}
```

| 字段 | 类型 | 说明 |
|---|---|---|
| code | number | `0` 成功；非 0 为异常，常见 `400` `401` `404` `429` `500` `502` `503` |
| msg | string | 提示信息 |
| data | any | 业务数据，失败时为 `null` |

### 鉴权方式

需要登录的接口，请求头携带：

```
Authorization: Bearer <token>
```

token 由 `POST /api/login` 返回，有效期 2 小时（见 `.env` 的 `JWT_EXPIRES`）。

**哪些接口需要登录**（其余全部匿名可读）：

- `GET /api/me`
- `POST /api/dashboard/realtime`（手工触发一次采集）
- `PUT /api/dashboard/map/districts/:name`

### 读写分离约定

**GET 一律只读**。`GET /api/dashboard/realtime` 不再顺手写库 —— 浏览器预取、爬虫、用户刷新都会发 GET，
写操作挂在 GET 上只会产生脏数据。实时点的写入只有两个来源：

1. 服务端定时采集器（`server/collector.js`，默认 3 秒一次，`COLLECTOR_INTERVAL_MS` 可调）
2. 需要登录的 `POST /api/dashboard/realtime`

### 时间格式

接口时间字段统一为 ISO 8601 UTC 字符串（如 `2026-12-24T08:25:13.933Z`）；
`realtime_log.time` 例外，存的是 `HH:mm:ss` 便于直接当图表 x 轴标签。

---

## 二、基础接口

### 1. 首页导航

```http
GET /
```

返回 HTML 页面，列出所有可用接口，便于人工测试。无需鉴权。

---

### 2. 健康检查

```http
GET /api/health
```

无需鉴权。

**响应**

```json
{
  "code": 0,
  "msg": "success",
  "data": {
    "status": "running",
    "time": "2026-12-24T08:25:13.933Z",
    "db": "sqlite"
  }
}
```

---

## 三、登录鉴权

### 3. 登录

```http
POST /api/login
Content-Type: application/json
```

**请求体**

```json
{
  "username": "admin",
  "password": "123456"
}
```

**成功响应**

```json
{
  "code": 0,
  "msg": "success",
  "data": {
    "token": "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9...",
    "username": "admin"
  }
}
```

**失败响应（HTTP 401）**

```json
{
  "code": 401,
  "msg": "账号或密码错误",
  "data": null
}
```

**说明**

- 密码使用 bcrypt 加密存储，不存明文
- 默认管理员账号由 `auth.js` 首次启动时自动创建：`admin / 123456`
- 单独限流：20 次 / 15 分钟

---

### 4. 查询当前用户

```http
GET /api/me
Authorization: Bearer <token>
```

**成功响应**

```json
{
  "code": 0,
  "msg": "success",
  "data": {
    "uid": 1,
    "username": "admin"
  }
}
```

**用途**：验证 token 是否有效，前端可作为「会话保持」探针。

---

## 四、大屏数据接口

> 前端 `src/api/dashboard.ts` 实际消费的接口，是前后端对接的核心。
> **这里没有「大屏配置表」**：六张图全部由明细表聚合现算，所以改一条明细，刷新页面图表就变。

### 5. 获取大屏总览数据

```http
GET /api/dashboard/overview
```

无需鉴权。

**响应 `data` 结构（对应前端 `DashboardData` 类型）**

```json
{
  "gdp": {
    "type": "line",
    "title": "GDP 趋势（亿元）",
    "xAxis": ["2019", "2020", "2021", "2022", "2023", "2024"],
    "series": [2138.9, 2276.1, 2440.6, 2577.4, 2659.9, 2742]
  },
  "industry": {
    "type": "pie",
    "title": "三次产业结构（增加值）",
    "data": [
      { "name": "第二产业", "value": 1297.8 },
      { "name": "第三产业", "value": 1207.3 },
      { "name": "第一产业", "value": 236.9 }
    ]
  },
  "region": {
    "type": "bar",
    "title": "区县 GDP 排行（亿元）",
    "xAxis": ["渝北", "涪陵", "九龙坡", "江津", "渝中", "万州", "永川", "长寿"],
    "series": [220, 152, 148, 128, 121, 118, 112, 105]
  },
  "population": {
    "type": "bar",
    "title": "常住人口排行（万人）",
    "xAxis": ["渝北", "开州", "万州", "沙坪坝", "江津", "合川"],
    "series": [220, 158, 156, 148, 138, 132]
  },
  "traffic": {
    "type": "line",
    "title": "分时交通运行指数（日均）",
    "xAxis": ["00:00", "01:00", "02:00", "..."],
    "series": [1.05, 1.02, 1.01, "..."]
  },
  "indicators": [
    { "label": "覆盖区县数", "value": 38, "unit": "个" },
    { "label": "区县 GDP 合计", "value": 2742, "unit": "亿元", "decimals": 1 },
    { "label": "常住人口合计", "value": 3216.5, "unit": "万人", "decimals": 1 },
    { "label": "平均发展指数", "value": 81.4, "decimals": 1 }
  ]
}
```

**每个字段是怎么算出来的（`server/dashboard.js`）**

| 图表键 | 类型 | 数据来源（SQL） |
|---|---|---|
| gdp | line | `gdp_record` 按 `year` 分组 `SUM(value)` |
| industry | pie | `district.industry`（JSON 数组）经 `json_each()` 展开后按产业名 `SUM` |
| region | bar | `district` 按 `gdp` 降序 `LIMIT 8`（x 轴用去掉「区/县/自治县」后缀的短名） |
| population | bar | `district` 按 `population` 降序 `LIMIT 6` |
| traffic | line | `traffic_record` 近 7 天按 `hour` 分组 `AVG(index_val)`，24 个整点 |
| indicators | 数组 | `COUNT(*)` / `SUM(gdp)` / `SUM(population)` / `AVG(index_val)` |

**说明**

- 输出结构仍沿用前端既有契约（`{ type, xAxis, series }`），所以前端图表组件与类型定义零改动
- 以前 `dashboard` 表存的是整份 ECharts 配置 JSON（`payload` 字段），后端不知道自己存的是「GDP」还是「交通」，
  也回答不了「新增一条记录图怎么变」；该表已彻底删除，`PUT /api/dashboard/overview` 也已移除（返回 404）

---

### 6. 获取最新实时数据点

```http
GET /api/dashboard/realtime
```

无需鉴权，**只读**（不写库）。

**响应**（已有采集样本时）

```json
{
  "code": 0,
  "msg": "success",
  "data": { "time": "08:23:11", "value": 2.29 }
}
```

**响应**（服务刚启动、采集器还没跑完第一轮）

```json
{ "code": 0, "msg": "success", "data": null }
```

**说明**

- 读取 `realtime_log` 中最新一条；前端轮询它做 ECharts `dataset` 增量更新
- 前端 1.5 秒轮询一次，服务端 3 秒采一个点，因此同一条样本会被读到两次 —— 前端按 `time` 去重
- 采样基线取 `traffic_record` 当前小时的分时均值再叠加小幅扰动，所以实时曲线和总览的分时曲线同源

---

### 7. 查询实时数据历史

```http
GET /api/dashboard/realtime/history?limit=20
```

无需鉴权。

| 参数 | 默认 | 上限 | 说明 |
|---|---|---|---|
| limit | 20 | 100 | 返回最近 N 条 |

**响应**

```json
{
  "code": 0,
  "msg": "success",
  "data": {
    "list": [
      { "time": "08:23:11", "value": 2.29 },
      { "time": "08:23:14", "value": 2.4 }
    ],
    "total": 2
  }
}
```

返回按时间正序排列（早 → 晚），便于直接画曲线。

---

### 8. 手动采集一个实时点

```http
POST /api/dashboard/realtime
Authorization: Bearer <token>
```

需要登录。无请求体。

**响应**

```json
{
  "code": 0,
  "msg": "success",
  "data": { "time": "08:23:17", "value": 2.4 }
}
```

**说明**

- 与定时采集器走同一个 `collectSample()`，写一条 `realtime_log` 后顺带清理超量历史
- 用于演示「登录后手动打点」和测试；日常大屏数据由服务端采集器产生
- 未登录返回 `401 {"code": 401, "msg": "未登录或缺少 token", "data": null}`

---

## 五、智能对话接口

> **大模型 Key 只在服务端**。早期版本前端用 `import.meta.env.VITE_LLM_API_KEY` 直连模型服务，
> 而 Vite 会把 `VITE_` 变量内联进打包产物 —— 任何人 F12 打开线上页面就能搜出 Key。
> 现在浏览器只跟自己的后端说话，Key 存在 `server/.env`，打包产物里 grep 不到任何 Key。

### 9. 查询服务端大模型状态

```http
GET /api/chat/status
```

无需鉴权。

**响应（已配置 Key）**

```json
{ "code": 0, "msg": "success", "data": { "available": true, "model": "deepseek-chat" } }
```

**响应（未配置 Key 或仍是占位符）**

```json
{ "code": 0, "msg": "success", "data": { "available": false, "model": null } }
```

**说明**：前端启动时探测一次；`available:false` 时「AI 出图」页自动回落内置 Mock 规则，不会报错。

---

### 10. 非流式对话（Function Calling）

```http
POST /api/chat
Content-Type: application/json
```

无需登录，但受限流保护（30 次 / 分钟）。

**请求体**

```json
{
  "messages": [
    { "role": "system", "content": "你是数据可视化助手……" },
    { "role": "user", "content": "画一个近六年 GDP 折线图" }
  ],
  "tools": [
    {
      "type": "function",
      "function": {
        "name": "render_chart",
        "description": "返回一份图表配置",
        "parameters": { "type": "object", "properties": { "type": { "type": "string" } }, "required": ["type"] }
      }
    }
  ],
  "toolChoice": { "type": "function", "function": { "name": "render_chart" } }
}
```

| 字段 | 必填 | 约束 | 说明 |
|---|---|---|---|
| messages | 是 | 1–30 条 | 每项 `{ role, content }`，`role` 只用 `system / user / assistant`，`content` ≤ 8000 字符 |
| tools | 否 | ≤ 5 个 | OpenAI 兼容的 function calling 结构，原样透传给上游 |
| toolChoice | 否 | — | 透传为上游 `tool_choice` |

> 未知字段会被 zod `.strict()` 拒绝（`400 存在不支持的字段`），避免把任意内容塞进上游请求体。

**成功响应**

```json
{
  "code": 0,
  "msg": "success",
  "data": {
    "content": "",
    "toolArguments": "{\"type\":\"line\",\"title\":\"GDP 趋势\"}"
  }
}
```

| 字段 | 说明 |
|---|---|
| content | 模型的文本回复（可能为空字符串） |
| toolArguments | 模型调用 `render_chart` 返回的参数（JSON 字符串），没调工具时为 `null` |

**错误响应**

| HTTP | 响应体 msg | 触发条件 |
|---|---|---|
| 400 | `messages 不能为空` 等 | zod 校验失败 |
| 503 | `服务端未配置大模型（请在后端 .env 设置 LLM_API_KEY）` | 没配 Key 或 Key 是占位符 |
| 502 | `模型服务返回异常，请稍后重试` | 上游返回非 2xx |
| 502 | `无法连接模型服务` | 连不上上游（断网 / baseUrl 写错） |
| 504 | `模型响应超时，请稍后重试` | 上游 30 秒未响应 |

**安全**：上游报错原文只打印在服务端日志（可能含账号 / 额度信息），不回传浏览器；响应体里也不会出现 Key。

---

### 11. 流式对话（SSE）

```http
POST /api/chat/stream
Content-Type: application/json
```

请求体只需 `messages`（结构与上一条相同）。

**响应**：`Content-Type: text/event-stream; charset=utf-8`，把上游 SSE 原样转发：

```
data: {"choices":[{"delta":{"content":"你"}}]}

data: {"choices":[{"delta":{"content":"好"}}]}

data: [DONE]
```

**说明**

- 额外带 `Cache-Control: no-cache, no-transform` 与 `X-Accel-Buffering: no`，避免反向代理把流攒成一整块
- 客户端断开（点「停止生成」）→ 服务端监听 `res` 的 `close` → 立刻 `reader.cancel()` 停止读上游，不再烧 token
  （注意不是监听 `req`：请求体被 body parser 读完后 `req` 就会触发 `close`）
- 前端用 `fetch` + `ReadableStream` 逐块读取，不用 `EventSource`（它不支持 POST 和请求体）
- 未配置 Key 时直接 `503`，非 2xx 响应由前端抛错并提示

---

## 六、地图数据接口

> 地图联动页数据源。**GeoJSON 接口不套 `{code,msg,data}`**，直接返回原生对象，因为 `echarts.registerMap` 需要原始格式。

### 12. 获取地图 GeoJSON

```http
GET /api/dashboard/map/geojson?name=chongqing
```

无需鉴权。

| 参数 | 默认 | 说明 |
|---|---|---|
| name | chongqing | 地图文件名，只允许字母数字、`_`、`-`，用于防路径穿越 |

**响应**：原生 GeoJSON（`Content-Type: application/json`），**不是统一响应格式**

```json
{
  "type": "FeatureCollection",
  "features": [
    {
      "type": "Feature",
      "properties": { "name": "万州区", "adcode": 500101 },
      "geometry": { "type": "Polygon", "coordinates": [[[...], ...]] }
    }
  ]
}
```

**实测数据**：重庆全域 38 个区县，约 162 KB

**响应头**：`Cache-Control: public, max-age=3600`（静态资源，允许浏览器缓存 1 小时）

**服务端优化**：文件读一次进内存缓存（`geoCache`），后续请求不读磁盘

**错误（HTTP 404）**

```json
{ "code": 404, "msg": "地图数据不存在：xxx", "data": null }
```

**数据来源**：`server/geojson/chongqing.json`（从 DataV.GeoAtlas 的 500000_full 固化而来）

---

### 13. 获取区县指标列表

```http
GET /api/dashboard/map/districts
```

无需鉴权。地图热力着色 + 右侧联动详情共用这一份数据。

**响应**

```json
{
  "code": 0,
  "msg": "success",
  "data": {
    "list": [
      {
        "name": "渝北区",
        "gdp": 220,
        "population": 220,
        "index": 90,
        "industry": [3, 52, 45]
      }
    ],
    "total": 38
  }
}
```

| 字段 | 类型 | 说明 |
|---|---|---|
| name | string | 区县名，**必须与 GeoJSON 的 `properties.name` 完全一致**（如「渝中区」不能写成「渝中」），否则热力值对不上 |
| gdp | number | GDP（亿元） |
| population | number | 常住人口（万人） |
| index | number | 综合发展指数 0-100 |
| industry | number[3] | 三次产业结构占比 `[一产, 二产, 三产]` |

**排序**：按 `gdp` 降序返回

**覆盖度**：`total` 为 **38**，与 `chongqing.json` 的 38 个 feature 一一对应（测试里有 `deepEqual` 断言把关，以后地图加了区县而库里没加会直接测试失败）

**存储映射**：数据库列名是 `index_val`（避开 SQLite 的 `index` 关键字），接口层映射回 `index` 输出

---

### 14. 修改单个区县指标

```http
PUT /api/dashboard/map/districts/:name
Authorization: Bearer <token>
Content-Type: application/json
```

**路径参数**：区县名，需 URL 编码（`渝中区` → `%E6%B8%9D%E4%B8%AD%E5%8C%BA`）

**请求体**（字段均可选，不传则保持原值；未知字段会被拒绝）

```json
{
  "gdp": 9999,
  "population": 57,
  "index": 100,
  "industry": [0, 20, 80]
}
```

**响应**

```json
{
  "code": 0,
  "msg": "success",
  "data": {
    "name": "渝中区",
    "gdp": 9999,
    "population": 57,
    "index": 100,
    "industry": [0, 20, 80]
  }
}
```

**实现**：`INSERT ... ON CONFLICT(name) DO UPDATE`（upsert），SQLite 原生支持

**联动**：事务里除了更新 `district`，还会顺手 upsert 该区县**当年的 `gdp_record`**，
所以改完以后不是只有地图变了 —— `GET /api/dashboard/overview` 的 `region` 排行和 `gdp` 趋势也会跟着变。
这条闭环是「聚合来的数据」最好的证明。

---

## 七、前端调用清单

### 调用本后端

| 前端文件 | 函数 / 位置 | 请求 |
|---|---|---|
| `src/api/dashboard.ts` | `fetchDashboardData()` | `GET /dashboard/overview` |
| `src/api/dashboard.ts` | `fetchRealtimePoint()` | `GET /dashboard/realtime` |
| `src/api/dashboard.ts` | `fetchDistricts()` | `GET /dashboard/map/districts` |
| `src/api/llm.ts` | `refreshLlmStatus()` | `GET /chat/status` |
| `src/api/llm.ts` | `generateChartConfig()` → `chatCompletion()` | `POST /chat`（Function Calling） |
| `src/api/llm.ts` | `chatStream()` | `POST /chat/stream`（原生 `fetch` + SSE） |
| `src/config/mapData.ts` | `CHONGQING_MAP.url` | `GET /dashboard/map/geojson`（原生 `fetch`，非 axios） |

- `VITE_API_BASE_URL=/api`
- 开发环境经 `vite.config.ts` 的 proxy 转发到 `http://localhost:3000`
- 除两处原生 `fetch`（GeoJSON 要原始对象、SSE 要逐块读）外，都走 `src/api/http.ts`，
  响应拦截器统一解包：`code === 0 || 200` 时直接返回 `data`
- **前端环境变量里没有任何大模型 Key**：只有 `VITE_USE_MOCK_LLM`（强制走 Mock 出图）和 `VITE_USE_MOCK`（整站 Mock）

### 不走接口的部分

| 功能 | 数据来源 |
|---|---|
| 图表图库示例 | `src/config/` 本地配置 |
| 大模型未配置时的出图 | `src/mock/llm.ts` 本地规则 |

**关于地图的双数据源设计**

`src/config/mapData.ts` 里 `CHONGQING_MAP.url` 按环境变量切换：

```ts
url: import.meta.env.VITE_USE_MOCK === 'false'
  ? `${import.meta.env.VITE_API_BASE_URL || '/api'}/dashboard/map/geojson`  // 走后端
  : `${import.meta.env.BASE_URL}geojson/chongqing.json`                     // 本地静态
```

- 本地联调（`.env.local` 有 `VITE_USE_MOCK=false`）→ 走后端接口
- GitHub Pages 线上（没有 `.env.local`）→ 自动回落 `public/geojson/` 静态文件，地图永不白屏
- 区县指标同理：`MapView.vue` 先用内置 `districtStats`（已补齐 38 条）渲染，`onMounted` 拉到接口数据后替换；接口挂掉时静默保留本地数据

---

## 八、错误码

| code | HTTP 状态 | 含义 | 处理建议 |
|---|---|---|---|
| 0 | 200 | 成功 | — |
| 1 | 200 | 业务失败（如区县不存在） | 读取 `msg` 提示用户 |
| 400 | 400 | 参数校验失败（zod）/ 请求体不是合法 JSON / 非法 id | 读取 `msg` 修正入参 |
| 401 | 401 | 未登录 / token 无效 / 账号密码错误 | 前端清除 token，跳登录 |
| 404 | 404 | 接口不存在（含已移除的 `/api/items`、`PUT /api/dashboard/overview`） | 检查请求路径 |
| 429 | 429 | 触发限流（全站 300 次/分；`/api/login` 20 次/15 分；`/api/chat` 30 次/分） | 稍后重试，前端已 toast「请求过于频繁」 |
| 500 | 500 | 服务端异常 / 数据库操作失败 | 查看后端控制台日志 |
| 502 | 502 | 大模型上游异常 / 无法连接 | 检查 `LLM_BASE_URL` 与网络 |
| 503 | 503 | 服务端未配置大模型 Key | 在 `server/.env` 填 `LLM_API_KEY` |
| 504 | 504 | 大模型响应超时 | 稍后重试 |

### 常见 401 场景

```json
{"code": 401, "msg": "未登录或缺少 token", "data": null}
{"code": 401, "msg": "token 无效或已过期", "data": null}
{"code": 401, "msg": "账号或密码错误", "data": null}
```

---

## 九、本地启动

### 数据库

SQLite 文件：`server/data.db`（首次启动自动生成）

| 表 | 用途 |
|---|---|
| users | 用户账号（bcrypt 密码） |
| district | 区县指标（地图热力 + 联动详情 + 总览排行），`industry` 存 JSON 数组，共 **38 条** |
| gdp_record | **明细表**：区县 × 年份的 GDP，`(district, year)` 唯一索引，38 × 6 年 = 228 行 |
| traffic_record | **明细表**：过去 7 天 × 24 小时的分时交通指数，168 行 |
| realtime_log | 实时数据点历史（服务端采集器写入） |

> 已删除的表：`items`（脚手架残留）、`dashboard`（存 ECharts 配置 JSON 的那个）。
> 旧库升级时会在启动阶段自动 `DROP TABLE IF EXISTS`，不需要手工删库。

首次启动会自动建表，并写入默认管理员、38 个区县指标、两组明细数据（seed 全部幂等，重启不会重复插）。

### 地图资源

`server/geojson/chongqing.json`（162 KB）——重庆全域 38 个区县的 GeoJSON。
来源为 DataV.GeoAtlas 的 500000_full，与前端 `web/public/geojson/chongqing.json` 内容一致，后端独存一份，读一次后缓存在内存。

### 启动后端

```powershell
cd D:\projects\smart-city-fullstack
npm run dev:server          # 等价于 cd server; node index.js
# ✅ Server running: http://localhost:3000
```

### 启动前端

```powershell
cd D:\projects\smart-city-fullstack
npm run dev:web             # 等价于 cd web; npm run dev
# ➜ Local: http://localhost:5173/
```

### 一键启动

```powershell
cd D:\projects\smart-city-fullstack
npm run dev
```

### 关键环境变量

`.env`（后端）

```ini
PORT=3000
JWT_SECRET=my-app-secret-change-me-in-production
JWT_EXPIRES=2h

# 大模型（可选，不填则前端自动走 Mock 出图）
LLM_BASE_URL=https://api.deepseek.com/v1
LLM_API_KEY=sk-你的真实Key
LLM_MODEL=deepseek-chat

# 实时采集器间隔（毫秒）
COLLECTOR_INTERVAL_MS=3000
```

`.env.local`（前端，本地联调专用，不提交 Git）

```ini
VITE_API_BASE_URL=/api
VITE_USE_MOCK=false
VITE_MOCK_SCENARIO=normal
# VITE_USE_MOCK_LLM=true   # 只有想强制用本地 Mock 出图时才设
```

### 快速冒烟测试

```powershell
# 健康检查
curl.exe -s http://localhost:3000/api/health

# 大屏总览（数据由 SQL 聚合而来）
curl.exe -s http://localhost:3000/api/dashboard/overview

# 实时点（只读）+ 历史（等几秒，条数会随采集器增加）
curl.exe -s http://localhost:3000/api/dashboard/realtime
curl.exe -s http://localhost:3000/api/dashboard/realtime/history?limit=5

# 大模型状态（没配 Key 时应为 available:false）
curl.exe -s http://localhost:3000/api/chat/status

# 登录取 token
curl.exe -s -X POST http://localhost:3000/api/login -H "Content-Type: application/json" -d '{\"username\":\"admin\",\"password\":\"123456\"}'

# 地图 GeoJSON（应返回 162 KB 左右的原生 GeoJSON）
curl.exe -s -o geo.json -w "HTTP %{http_code} | %{size_download} bytes\n" http://localhost:3000/api/dashboard/map/geojson

# 区县指标（应返回 38 条）
curl.exe -s http://localhost:3000/api/dashboard/map/districts

# 前端 proxy 链路验证（确认 5173 能转发到 3000）
curl.exe -s -o geo_proxy.json -w "HTTP %{http_code} | %{size_download} bytes\n" http://localhost:5173/api/dashboard/map/geojson
```

### 改数验证闭环

```powershell
# 1. 拿 token
$login = Invoke-RestMethod -Method Post -Uri "http://localhost:3000/api/login" `
  -ContentType "application/json" -Body '{"username":"admin","password":"123456"}'
$token = $login.data.token

# 2. 改渝中区 GDP（中文参数要 URL 编码）
$name = [System.Uri]::EscapeDataString("渝中区")
Invoke-RestMethod -Method Put -Uri "http://localhost:3000/api/dashboard/map/districts/$name" `
  -Headers @{ Authorization = "Bearer $token" } -ContentType "application/json" `
  -Body '{"gdp":9999,"index":100}'

# 3. 刷新 http://localhost:5173/#/map
#    → 图例上限变 9999，右侧详情 GDP 显示 9999
#    → 回到数据大屏：区县 GDP 排行第一变成渝中 9999，GDP 趋势最后一年同步增加

# 4. 改回来
Invoke-RestMethod -Method Put -Uri "http://localhost:3000/api/dashboard/map/districts/$name" `
  -Headers @{ Authorization = "Bearer $token" } -ContentType "application/json" `
  -Body '{"gdp":121,"index":92}'
```

---

## 附：技术实现要点

- **框架**：Node.js + Express 5
- **数据库**：Node 内置 `node:sqlite`（同步 API，无回调嵌套，无需编译原生模块）
- **数据建模**：明细表（`gdp_record` / `traffic_record`）+ 读时 SQL 聚合，不存「算好的图配置」
- **聚合手段**：`GROUP BY` / `SUM` / `AVG` / `COUNT`，结构占比用 SQLite 自带 `json_each()` 展开 JSON 数组
- **读写分离**：GET 全只读；写入来自服务端定时采集器或需登录的 POST
- **大模型**：服务端代理，Key 仅存 `server/.env`，支持透传 `tools` / `tool_choice` 与 SSE 流式转发
- **鉴权**：JWT（`jsonwebtoken`）+ bcrypt 密码哈希
- **安全**：所有 SQL 使用预编译语句（`?` 占位符），防注入；zod `.strict()` 拒绝未知字段
- **性能**：查询语句在启动时预编译复用；GeoJSON 走内存缓存 + `Cache-Control` 浏览器缓存
- **防御**：GeoJSON 的 `name` 参数做字符白名单过滤（`[A-Za-z0-9_-]`），防路径穿越
- **事务**：改区县指标时同时写 `district` 与当年 `gdp_record`，保证聚合结果一致
- **双数据源**：前端保留本地静态 GeoJSON + 内置 38 条区县数组作为兜底，后端不可用时页面不崩

---

*文档由联调过程生成，接口均已在本地实测通过。*
