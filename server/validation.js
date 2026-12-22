const { z } = require('zod');

/**
 * 请求参数校验（zod）
 *
 * 统一在这里定义 schema，路由里只做 `parse` 或 `safeParse`：
 * - 校验失败返回 400 + { code: 400, msg, data: null }，msg 直接取第一条错误的中文提示；
 * - 校验通过返回「转换后的值」（trim、类型转换、默认值都已在 schema 里完成），
 *   路由里不再手写 Number() / String() / 默认值，避免各处口径不一致。
 */

// ---------- 通用 ----------

const itemStatus = z.enum(['doing', 'todo', 'done'], {
  message: 'status 只能是 doing / todo / done'
});

// ---------- 登录 ----------

const loginSchema = z.object({
  username: z.string({ message: '用户名不能为空' }).trim().min(1, '用户名不能为空').max(50, '用户名过长'),
  password: z.string({ message: '密码不能为空' }).min(1, '密码不能为空').max(100, '密码过长')
});

// ---------- items ----------

const itemCreateSchema = z.object({
  title: z.string({ message: 'title 不能为空' }).trim().min(1, 'title 不能为空').max(200, 'title 过长'),
  content: z.string().max(5000, 'content 过长').default(''),
  status: itemStatus.default('doing')
});

const itemUpdateSchema = z.object({
  title: z.string().trim().min(1, 'title 不能为空').max(200, 'title 过长').optional(),
  content: z.string().max(5000, 'content 过长').optional(),
  status: itemStatus.optional()
});

// ---------- 查询参数（query 一律是字符串，用 coerce 转数字） ----------

const listQuerySchema = z.object({
  page: z.coerce.number().int().min(1).catch(1),
  pageSize: z.coerce.number().int().min(1).max(100).catch(10),
  keyword: z.string().trim().max(100, 'keyword 过长').catch('')
});

const realtimeHistoryQuerySchema = z.object({
  limit: z.coerce.number().int().min(1).max(100).catch(20)
});

const geojsonQuerySchema = z.object({
  // 只允许字母数字、下划线、连字符，防路径穿越；其他字符直接剔除
  name: z
    .string()
    .catch('chongqing')
    .transform((s) => s.replace(/[^A-Za-z0-9_-]/g, '') || 'chongqing')
});

// ---------- 大屏总览 ----------

const chartSeriesSchema = z
  .object({
    type: z.string(),
    xAxis: z.array(z.union([z.string(), z.number()])).optional(),
    series: z.array(z.number()).optional(),
    data: z.array(z.object({ name: z.string(), value: z.number() })).optional()
  })
  .loose();

const overviewSchema = z
  .object({
    gdp: chartSeriesSchema,
    industry: chartSeriesSchema,
    region: chartSeriesSchema,
    population: chartSeriesSchema,
    traffic: chartSeriesSchema,
    indicators: z.array(
      z
        .object({
          label: z.string(),
          value: z.number(),
          unit: z.string().optional(),
          decimals: z.number().int().min(0).max(6).optional()
        })
        .loose()
    )
  })
  .loose();

// ---------- 区县指标 ----------

const districtUpdateSchema = z
  .object({
    gdp: z.coerce.number().finite('gdp 必须是数字').optional(),
    population: z.coerce.number().finite('population 必须是数字').optional(),
    index: z.coerce.number().finite('index 必须是数字').optional(),
    industry: z
      .array(z.coerce.number().finite(), { message: 'industry 必须是数字数组' })
      .length(3, 'industry 必须是长度 3 的数组')
      .optional()
  })
  .strict('存在不支持的字段');

// ---------- 中间件：body / query 校验 ----------

/**
 * 生成一个校验中间件。
 * @param {import('zod').ZodType} schema  zod schema
 * @param {'body' | 'query'} source 校验来源，默认 body
 */
function validate(schema, source = 'body') {
  return (req, res, next) => {
    const result = schema.safeParse(req[source]);
    if (!result.success) {
      const msg = result.error.issues[0]?.message || '参数格式错误';
      return res.status(400).json({ code: 400, msg, data: null });
    }
    // 用转换后的值覆盖原始入参，路由里拿到的就是可信数据
    if (source === 'body') {
      req.body = result.data;
    } else {
      req.validatedQuery = result.data;
    }
    next();
  };
}

module.exports = {
  validate,
  schemas: {
    login: loginSchema,
    itemCreate: itemCreateSchema,
    itemUpdate: itemUpdateSchema,
    listQuery: listQuerySchema,
    realtimeHistoryQuery: realtimeHistoryQuerySchema,
    geojsonQuery: geojsonQuerySchema,
    overview: overviewSchema,
    districtUpdate: districtUpdateSchema
  }
};
