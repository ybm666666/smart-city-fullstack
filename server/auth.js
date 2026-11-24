const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const { db } = require('./db');

const JWT_SECRET = process.env.JWT_SECRET || 'dev-secret';
const JWT_EXPIRES = process.env.JWT_EXPIRES || '2h';

// 初始化管理员账号（只执行一次）
function seedAdmin() {
  const exists = db
    .prepare('SELECT id FROM users WHERE username = ?')
    .get('admin');
  if (exists) return;

  const hash = bcrypt.hashSync('123456', 10);
  db.prepare(
    'INSERT INTO users (username, password, create_time) VALUES (?, ?, ?)'
  ).run('admin', hash, new Date().toISOString());
  console.log('✅ 已创建默认管理员：admin / 123456');
}

// 登录：校验账号密码，签发 token
function login(username, password) {
  const user = db
    .prepare('SELECT * FROM users WHERE username = ?')
    .get(username);
  if (!user) return null;

  const match = bcrypt.compareSync(password, user.password);
  if (!match) return null;

  const token = jwt.sign(
    { uid: user.id, username: user.username },
    JWT_SECRET,
    { expiresIn: JWT_EXPIRES }
  );
  return { token, username: user.username };
}

// 鉴权中间件：校验 Authorization: Bearer <token>
function authRequired(req, res, next) {
  const header = req.headers.authorization || '';
  const token = header.startsWith('Bearer ') ? header.slice(7) : '';

  if (!token) {
    return res.status(401).json({ code: 401, msg: '未登录或缺少 token', data: null });
  }

  try {
    req.user = jwt.verify(token, JWT_SECRET);
    next();
  } catch (e) {
    return res.status(401).json({ code: 401, msg: 'token 无效或已过期', data: null });
  }
}

module.exports = { seedAdmin, login, authRequired };
