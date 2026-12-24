require('dotenv').config();
const app = require('./app');
const { startCollector } = require('./collector');

/**
 * 进程入口：只负责监听端口。
 * 应用本身在 app.js 里组装，测试可以直接 require('../app') 而不用起端口。
 */
const port = Number(process.env.PORT) || 3000;

app.set('port', port);

app.listen(port, () => {
  // 实时数据由服务端定时采集写入（客户端只读），见 collector.js
  startCollector();

  console.log(`✅ Server running: http://localhost:${port}`);
  console.log(`   首页导航:   http://localhost:${port}`);
  console.log(`   Swagger:    http://localhost:${port}/api-docs`);
});
