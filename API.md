# API 接口文档

> 项目：AI 数据可视化大屏 + Node.js 后端
> 后端地址：`http://localhost:3000`
> 前端地址：`http://localhost:5173`（通过 Vite proxy 转发 `/api`）
> 更新时间：2026-11-24
>
> **可交互文档（Swagger UI）**：后端启动后访问 <http://localhost:3000/api-docs>，可在线试调所有接口；
> 机器可读的 OpenAPI 规范见 `docs/openapi.json`（由 `npm run docs:export` 生成，`server/openapi.js` 为唯一来源）。
> 本文档为面向阅读的说明版，新增/修改接口请同步更新 `server/openapi.js` 后执行 `npm run docs:export`。

---

## 目录

- [一、通用约定](#一通用约定)
- [二、基础接口](#二基础接口)
- [三、登录鉴权](#三登录鉴权)
- [四、通用 CRUD 示例](#四通用-crud-示例)
- [五、大屏数据接口](#五大屏数据接口)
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
| code | number | `0` 成功；非 0 为异常，常见 `401` `404` `500` |
| msg | string | 提示信息 |
| data | any | 业务数据，失败时为 `null` |

### 鉴权方式

需要登录的接口，请求头携带：

```
Authorization: Bearer <token>
```

token 由 `POST /api/login` 返回，有效期 2 小时（见 `.env` 的 `JWT_EXPIRES`）。

### 时间格式

统一使用 ISO 8601 UTC 字符串，例如：

```
2026-11-24T07:31:02.808Z
```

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
    "time": "2026-11-24T08:25:13.933Z",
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

## 四、通用 CRUD 示例

> 这组接口用于演示标准增删改查，非大屏核心业务，可按需删除。

### 5. 列表查询

```http
GET /api/items?page=1&pageSize=10&keyword=关键字
```

无需鉴权。

| 参数 | 类型 | 默认 | 说明 |
|---|---|---|---|
| page | number | 1 | 页码，从 1 开始 |
| pageSize | number | 10 | 每页条数，上限 100 |
| keyword | string | 空 | 按 title 模糊搜索 |

**响应**

```json
{
  "code": 0,
  "msg": "success",
  "data": {
    "list": [
      {
        "id": 3,
        "title": "带token新增",
        "content": "鉴权通过",
        "status": "done",
        "create_time": "2026-11-24T07:37:55.487Z",
        "update_time": "2026-11-24T07:37:55.487Z"
      }
    ],
    "total": 3,
    "page": 1,
    "pageSize": 10
  }
}
```

---

### 6. 新增

```http
POST /api/items
Authorization: Bearer <token>
Content-Type: application/json
```

**请求体**

```json
{
  "title": "新记录",
  "content": "内容可选",
  "status": "doing"
}
```

`title` 必填，`status` 默认 `doing`。

**响应**：返回完整的新记录对象（含自增 `id`）。

---

### 7. 编辑

```http
PUT /api/items/:id
Authorization: Bearer <token>
Content-Type: application/json
```

**请求体**（字段可选，未传则保持原值）

```json
{
  "title": "改后的标题",
  "status": "done"
}
```

**响应**：返回更新后的完整记录。

---

### 8. 删除

```http
DELETE /api/items/:id
Authorization: Bearer <token>
```

**响应**

```json
{
  "code": 0,
  "msg": "success",
  "data": { "id": 3 }
}
```

---

## 五、大屏数据接口

> 前端 `src/api/dashboard.ts` 实际消费的接口，是前后端对接的核心。

### 9. 获取大屏总览数据

```http
GET /api/dashboard/overview
```

无需鉴权。

**响应 `data` 结构（对应前端 `DashboardData` 类型）**

```json
{
  "gdp": {
    "type": "line",
    "xAxis": ["2019", "2020", "2021", "2022", "2023", "2024"],
    "series": [2.36, 2.5, 2.78, 2.92, 3.01, 3.15]
  },
  "industry": {
    "type": "pie",
    "data": [
      { "value": 42, "name": "电子信息" },
      { "value": 28, "name": "汽车制造" },
      { "value": 18, "name": "智能装备" },
      { "value": 12, "name": "新材料" }
    ]
  },
  "region": {
    "type": "bar",
    "xAxis": ["渝北", "九龙坡", "渝中", "江北", "沙坪坝", "南岸", "巴南", "北碚"],
    "series": [220, 148, 121, 96, 92, 78, 65, 52]
  },
  "population": {
    "type": "bar",
    "xAxis": ["渝中", "江北", "渝北", "沙坪坝", "九龙坡", "南岸"],
    "series": [57, 92, 220, 148, 121, 96]
  },
  "traffic": {
    "type": "line",
    "xAxis": ["07:00", "09:00", "11:00", "13:00", "17:00", "19:00", "21:00"],
    "series": [1.2, 2.8, 1.6, 1.1, 3.0, 2.4, 1.5]
  },
  "indicators": [
    { "label": "智慧城市覆盖率", "value": 87.5, "unit": "%", "decimals": 1 },
    { "label": "IoT设备接入数", "value": 128, "unit": "万" },
    { "label": "数据中心PUE", "value": 1.25, "decimals": 2 },
    { "label": "5G基站数", "value": 8.6, "unit": "万", "decimals": 1 }
  ]
}
```

**字段说明**

| 图表键 | 类型 | 用途 |
|---|---|---|
| gdp | line | 左上：GDP 增长趋势 |
| industry | pie | 左下：产业结构分布 |
| region | bar | 中栏：区县数据总览 |
| population | bar | 右上：常住人口统计 |
| traffic | line | 右中：交通运行指数 |
| indicators | 数组 | 底部指标卡片 |

---

### 10. 更新大屏总览数据

```http
PUT /api/dashboard/overview
Authorization: Bearer <token>
Content-Type: application/json
```

**请求体**：结构与上面响应 `data` 完全一致（整份替换）。

**响应**

```json
{
  "code": 0,
  "msg": "success",
  "data": { "updated": true }
}
```

**实现说明**：先清空 `dashboard` 表再插入新 JSON，保证只保留最新一份配置。

---

### 11. 获取实时数据点

```http
GET /api/dashboard/realtime
```

无需鉴权。

**响应**

```json
{
  "code": 0,
  "msg": "success",
  "data": {
    "time": "16:25:19",
    "value": 67.8
  }
}
```

**说明**

- 每次请求生成一个新点，采用「正弦波 + 随机扰动」模拟真实波动
- 每个点都会写入 `realtime_log` 表，可查历史
- 前端用它演示 ECharts `dataset` 增量更新

---

### 12. 查询实时数据历史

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
      { "time": "16:25:19", "value": 67.8 }
    ],
    "total": 1
  }
}
```

返回按时间正序排列（早 → 晚），便于直接画曲线。

---

## 六、地图数据接口

> 地图联动页数据源。**GeoJSON 接口不套 `{code,msg,data}`**，直接返回原生对象，因为 `echarts.registerMap` 需要原始格式。

### 13. 获取地图 GeoJSON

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

**数据来源**：`server\geojson\chongqing.json`（从 DataV.GeoAtlas 的 500000_full 固化而来）

---

### 14. 获取区县指标列表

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
    "total": 9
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

**存储映射**：数据库列名是 `index_val`（避开 SQLite 的 `index` 关键字），接口层映射回 `index` 输出

---

### 15. 修改单个区县指标

```http
PUT /api/dashboard/map/districts/:name
Authorization: Bearer <token>
Content-Type: application/json
```

**路径参数**：区县名，需 URL 编码（`渝中区` → `%E6%B8%9D%E4%B8%AD%E5%8C%BA`）

**请求体**（字段均可选，不传则保持原值）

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

**用途**：演示「后台改数 → 前端地图热力实时变化」，面试时可直接演示这个闭环

---

## 七、前端调用清单

### 调用本后端（4 个）

| 前端文件 | 函数 / 位置 | 请求 |
|---|---|---|
| `src/api/dashboard.ts` | `fetchDashboardData()` | `GET /dashboard/overview` |
| `src/api/dashboard.ts` | `fetchRealtimePoint()` | `GET /dashboard/realtime` |
| `src/api/dashboard.ts` | `fetchDistricts()` | `GET /dashboard/map/districts` |
| `src/config/mapData.ts` | `CHONGQING_MAP.url` | `GET /dashboard/map/geojson`（原生 `fetch`，非 axios） |

- `VITE_API_BASE_URL=/api`
- 开发环境经 `vite.config.ts` 的 proxy 转发到 `http://localhost:3000`
- 前三个走 `src/api/http.ts`，响应拦截器统一解包：`code === 0 || 200` 时直接返回 `data`
- **第四个例外**：GeoJSON 用 `src/hooks/useMap.ts` 的原生 `fetch`，因为要拿原始对象交给 `echarts.registerMap`，不能经过 axios 的 `{code,msg,data}` 解包

### 调用外部大模型（2 个，不走本后端）

| 前端文件 | 行号 | 请求 |
|---|---|---|
| `src/api/llm.ts` | 21 | `POST {VITE_LLM_BASE_URL}/chat/completions`（非流式，Function Calling） |
| `src/api/llm.ts` | 188 | `POST {VITE_LLM_BASE_URL}/chat/completions`（`stream: true`，SSE） |

当前 `.env.local` 中 `VITE_USE_MOCK_LLM=true`，走 `src/mock/llm.ts` 本地规则，不发外部请求。

### 不走接口的部分

| 功能 | 数据来源 |
|---|---|
| 图表图库示例 | `src/config/` 本地配置 |

**关于地图的双数据源设计**

`src/config/mapData.ts` 里 `CHONGQING_MAP.url` 按环境变量切换：

```ts
url: import.meta.env.VITE_USE_MOCK === 'false'
  ? `${import.meta.env.VITE_API_BASE_URL || '/api'}/dashboard/map/geojson`  // 走后端
  : `${import.meta.env.BASE_URL}geojson/chongqing.json`                     // 本地静态
```

- 本地联调（`.env.local` 有 `VITE_USE_MOCK=false`）→ 走后端接口
- GitHub Pages 线上（没有 `.env.local`）→ 自动回落 `public/geojson/` 静态文件，地图永不白屏
- 区县指标同理：`MapView.vue` 先用内置 `districtStats` 渲染，`onMounted` 拉到接口数据后替换；接口挂掉时静默保留本地数据

---

## 八、错误码

| code | HTTP 状态 | 含义 | 处理建议 |
|---|---|---|---|
| 0 | 200 | 成功 | — |
| 1 | 200 | 业务失败（参数校验不通过） | 读取 `msg` 提示用户 |
| 400 | 400 | 参数校验失败（zod）/ 请求体不是合法 JSON / id 非正整数 | 读取 `msg` 修正入参（如 `pageSize 不能超过 100`） |
| 401 | 401 | 未登录 / token 无效 / 账号密码错误 | 前端清除 token，跳登录 |
| 404 | 404 | 接口不存在 | 检查请求路径 |
| 429 | 429 | 触发限流（全站 300 次/分；`/api/login` 20 次/15 分） | 稍后重试，前端已 toast「请求过于频繁」 |
| 500 | 500 | 服务端异常 / 数据库操作失败 | 查看后端控制台日志 |

### 常见 401 场景

```json
{"code": 401, "msg": "未登录或缺少 token", "data": null}
{"code": 401, "msg": "token 无效或已过期", "data": null}
{"code": 401, "msg": "账号或密码错误", "data": null}
```

---

## 九、本地启动

### 数据库

SQLite 文件：`server\data.db`（首次启动自动生成）

| 表 | 用途 |
|---|---|
| users | 用户账号（bcrypt 密码） |
| items | 通用 CRUD 演示数据 |
| dashboard | 大屏总览配置（JSON 存 `payload` 字段） |
| district | 区县指标（地图热力 + 联动详情），`industry` 存 JSON 数组 |
| realtime_log | 实时数据点历史 |

首次启动会自动建表，并写入默认管理员、示例记录、默认大屏数据、9 个区县指标。

### 地图资源

`server\geojson\chongqing.json`（162 KB）——重庆全域 38 个区县的 GeoJSON。
来源为 DataV.GeoAtlas 的 500000_full，与前端 `web\public\geojson\chongqing.json` 内容一致，后端独存一份，读一次后缓存在内存。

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
```

`.env.local`（前端，本地联调专用，不提交 Git）

```ini
VITE_API_BASE_URL=/api
VITE_USE_MOCK=false
VITE_MOCK_SCENARIO=normal
VITE_USE_MOCK_LLM=true
```

### 快速冒烟测试

```powershell
# 健康检查
curl.exe -s http://localhost:3000/api/health

# 大屏数据
curl.exe -s http://localhost:3000/api/dashboard/overview

# 实时点
curl.exe -s http://localhost:3000/api/dashboard/realtime

# 登录取 token
curl.exe -s -X POST http://localhost:3000/api/login -H "Content-Type: application/json" -d '{\"username\":\"admin\",\"password\":\"123456\"}'

# 地图 GeoJSON（应返回 162 KB 左右的原生 GeoJSON）
curl.exe -s -o geo.json -w "HTTP %{http_code} | %{size_download} bytes\n" http://localhost:3000/api/dashboard/map/geojson

# 区县指标（应返回 9 条）
curl.exe -s http://localhost:3000/api/dashboard/map/districts

# 前端 proxy 链路验证（关键：确认 5173 能转发到 3000）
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

# 4. 改回来
Invoke-RestMethod -Method Put -Uri "http://localhost:3000/api/dashboard/map/districts/$name" `
  -Headers @{ Authorization = "Bearer $token" } -ContentType "application/json" `
  -Body '{"gdp":121,"index":92}'
```

---

## 附：技术实现要点

- **框架**：Node.js + Express 5
- **数据库**：Node 内置 `node:sqlite`（同步 API，无回调嵌套，无需编译原生模块）
- **鉴权**：JWT（`jsonwebtoken`）+ bcrypt 密码哈希
- **安全**：所有 SQL 使用预编译语句（`?` 占位符），防注入
- **性能**：查询语句在启动时预编译复用
- **跨域**：`cors` 中间件全开（本地开发）
- **事务**：`dashboard` 写入采用「先删后插」保证单份配置
- **大文件**：GeoJSON 走内存缓存 + `Cache-Control` 浏览器缓存，避免重复读盘/重复传输
- **防御**：GeoJSON 的 `name` 参数做字符白名单过滤（`[A-Za-z0-9_-]`），防路径穿越
- **双数据源**：前端保留本地静态 GeoJSON + 内置区县数组作为兜底，后端不可用时页面不崩

---

*文档由联调过程生成，接口均已在本地实测通过。*
