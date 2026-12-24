/**
 * OpenAPI 3.0 文档（供 /api-docs 的 Swagger UI 使用）
 *
 * 放在单独文件里手动维护：接口只有十几个，手写比引入装饰器/魔法注释更直观，
 * 也方便当作 API.md 的「可执行版」——Swagger UI 里可以直接点 Try it out 调接口。
 */

const envelope = (dataSchema, description = '成功') => ({
  description,
  content: {
    'application/json': {
      schema: {
        type: 'object',
        properties: {
          code: { type: 'integer', example: 0 },
          msg: { type: 'string', example: 'success' },
          data: dataSchema
        }
      }
    }
  }
});

const errorRef = (description) => ({
  description,
  content: {
    'application/json': {
      schema: { $ref: '#/components/schemas/Error' }
    }
  }
});

const districtSchema = {
  type: 'object',
  properties: {
    name: { type: 'string', example: '渝北区' },
    gdp: { type: 'number', example: 220 },
    population: { type: 'number', example: 220 },
    index: { type: 'number', example: 90 },
    industry: { type: 'array', items: { type: 'number' }, example: [3, 52, 45] }
  }
};

const overviewSchema = {
  type: 'object',
  properties: {
    gdp: { type: 'object' },
    industry: { type: 'object' },
    region: { type: 'object' },
    population: { type: 'object' },
    traffic: { type: 'object' },
    indicators: { type: 'array', items: { type: 'object' } }
  }
};

const tokenSecurity = { bearerAuth: [] };

const openapi = {
  openapi: '3.0.3',
  info: {
    title: '智慧大屏全栈 API',
    version: '1.0.0',
    description:
      'AI 数据可视化大屏的后端接口：登录鉴权、大屏总览（明细表 SQL 聚合）/ 实时数据 / 地图区县指标 / 大模型代理。\n\n' +
      '统一响应格式：`{ code, msg, data }`，`code=0` 表示成功。\n' +
      '需要登录的接口请先在 `POST /api/login` 拿到 token，再点右上角 Authorize 填入。'
  },
  servers: [{ url: 'http://localhost:3000', description: '本地开发' }],
  tags: [
    { name: '基础', description: '健康检查等' },
    { name: '鉴权', description: '登录 / 当前用户' },
    { name: '大屏', description: '总览 / 实时数据' },
    { name: '地图', description: 'GeoJSON / 区县指标' },
    { name: '智能对话', description: '大模型代理（Key 只存在服务端）' }
  ],
  components: {
    securitySchemes: {
      bearerAuth: { type: 'http', scheme: 'bearer', bearerFormat: 'JWT' }
    },
    schemas: {
      Error: {
        type: 'object',
        properties: {
          code: { type: 'integer', example: 401 },
          msg: { type: 'string', example: '未登录或缺少 token' },
          data: { nullable: true, example: null }
        }
      },
      District: districtSchema,
      Overview: overviewSchema
    }
  },
  paths: {
    '/api/health': {
      get: {
        tags: ['基础'],
        summary: '健康检查',
        responses: {
          200: envelope({
            type: 'object',
            properties: {
              status: { type: 'string', example: 'running' },
              time: { type: 'string', format: 'date-time' },
              db: { type: 'string', example: 'sqlite' }
            }
          })
        }
      }
    },

    '/api/login': {
      post: {
        tags: ['鉴权'],
        summary: '登录，返回 JWT',
        description: '默认账号 admin / 123456（首次启动自动创建）。有登录限流：每 IP 每 15 分钟 20 次。',
        requestBody: {
          required: true,
          content: {
            'application/json': {
              schema: {
                type: 'object',
                required: ['username', 'password'],
                properties: {
                  username: { type: 'string', example: 'admin' },
                  password: { type: 'string', example: '123456' }
                }
              }
            }
          }
        },
        responses: {
          200: envelope({
            type: 'object',
            properties: {
              token: { type: 'string', example: 'eyJhbGciOiJIUzI1NiIs...' },
              username: { type: 'string', example: 'admin' }
            }
          }),
          400: errorRef('参数缺失或格式错误'),
          401: errorRef('账号或密码错误'),
          429: errorRef('登录尝试过于频繁')
        }
      }
    },

    '/api/me': {
      get: {
        tags: ['鉴权'],
        summary: '当前登录用户',
        security: [tokenSecurity],
        responses: {
          200: envelope({
            type: 'object',
            properties: { uid: { type: 'integer' }, username: { type: 'string' } }
          }),
          401: errorRef('未登录或 token 无效')
        }
      }
    },

    '/api/dashboard/overview': {
      get: {
        tags: ['大屏'],
        summary: '获取大屏总览数据（由明细表 SQL 聚合而来，只读）',
        description:
          '六张图的数据全部实时从业务明细表聚合：gdp ← gdp_record（SUM + GROUP BY year）、' +
          'industry ← district.industry（json_each 展开后按产业 SUM）、region / population ← district（排行），' +
          'traffic ← traffic_record（AVG + GROUP BY hour）、indicators ← district 的 COUNT / SUM / AVG。\n\n' +
          '不再存在「写一份 ECharts 配置」的接口：要改数就改业务明细（如 PUT 区县指标）。',
        responses: { 200: envelope({ $ref: '#/components/schemas/Overview' }) }
      }
    },

    '/api/dashboard/realtime': {
      get: {
        tags: ['大屏'],
        summary: '最新一个实时点（只读，不写库）',
        description:
          '写入由服务端定时采集器完成（collector.js，默认每 3s 采一次，基线取 traffic_record 当前小时的 SQL 均值）。' +
          'GET 是安全方法，必须可以随便刷而不会产生副作用；库里还没有样本时返回 data: null。',
        responses: {
          200: envelope({
            nullable: true,
            type: 'object',
            properties: {
              time: { type: 'string', example: '12:30:05' },
              value: { type: 'number', example: 1.42 }
            }
          })
        }
      },
      post: {
        tags: ['大屏'],
        summary: '手动采集一个实时点并落库（需登录）',
        security: [tokenSecurity],
        responses: {
          200: envelope({
            type: 'object',
            properties: {
              time: { type: 'string', example: '12:30:05' },
              value: { type: 'number', example: 1.42 }
            }
          }),
          401: errorRef('未登录')
        }
      }
    },

    '/api/dashboard/realtime/history': {
      get: {
        tags: ['大屏'],
        summary: '最近 N 个实时点',
        parameters: [
          {
            name: 'limit',
            in: 'query',
            schema: { type: 'integer', minimum: 1, maximum: 100, default: 20 }
          }
        ],
        responses: {
          200: envelope({
            type: 'object',
            properties: {
              list: {
                type: 'array',
                items: {
                  type: 'object',
                  properties: { time: { type: 'string' }, value: { type: 'number' } }
                }
              },
              total: { type: 'integer' }
            }
          })
        }
      }
    },

    '/api/chat/status': {
      get: {
        tags: ['智能对话'],
        summary: '服务端是否已配置大模型',
        description: '只返回布尔值与模型名，不返回、也无法返回 Key。前端据此决定走真实模型还是内置 Mock。',
        responses: {
          200: envelope({
            type: 'object',
            properties: {
              available: { type: 'boolean', example: true },
              model: { type: 'string', nullable: true, example: 'deepseek-chat' }
            }
          })
        }
      }
    },

    '/api/chat': {
      post: {
        tags: ['智能对话'],
        summary: '大模型对话代理（非流式，支持 tools / tool_choice）',
        description:
          'Key 只存在 server/.env（LLM_API_KEY），由后端代发请求。响应已收敛为 { content, toolArguments }，' +
          '不包含上游原始报文与任何凭证。',
        requestBody: {
          required: true,
          content: {
            'application/json': {
              schema: {
                type: 'object',
                required: ['messages'],
                properties: {
                  messages: {
                    type: 'array',
                    items: {
                      type: 'object',
                      required: ['role', 'content'],
                      properties: {
                        role: { type: 'string', enum: ['system', 'user', 'assistant'] },
                        content: { type: 'string' }
                      }
                    }
                  },
                  tools: { type: 'array', items: { type: 'object' }, description: 'OpenAI 兼容的 function calling 工具定义' },
                  toolChoice: { type: 'object', description: 'OpenAI 兼容的 tool_choice' }
                }
              }
            }
          }
        },
        responses: {
          200: envelope({
            type: 'object',
            properties: {
              content: { type: 'string', example: '' },
              toolArguments: { type: 'string', nullable: true, example: '{"type":"line",...}' }
            }
          }),
          400: errorRef('messages 为空或结构不合法'),
          503: errorRef('服务端未配置 LLM_API_KEY'),
          502: errorRef('模型服务返回异常')
        }
      }
    },

    '/api/chat/stream': {
      post: {
        tags: ['智能对话'],
        summary: '大模型对话代理（SSE 流式）',
        description: '上游 SSE 原样转发（text/event-stream）；客户端断开时立即停止读取上游，不继续消耗 token。',
        requestBody: {
          required: true,
          content: {
            'application/json': {
              schema: {
                type: 'object',
                required: ['messages'],
                properties: {
                  messages: { type: 'array', items: { type: 'object' } }
                }
              }
            }
          }
        },
        responses: {
          200: { description: 'text/event-stream，逐块返回 `data: {...}` 行' },
          400: errorRef('messages 为空或结构不合法'),
          503: errorRef('服务端未配置 LLM_API_KEY')
        }
      }
    },

    '/api/dashboard/map/geojson': {
      get: {
        tags: ['地图'],
        summary: '地图 GeoJSON（原生 FeatureCollection，不套统一响应格式）',
        parameters: [
          {
            name: 'name',
            in: 'query',
            schema: { type: 'string', default: 'chongqing' },
            description: '地图名，对应 server/geojson/<name>.json'
          }
        ],
        responses: {
          200: {
            description: 'GeoJSON FeatureCollection',
            content: { 'application/json': { schema: { type: 'object' } } }
          },
          404: errorRef('地图数据不存在')
        }
      }
    },

    '/api/dashboard/map/districts': {
      get: {
        tags: ['地图'],
        summary: '区县指标列表（按 GDP 降序）',
        responses: {
          200: envelope({
            type: 'object',
            properties: {
              list: { type: 'array', items: districtSchema },
              total: { type: 'integer' }
            }
          })
        }
      }
    },

    '/api/dashboard/map/districts/{name}': {
      put: {
        tags: ['地图'],
        summary: '修改单个区县指标（需登录）',
        security: [tokenSecurity],
        parameters: [
          { name: 'name', in: 'path', required: true, schema: { type: 'string', example: '渝北区' } }
        ],
        requestBody: {
          content: {
            'application/json': {
              schema: {
                type: 'object',
                properties: {
                  gdp: { type: 'number', example: 230 },
                  population: { type: 'number', example: 225 },
                  index: { type: 'number', example: 92 },
                  industry: { type: 'array', items: { type: 'number' }, example: [3, 50, 47] }
                }
              }
            }
          }
        },
        responses: {
          200: envelope(districtSchema),
          400: errorRef('数值字段格式错误 / 不支持的字段'),
          401: errorRef('未登录'),
          404: errorRef('区县不存在')
        }
      }
    }
  }
};

module.exports = { openapi };
