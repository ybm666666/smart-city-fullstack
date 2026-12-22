/**
 * 极简请求日志中间件
 *
 * 输出：`[时间] 方法 路径 状态码 耗时ms 体积`
 * - 测试环境（NODE_ENV=test）与 LOG_SILENT=true 时静默，避免测试输出被日志淹没；
 * - 不引入 morgan / pino 等额外依赖，求职项目里能讲清楚「自己写了什么」比多装一个包更重要。
 */
function requestLogger() {
  const silent = process.env.NODE_ENV === 'test' || process.env.LOG_SILENT === 'true';

  return (req, res, next) => {
    if (silent) return next();

    const start = process.hrtime.bigint();
    res.on('finish', () => {
      const ms = Number(process.hrtime.bigint() - start) / 1e6;
      const time = new Date().toISOString().slice(11, 19);
      const size = res.getHeader('content-length') || 0;
      console.log(
        `[${time}] ${req.method} ${req.originalUrl} ${res.statusCode} ${ms.toFixed(1)}ms ${size}b`
      );
    });
    next();
  };
}

module.exports = { requestLogger };
