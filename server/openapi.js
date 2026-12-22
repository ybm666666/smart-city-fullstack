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

const itemSchema = {
  type: 'object',
  properties: {
    id: { type: 'integer', example: 1 },
    title: { type: 'string', example: '示例数据：第一条记录' },
    content: { type: 'string', example: '这是初始化生成的演示数据' },
    status: { type: 'string', enum: ['doing', 'todo', 'done'], example: 'doing' },
    create_time: { type: 'string', format: 'date-time' },
    update_time: { type: 'string', format: 'date-time' }
  }
};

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
      'AI 数据可视化大屏的后端接口：登录鉴权、items CRUD、大屏总览 / 实时数据 / 地图区县指标。\n\n' +
      '统一响应格式：`{ code, msg, data }`，`code=0` 表示成功。\n' +
      '需要登录的接口请先在 `POST /api/login` 拿到 token，再点右上角 Authorize 填入。'
  },
  servers: [{ url: 'http://localhost:3000', description: '本地开发' }],
  tags: [
    { name: '基础', description: '健康检查等' },
    { name: '鉴权', description: '登录 / 当前用户' },
    { name: 'items', description: '通用 CRUD 示例' },
    { name: '大屏', description: '总览 / 实时数据' },
    { name: '地图', description: 'GeoJSON / 区县指标' }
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
      Item: itemSchema,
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

    '/api/items': {
      get: {
        tags: ['items'],
        summary: '列表查询（分页 + 关键词）',
        parameters: [
          { name: 'page', in: 'query', schema: { type: 'integer', minimum: 1, default: 1 } },
          {
            name: 'pageSize',
            in: 'query',
            schema: { type: 'integer', minimum: 1, maximum: 100, default: 10 }
          },
          { name: 'keyword', in: 'query', schema: { type: 'string' }, description: '按 title 模糊匹配' }
        ],
        responses: {
          200: envelope({
            type: 'object',
            properties: {
              list: { type: 'array', items: itemSchema },
              total: { type: 'integer' },
              page: { type: 'integer' },
              pageSize: { type: 'integer' }
            }
          })
        }
      },
      post: {
        tags: ['items'],
        summary: '新增（需登录）',
        security: [tokenSecurity],
        requestBody: {
          required: true,
          content: {
            'application/json': {
              schema: {
                type: 'object',
                required: ['title'],
                properties: {
                  title: { type: 'string', example: '新记录' },
                  content: { type: 'string', example: '' },
                  status: { type: 'string', enum: ['doing', 'todo', 'done'], default: 'doing' }
                }
              }
            }
          }
        },
        responses: {
          200: envelope(itemSchema),
          400: errorRef('title 为空或参数格式错误'),
          401: errorRef('未登录')
        }
      }
    },

    '/api/items/{id}': {
      put: {
        tags: ['items'],
        summary: '编辑（需登录）',
        security: [tokenSecurity],
        parameters: [{ name: 'id', in: 'path', required: true, schema: { type: 'integer' } }],
        requestBody: {
          content: {
            'application/json': {
              schema: {
                type: 'object',
                properties: {
                  title: { type: 'string' },
                  content: { type: 'string' },
                  status: { type: 'string', enum: ['doing', 'todo', 'done'] }
                }
              }
            }
          }
        },
        responses: {
          200: envelope(itemSchema),
          400: errorRef('id 不合法或参数格式错误'),
          401: errorRef('未登录'),
          404: errorRef('记录不存在')
        }
      },
      delete: {
        tags: ['items'],
        summary: '删除（需登录）',
        security: [tokenSecurity],
        parameters: [{ name: 'id', in: 'path', required: true, schema: { type: 'integer' } }],
        responses: {
          200: envelope({ type: 'object', properties: { id: { type: 'integer' } } }),
          401: errorRef('未登录'),
          404: errorRef('记录不存在')
        }
      }
    },

    '/api/dashboard/overview': {
      get: {
        tags: ['大屏'],
        summary: '获取大屏总览数据',
        responses: { 200: envelope({ $ref: '#/components/schemas/Overview' }) }
      },
      put: {
        tags: ['大屏'],
        summary: '整份替换大屏总览数据（需登录）',
        security: [tokenSecurity],
        requestBody: {
          required: true,
          content: { 'application/json': { schema: { $ref: '#/components/schemas/Overview' } } }
        },
        responses: {
          200: envelope({ type: 'object', properties: { updated: { type: 'boolean' } } }),
          400: errorRef('数据结构不符合 DashboardData 契约'),
          401: errorRef('未登录')
        }
      }
    },

    '/api/dashboard/realtime': {
      get: {
        tags: ['大屏'],
        summary: '生成一个实时数据点并落库',
        responses: {
          200: envelope({
            type: 'object',
            properties: {
              time: { type: 'string', example: '12:30:05' },
              value: { type: 'number', example: 68.2 }
            }
          })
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
