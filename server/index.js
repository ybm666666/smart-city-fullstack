require('dotenv').config();
const app = require('./app');

/**
 * 进程入口：只负责监听端口。
 * 应用本身在 app.js 里组装，测试可以直接 require('../app') 而不用起端口。
 */
const port = Number(process.env.PORT) || 3000;

app.set('port', port);

app.listen(port, () => {
  console.log(`✅ Server running: http://localhost:${port}`);
  console.log(`   首页导航:   http://localhost:${port}`);
  console.log(`   Swagger:    http://localhost:${port}/api-docs`);
});
