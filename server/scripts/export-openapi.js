/**
 * 把 OpenAPI 文档导出为静态 JSON（docs/openapi.json）
 *
 * 用法：npm --workspace server run docs:export
 * 用途：让 Swagger 文档能随仓库一起看（GitHub 上直接读），也便于导入 Postman / Apifox。
 */
const fs = require('node:fs');
const path = require('node:path');
const { openapi } = require('../openapi');

const outDir = path.join(__dirname, '..', '..', 'docs');
const outFile = path.join(outDir, 'openapi.json');

fs.mkdirSync(outDir, { recursive: true });
fs.writeFileSync(outFile, JSON.stringify(openapi, null, 2) + '\n');
console.log(`✅ 已导出 ${outFile}（${Object.keys(openapi.paths).length} 个 path）`);
