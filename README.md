# 智慧大屏全栈（smart-city-fullstack）

> AI 数据可视化大屏的**前后端一体化**项目：Vue 3 大屏前端 + Node.js 自建后端，图表数据不再写死 Mock，而是由 SQLite **明细表 + SQL 聚合** 现算出来。

<p>
  <img alt="Vue" src="https://img.shields.io/badge/Vue-3.5-42b883">
  <img alt="TypeScript" src="https://img.shields.io/badge/TypeScript-5.6-3178c6">
  <img alt="Vite" src="https://img.shields.io/badge/Vite-5.4-646cff">
  <img alt="ECharts" src="https://img.shields.io/badge/ECharts-5.5-aa344d">
  <img alt="Node" src="https://img.shields.io/badge/Node-%E2%89%A522-339933">
  <img alt="Express" src="https://img.shields.io/badge/Express-5.x-000000">
  <img alt="SQLite" src="https://img.shields.io/badge/SQLite-node%3Asqlite-003b57">
</p>

---

## 这个项目是什么

一个完整的全栈数据可视化系统，包含**大屏展示 + 接口服务 + 数据持久化 + 鉴权**四层。

前端源自个人大屏作品（ECharts 配置驱动 + 组件化 + 分包优化），后端是后来补上的 Node.js 服务，把原本写死在前端的 Mock 数据换成真实接口 + SQLite 存储。

**核心闭环**：

```
写一条业务明细（GDP 记录 / 交通记录） → SQL 聚合 → 前端六张图自动变化
```

不是前端假数据，也不是把 ECharts 配置塞进数据库：后端存的是 `gdp_record`、`traffic_record`
这类**明细行**，`/api/dashboard/overview` 每次用 `GROUP BY / SUM / AVG` 现算，所以「新增一条记录，
折线图自己就变了」是真的成立的。

---

## 技术栈

### 前端 `web/`

| 分类 | 技术 |
|---|---|
| 框架 | Vue 3.5（`<script setup>` 组合式 API） |
| 语言 | TypeScript 5.9（`vue-tsc` 严格类型检查） |
| 构建 | Vite 7 + 按更新频率分档的 `manualChunks` 策略 |
| 图表 | ECharts 6.1（按需引入，非全量打包） |
| 状态 | Pinia 2.3 |
| 路由 | Vue Router 4.6（hash 模式，兼容静态部署） |
| 请求 | Axios 封装（拦截器统一鉴权 / 解包 / 异常映射） |
| 规范 | ESLint 10 + Prettier + Vitest 4 |

### 后端 `server/`

| 分类 | 技术 |
|---|---|
| 运行时 | Node.js ≥ 22.5（用内置 `node:sqlite`，无需编译原生模块） |
| 框架 | Express 5 |
| 数据库 | SQLite（Node 内置 `node:sqlite`，同步 API + WAL 模式） |
| 鉴权 | JWT（`jsonwebtoken`）+ bcrypt 密码哈希 |
| 配置 | dotenv |
| 跨域 | cors |
| 校验 | zod（登录 / 对话 / 区县参数统一校验） |
| 限流 | express-rate-limit（全局 300 次/分，登录 20 次/15 分） |
| 文档 | swagger-ui-express（`/api-docs` 可交互接口文档） |
| 测试 | node:test + supertest（35 个接口用例） |

---

## 目录结构

```
smart-city-fullstack/
├── package.json              # 根工作区：一条命令同时起前后端
├── 一键启动.bat              # Windows 双击即跑（自动装依赖 + 起服务）
├── API.md                    # 完整接口文档（12 个接口）
├── README.md
├── .github/workflows/        # CI：lint + 单测 + 构建 + 部署 Pages
│
├── server/                   # 后端
│   ├── index.js              # 进程入口（只负责 listen）
│   ├── app.js                # Express 应用组装 + 全部路由（可被测试直接 require）
│   ├── db.js                 # SQLite 连接 / 建表 / 索引 / seed / 预编译语句
│   ├── dashboard.js          # 大屏总览：六张图全部由 SQL 聚合现算
│   ├── collector.js          # 服务端定时采集器（按分时基线采样写 realtime_log）
│   ├── llm.js                # 大模型代理（/api/chat、/api/chat/stream），Key 只在服务端
│   ├── auth.js               # bcrypt + JWT 签发 + 鉴权中间件
│   ├── validation.js         # zod 参数校验 schema + validate 中间件
│   ├── logger.js             # 请求日志中间件（方法 / 路径 / 状态码 / 耗时）
│   ├── openapi.js            # OpenAPI 3.0 文档（Swagger UI 数据源）
│   ├── scripts/export-openapi.js  # 导出 docs/openapi.json
│   ├── test/api.test.js      # 接口测试（node:test + supertest）
│   ├── geojson/
│   │   └── chongqing.json    # 重庆 38 区县 GeoJSON（162 KB）
│   ├── data.db               # 首次启动自动生成
│   └── .env                  # 端口 / JWT 密钥
│
└── web/                      # 前端
    ├── src/
    │   ├── api/              # http 封装 + dashboard + llm + stream
    │   ├── components/       # BaseChart / MapChart / ChartPanel ...
    │   ├── views/            # DashboardView / MapView / ChartGalleryView / AiChatView
    │   ├── hooks/            # useEcharts / useMap
    │   ├── config/           # charts 配置 + mapData
    │   ├── mock/             # Mock 兜底数据
    │   └── types/            # 类型契约
    ├── public/geojson/       # 地图静态兜底
    ├── vite.config.ts        # proxy / 分包 / base
    └── .env.local            # 本地联调开关
```

---

## 快速开始

### 1. 安装依赖（一次装完前后端）

> 环境要求：**Node.js 22.12 或更高**（推荐 22.22+ / 24 / 26）。后端已改用 Node 内置的 `node:sqlite`，不再依赖 `better-sqlite3`
> 这类原生模块，所以 `npm install` 不需要 node-gyp / Python / MSVC，Windows 上也不会再编译失败。

```powershell
cd D:\projects\smart-city-fullstack
npm install
```

根目录用了 **npm workspaces**，`server` 和 `web` 的依赖会一起装好。

### 2. 配置环境变量

**后端** `server/.env`（已内置默认值，可直接跑）：

```ini
PORT=3000
JWT_SECRET=my-app-secret-change-me-in-production
JWT_EXPIRES=2h

# 大模型（可选）：Key 只存在服务端，前端永远拿不到
LLM_BASE_URL=https://api.deepseek.com/v1
LLM_API_KEY=sk-你的真实Key
LLM_MODEL=deepseek-chat

# 实时采集间隔（毫秒，默认 3000）
COLLECTOR_INTERVAL_MS=3000
```

> 不填 `LLM_API_KEY` 也能跑：`/api/chat/status` 会返回 `available:false`，前端自动退回内置 Mock 出图。

**前端** `web/.env.local`（已内置，关闭 Mock）：

```ini
VITE_API_BASE_URL=/api
VITE_USE_MOCK=false
VITE_MOCK_SCENARIO=normal
# 不设则自动探测后端：后端配了 Key 就真实调用，没配就退回 Mock
# VITE_USE_MOCK_LLM=true
```

> 前端环境变量里**不再有**任何 `VITE_LLM_*`：`VITE_` 前缀会被 Vite 内联进打包产物，
> 等于把 Key 公开给所有人。现在前端只调自己的 `/api/chat`。

### 3. 一键启动

```powershell
npm run dev
```

会同时拉起两个服务（带彩色前缀区分日志）：

```
[server] ✅ Server running: http://localhost:3000
[web]    ➜  Local: http://localhost:5173/
```

> Windows 用户也可以直接双击根目录的 **`一键启动.bat`**，会自动检查依赖并启动。

### 4. 打开页面

| 页面 | 地址 |
|---|---|
| 数据大屏 | http://localhost:5173/ |
| 图表图库 | http://localhost:5173/#/gallery |
| 地图联动 | http://localhost:5173/#/map |
| AI 出图 | http://localhost:5173/#/ai |
| 后端接口导航 | http://localhost:3000/ |
| Swagger 交互文档 | http://localhost:3000/api-docs |

**默认账号**：`admin` / `123456`

### 单独启动

```powershell
npm run dev:server   # 只起后端
npm run dev:web      # 只起前端
```

---

## 接口一览

完整文档见 [`API.md`](./API.md)（共 **12 个接口**）；想直接点着调，打开 **`http://localhost:3000/api-docs`**（Swagger UI，支持填 token 后 Try it out），静态版见 [`docs/openapi.json`](./docs/openapi.json)。

| 分组 | 接口 | 鉴权 |
|---|---|---|
| 基础 | `GET /api/health` | 否 |
| 鉴权 | `POST /api/login`、`GET /api/me` | 部分 |
| 大屏 | `GET /api/dashboard/overview` | 否 |
| 实时 | `GET /api/dashboard/realtime`（只读，最新一条）、`GET /api/dashboard/realtime/history` | 否 |
| 实时 | `POST /api/dashboard/realtime`（手工触发一次采集） | 是 |
| 地图 | `GET /api/dashboard/map/geojson` | 否 |
| 地图 | `GET /api/dashboard/map/districts` | 否 |
| 地图 | `PUT /api/dashboard/map/districts/:name` | 是 |
| 智能对话 | `GET /api/chat/status` | 否 |
| 智能对话 | `POST /api/chat`、`POST /api/chat/stream` | 否（服务端限流 30 次/分） |

> `GET` 是安全方法，所以 `/api/dashboard/realtime` **只读**；写入只发生在服务端采集器
> （`collector.js` 按 `COLLECTOR_INTERVAL_MS` 定时采样）和需要登录的 `POST` 里。

统一响应格式：

```json
{ "code": 0, "msg": "success", "data": { ... } }
```

**唯一例外**：GeoJSON 接口直接返回原生 `FeatureCollection`，因为 `echarts.registerMap` 只认原始格式。

---

## 关键设计

### 1. 前后端契约对齐，前端零改造

前端原本就有 `VITE_USE_MOCK` 开关和 `/api` proxy 预留，后端只需按 `{code, msg, data}` 格式返回，改一个 `.env.local` 就完成切换。

### 2. 双数据源兜底

| 场景 | 数据来源 |
|---|---|
| 本地联调（有后端） | 接口 |
| GitHub Pages 线上（无后端） | `public/geojson` 静态文件 + 内置 Mock 数组 |

线上永远不会白屏 —— 这是刻意的工程取舍，不是巧合。

### 3. 大文件治理

GeoJSON 162 KB，做了三层处理：

- **后端**：读一次进内存缓存（`geoCache`），不重复读盘
- **传输**：`Cache-Control: public, max-age=3600`
- **前端**：`sessionStorage` 缓存 + `echarts.registerMap` 幂等注册（并发安全）

### 4. 数据库细节

- 表名避开关键字：综合指数列名用 `index_val`，接口层映射回 `index`
- 全部 SQL 走**预编译语句**（`?` 占位符），防注入 + 复用提升性能
- 明细表 `gdp_record(district, year, value)` 上建 `(district, year)` 唯一索引，写入用 upsert，天然幂等
- 区县数据用 `INSERT ... ON CONFLICT DO UPDATE`（upsert）
- 改区县 GDP 时在同一事务里同时更新 `district` 和当年 `gdp_record`，总览聚合立刻跟着变

### 4.1 总览接口是「聚合」出来的，不是存下来的

| 图表 | 数据来源（SQL） |
|---|---|
| GDP 趋势 | `gdp_record` 按 `year` 分组 `SUM(value)` |
| 三次产业结构 | `district.industry` 存的是 JSON 数组，用 `json_each()` 展开后按产业名 `SUM` |
| 区县 GDP 排行 | `district` 按 `gdp` 降序 `LIMIT 8` |
| 常住人口排行 | `district` 按 `population` 降序 `LIMIT 6` |
| 分时交通指数 | `traffic_record` 按 `hour` 分组 `AVG(index_val)`，近 7 天 |
| 总览指标卡 | `COUNT(*)` / `SUM(gdp)` / `SUM(population)` / `AVG(index_val)` |

以前 `dashboard` 表里存的是 ECharts 配置 JSON（`payload` 字段），后端根本不知道自己存的是
「GDP」还是「交通」；现在整张 `dashboard` 表已经删掉，接口每次现算。

### 5. 后端健壮性

| 能力 | 做法 |
|---|---|
| 参数校验 | `validation.js` 用 **zod** 定义 schema，`validate()` 中间件统一校验登录 / 对话 / 区县入参，失败返回 `400 + 中文提示`，顺便完成 trim、类型转换、默认值 |
| 限流 | `express-rate-limit`：全局限 300 次/分，`/api/login` 20 次/15 分，`/api/chat` 30 次/分；测试环境自动跳过 |
| 请求日志 | `logger.js` 在每个响应结束时打印 `方法 路径 状态码 耗时 体积`，不引第三方日志库 |
| 索引 | `gdp_record(district, year)` 唯一索引、`traffic_record(stat_date, hour)` 唯一索引、`realtime_log.create_time`、`district.gdp`（`district.name` 的 UNIQUE 约束自带索引） |
| 错误兜底 | JSON 解析失败 → `400 请求体不是合法的 JSON`；未知路由 → `404 统一结构`；其余异常 → `500` 不透栈 |
| 结构 | `app.js`（组装）与 `index.js`（监听）拆开，测试可直接 `require('../app')` + supertest，无需占端口 |

### 6. 安全

- 密码 bcrypt 哈希，不存明文
- JWT 2 小时过期，写操作强制校验
- **大模型 Key 只存在服务端**：前端调 `/api/chat`，后端带上 `server/.env` 里的 Key 转发；
  上游报错只记服务端日志、不把上游响应体回传给前端（避免泄漏 Key / 内部信息），
  前端打包产物里 grep 不到任何 `LLM_API_KEY`
- GeoJSON 文件名做字符白名单（`[A-Za-z0-9_-]`），防路径穿越
- CORS 默认仅放行本机 `localhost` / `127.0.0.1` 端口；生产用 `CORS_ORIGIN`（逗号分隔）配置精确白名单
- 管理员初始密码支持 `ADMIN_PASSWORD` 环境变量覆盖；生产务必修改默认 `admin/123456` 与 `JWT_SECRET`
- 依赖无已知漏洞（`npm audit` 0 条）：前端构建/测试工具链已升到修复版本（Vite 7、Vitest 4、ESLint 10、ECharts 6、Axios 1.23），
  仍被旧版传递依赖拖累的 `minimatch` / `glob` / `editorconfig` 由根 `package.json` 的 `overrides` 统一锁到修复版本

---

## 验证「数据真的来自后端」

```powershell
# 1. 登录取 token
$login = Invoke-RestMethod -Method Post -Uri "http://localhost:3000/api/login" `
  -ContentType "application/json" -Body '{"username":"admin","password":"123456"}'
$token = $login.data.token

# 2. 把渝中区 GDP 改成 9999
$name = [System.Uri]::EscapeDataString("渝中区")
Invoke-RestMethod -Method Put -Uri "http://localhost:3000/api/dashboard/map/districts/$name" `
  -Headers @{ Authorization = "Bearer $token" } -ContentType "application/json" `
  -Body '{"gdp":9999,"index":100}'

# 3. 刷新 http://localhost:5173/#/map
#    → 图例上限从 220 变成 9999，右侧详情 GDP 显示 9999
#    → 回到数据大屏，区县 GDP 排行第一变成渝中 9999，GDP 趋势最后一年同步增加
```

改回来把 `gdp` 换回 `121`、`index` 换回 `92` 即可。

**这条联动是聚合算出来的**：`PUT districts/:name` 在同一事务里写了 `gdp_record`，
大屏的 `region` 和 `gdp` 两张图都是读的时候现算，所以不需要「重新生成配置」。

---

## 常用命令

| 命令 | 作用 |
|---|---|
| `npm run dev` | 同时起前后端 |
| `npm run dev:server` | 只起后端（3000） |
| `npm run dev:web` | 只起前端（5173） |
| `npm run build` | 前端类型检查 + 打包 |
| `npm run typecheck` | `vue-tsc --noEmit` 纯类型检查 |
| `npm run test` | 前端 Vitest 单测 + 后端接口测试（全量） |
| `npm run test:web` | 只跑前端 Vitest 单测（60 个用例） |
| `npm run test:server` | 只跑后端接口测试（35 个用例） |
| `npm run lint` | ESLint 检查 |
| `npm run docs:export` | 导出 `docs/openapi.json`（可导入 Postman / Apifox） |

---

## 部署说明

- **前端**：GitHub Pages / Vercel 静态部署，无后端时自动走 Mock
- **后端**：需常驻 Node 环境，可部署到任意支持 Node 的平台
- 注意：HTTPS 页面无法直连 `http://localhost:3000`（Mixed Content），线上要用真实后端域名

### CI 流水线

`.github/workflows/deploy.yml`（位于**仓库根**，不是子目录）：

```
push master / PR
   ├─ verify-web    : lint + web 单测 + vue-tsc 类型检查
   ├─ verify-server : 后端接口测试（node:test + supertest，验证后端接口与 node:sqlite 在 CI 里能正常跑）
   └─ build (needs 上面两个) → 部署 GitHub Pages（仅 push master 时）
```

因为用了 npm workspaces，`npm ci` 在根执行，各命令带 `--workspace`，产物路径为 `web/dist`。
CI 的 Node 版本固定为 **22**（后端用 Node 内置 `node:sqlite`，要求 Node ≥ 22.5；前端工具链 Vite 7 要求 ≥ 22.12）。

> 若仓库名不叫 `smart-city-dashboard`，需要同步修改 `web/vite.config.ts` 里的 `base`：
> `process.env.GITHUB_ACTIONS ? '/<你的仓库名>/' : '/'`

---

## 后续规划

- [x] 后端接口加请求日志、限流、zod 参数校验
- [x] 后端接口测试（node:test + supertest）+ CI server job
- [x] Swagger UI 交互式接口文档（`/api-docs`）
- [x] 大屏数据改为明细表 + SQL 聚合（废弃 `dashboard.payload`）
- [x] 大模型 Key 挪到服务端代理，前端不再内联 Key
- [x] 实时接口读写分离 + 服务端定时采集器
- [x] 补齐重庆 38 个区县数据，移除脚手架 `items` 模块
- [ ] 后端托管到公网，让 Pages 线上真的连后端（现在线上仍走 Mock 兜底）
- [ ] Playwright E2E（登录 + 地图主流程）
- [ ] Docker Compose 一键起前后端 + DB
- [ ] 区县指标接入定时任务，替代手工 PUT
- [ ] Tauri 打包成桌面 exe
- [ ] 微信小程序端复用同一套接口

---

## License

MIT
