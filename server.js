// Linn Social v1 - local network server. No npm packages needed.
const http = require('http');
const fs = require('fs');
const path = require('path');
const os = require('os');
const crypto = require('crypto');

const PORT = process.env.PORT || 3000;
const PUBLIC = path.join(__dirname, 'public');
const MEDIA = path.join(__dirname, 'media');
const DATA = path.join(__dirname, 'data.json');
fs.mkdirSync(MEDIA, { recursive: true });

const db = fs.existsSync(DATA)
  ? JSON.parse(fs.readFileSync(DATA, 'utf8'))
  : { users: [], posts: [], chats: [], seq: 0 };
const save = () => {
  fs.writeFileSync(DATA + '.tmp', JSON.stringify(db));
  fs.renameSync(DATA + '.tmp', DATA);
};

const sessions = new Map(); // token -> user id
const failures = new Map(); // ip -> { n, until }
const TYPES = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8', '.mp4': 'video/mp4', '.webm': 'video/webm',
  '.mp3': 'audio/mpeg', '.m4a': 'audio/mp4'
};

const send = (res, code, obj) => {
  res.writeHead(code, { 'Content-Type': 'application/json; charset=utf-8' });
  res.end(JSON.stringify(obj));
};
const hash = (pw, salt) => crypto.scryptSync(pw, salt, 32).toString('hex');
const isLocal = ip => ['127.0.0.1', '::1', '::ffff:127.0.0.1'].includes(ip);

function body(req) {
  return new Promise((resolve, reject) => {
    let raw = '';
    req.setEncoding('utf8');
    req.on('data', c => {
      raw += c;
      if (raw.length > 20000) { reject(new Error('too large')); req.destroy(); }
    });
    req.on('end', () => {
      try { resolve(JSON.parse(raw || '{}') || {}); } catch (e) { reject(e); }
    });
    req.on('error', reject);
  });
}

function currentUser(token) {
  const user = db.users.find(u => u.id === sessions.get(token));
  return user && !user.blocked ? user : null;
}

function serveFile(req, res, root, name) {
  const file = path.join(root, name);
  if (!file.startsWith(root + path.sep)) return send(res, 403, { error: 'forbidden' });
  fs.stat(file, (err, st) => {
    if (err || !st.isFile()) return send(res, 404, { error: 'not found' });
    const headers = {
      'Content-Type': TYPES[path.extname(file).toLowerCase()] || 'application/octet-stream',
      'Accept-Ranges': 'bytes'
    };
    let start = 0, end = st.size - 1, code = 200;
    const m = /^bytes=(\d*)-(\d*)$/.exec(req.headers.range || '');
    if (m && (m[1] || m[2])) {
      if (m[1]) { start = +m[1]; if (m[2]) end = Math.min(+m[2], end); }
      else start = Math.max(st.size - +m[2], 0);
      if (start > end) {
        res.writeHead(416, { 'Content-Range': `bytes */${st.size}` });
        return res.end();
      }
      code = 206;
      headers['Content-Range'] = `bytes ${start}-${end}/${st.size}`;
    }
    headers['Content-Length'] = Math.max(end - start + 1, 0);
    res.writeHead(code, headers);
    if (!st.size) return res.end();
    fs.createReadStream(file, { start, end }).on('error', () => res.destroy()).pipe(res);
  });
}

async function api(req, res, url) {
  const ip = req.socket.remoteAddress;
  const route = req.method + ' ' + url.pathname;

  if (route === 'POST /api/register' || route === 'POST /api/login') {
    const b = await body(req);
    const name = String(b.name || '').trim();
    const pw = String(b.password || '');
    if (!name || name.length > 30 || pw.length < 6) return send(res, 400, { error: 'name / password (6+)' });
    const fail = failures.get(ip) || { n: 0, until: 0 };
    if (fail.until > Date.now()) return send(res, 429, { error: 'wait 1 minute' });
    let user = db.users.find(u => u.name.toLowerCase() === name.toLowerCase());
    if (route.endsWith('register')) {
      if (user) return send(res, 409, { error: 'name taken' });
      const salt = crypto.randomBytes(16).toString('hex');
      // Only an account created on the Host device itself becomes Host.
      const role = isLocal(ip) && !db.users.some(u => u.role === 'host') ? 'host' : 'user';
      user = { id: ++db.seq, name, salt, hash: hash(pw, salt), role };
      db.users.push(user);
      save();
    } else if (!user || user.blocked || user.hash !== hash(pw, user.salt)) {
      fail.n++;
      if (fail.n >= 5) { fail.n = 0; fail.until = Date.now() + 60000; }
      failures.set(ip, fail);
      return send(res, 401, { error: 'wrong name or password' });
    }
    failures.delete(ip);
    const token = crypto.randomBytes(24).toString('hex');
    sessions.set(token, user.id);
    return send(res, 200, { token, name: user.name, role: user.role });
  }

  const user = currentUser(req.headers.authorization);
  if (!user) return send(res, 401, { error: 'login required' });

  if (route === 'GET /api/state') {
    const videos = fs.readdirSync(MEDIA).filter(f => /\.(mp4|webm|mp3|m4a)$/i.test(f));
    return send(res, 200, { me: { name: user.name, role: user.role }, posts: db.posts, chats: db.chats, videos });
  }

  if (route === 'POST /api/posts' || route === 'POST /api/chats') {
    const text = String((await body(req)).text || '').trim().slice(0, 1000);
    if (!text) return send(res, 400, { error: 'empty' });
    const list = route.endsWith('posts') ? db.posts : db.chats;
    list.push({ id: ++db.seq, userId: user.id, name: user.name, text, time: Date.now() });
    if (list.length > 500) list.shift();
    save();
    return send(res, 200, { ok: true });
  }

  // Host only: delete a post, or block the person who wrote it.
  if (route === 'POST /api/moderate') {
    if (user.role !== 'host') return send(res, 403, { error: 'host only' });
    const b = await body(req);
    const list = b.type === 'chats' ? db.chats : db.posts;
    const i = list.findIndex(x => x.id === b.id);
    if (i < 0) return send(res, 404, { error: 'not found' });
    if (b.block) {
      const target = db.users.find(u => u.id === list[i].userId);
      if (target && target.role !== 'host') target.blocked = true;
    }
    list.splice(i, 1);
    save();
    return send(res, 200, { ok: true });
  }

  send(res, 404, { error: 'not found' });
}

http.createServer((req, res) => {
  Promise.resolve().then(() => {
    const url = new URL(req.url, 'http://local');
    if (url.pathname.startsWith('/api/')) return api(req, res, url);
    if (url.pathname.startsWith('/media/')) {
      // <video> tags cannot send headers, so the token comes in the URL.
      if (!currentUser(url.searchParams.get('token'))) return send(res, 401, { error: 'login required' });
      return serveFile(req, res, MEDIA, decodeURIComponent(url.pathname.slice(7)));
    }
    serveFile(req, res, PUBLIC, url.pathname === '/' ? 'index.html' : decodeURIComponent(url.pathname.slice(1)));
  }).catch(() => { if (!res.headersSent) send(res, 400, { error: 'bad request' }); });
}).listen(PORT, '0.0.0.0', () => {
  console.log(`Host device: http://localhost:${PORT}`);
  Object.values(os.networkInterfaces()).flat()
    .filter(n => n && n.family === 'IPv4' && !n.internal)
    .forEach(n => console.log(`Users:       http://${n.address}:${PORT}`));
});
