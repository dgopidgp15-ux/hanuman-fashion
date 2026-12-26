const http = require('http');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const store = require('./db');

const ROOT = __dirname;
const PUB = path.join(ROOT, 'public');
const MAX_BODY_BYTES = 10 * 1024 * 1024;

async function adminOk(req) {
  const h = req.headers.authorization || '';
  if (!h.startsWith('Bearer ')) return false;
  return store.hasSession(h.slice(7));
}

const mime = {
  '.html': 'text/html',
  '.css': 'text/css',
  '.js': 'text/javascript',
  '.json': 'application/json',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.gif': 'image/gif',
  '.svg': 'image/svg+xml',
  '.ico': 'image/x-icon'
};

function send(res, status, data, type = 'application/json', extraHeaders = {}) {
  res.writeHead(status, { 'Content-Type': type, 'Access-Control-Allow-Origin': '*', ...extraHeaders });
  if (Buffer.isBuffer(data) || typeof data === 'string') {
    res.end(data);
  } else {
    res.end(JSON.stringify(data));
  }
}

function body(req) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let total = 0;
    req.on('data', c => {
      total += c.length;
      if (total > MAX_BODY_BYTES) {
        const err = new Error('Request payload too large.');
        err.statusCode = 413;
        reject(err);
        req.destroy();
        return;
      }
      chunks.push(c);
    });
    req.on('end', () => {
      try {
        const s = Buffer.concat(chunks).toString('utf8');
        resolve(s ? JSON.parse(s) : {});
      } catch (e) {
        e.statusCode = 400;
        reject(e);
      }
    });
    req.on('error', reject);
  });
}

const server = http.createServer(async (req, res) => {
  const u = new URL(req.url, 'http://localhost');
  const p = decodeURIComponent(u.pathname);

  try {
    if (p === '/api/health' && req.method === 'GET') {
      return send(res, 200, { ok: true, db: store.getMode() });
    }

    if (p === '/api/admin/login' && req.method === 'POST') {
      const x = await body(req);
      const a = await store.getAdmin();
      const uIn = String(x.username ?? '').trim().toLowerCase();
      const uReal = String(a?.username ?? '').trim().toLowerCase();
      const pIn = String(x.password ?? '');
      if (!uIn || !pIn) return send(res, 400, { error: 'Username and password are required.' });
      if (!a || uIn !== uReal || !store.verifyAdminPassword(pIn, a)) {
        return send(res, 401, { error: 'Invalid username or password.' });
      }
      const token = await store.createSession(a.username);
      return send(res, 200, { token });
    }

    if (p === '/api/admin/forgot' && req.method === 'POST') {
      const x = await body(req);
      const a = await store.getAdmin();
      const uIn = String(x.username ?? '').trim().toLowerCase();
      const uReal = String(a?.username ?? '').trim().toLowerCase();
      const pinIn = store.normalizePin(x.recoveryPin);
      const newPass = String(x.newPassword ?? '');
      if (!uIn) return send(res, 400, { error: 'Username is required.' });
      if (!pinIn) return send(res, 400, { error: 'Recovery PIN is required.' });
      if (!a || uIn !== uReal) return send(res, 400, { error: 'Username does not match the admin account.' });
      if (!store.verifyAdminPin(pinIn, a)) {
        return send(res, 400, { error: 'Incorrect recovery PIN. Please check and try again.' });
      }
      if (newPass.length < 6) return send(res, 400, { error: 'New password must be at least 6 characters.' });
      await store.updateAdminCredentials(a.username, { newPassword: newPass });
      await store.clearSessions();
      return send(res, 200, { message: 'Password reset successfully. You can now log in with your new password.' });
    }

    if (p === '/api/admin/change-credentials' && req.method === 'POST') {
      if (!(await adminOk(req))) return send(res, 401, { error: 'Admin login required.' });
      const x = await body(req);
      const a = await store.getAdmin();
      const cur = String(x.currentPassword ?? '');
      if (!cur) return send(res, 400, { error: 'Current password is required.' });
      if (!store.verifyAdminPassword(cur, a)) {
        return send(res, 400, { error: 'Current password is incorrect.' });
      }
      const newPass = String(x.newPassword ?? '');
      const newPin = store.normalizePin(x.newRecoveryPin);
      if (!newPass && !newPin) {
        return send(res, 400, { error: 'Enter a new password or a new recovery PIN to update.' });
      }
      if (newPass && newPass.length < 6) {
        return send(res, 400, { error: 'New password must be at least 6 characters.' });
      }
      if (newPin && newPin.length < 4) {
        return send(res, 400, { error: 'Recovery PIN must be at least 4 characters.' });
      }
      await store.updateAdminCredentials(a.username, {
        newPassword: newPass || undefined,
        newRecoveryPin: newPin || undefined
      });
      const currentToken = (req.headers.authorization || '').slice(7);
      await store.clearSessions(currentToken);
      return send(res, 200, { message: 'Admin security settings updated successfully.' });
    }

    if (p === '/api/products' && req.method === 'GET') {
      return send(res, 200, await store.getProducts());
    }

    if (p === '/api/products' && req.method === 'POST') {
      if (!(await adminOk(req))) return send(res, 401, { error: 'Admin login required' });
      const x = await body(req);
      if (!x.name || !x.price) return send(res, 400, { error: 'Name and price required' });
      const created = await store.createProduct(x);
      return send(res, 200, created);
    }

    const m = p.match(/^\/api\/products\/([^/]+)$/);
    if (m) {
      if ((req.method === 'PUT' || req.method === 'DELETE') && !(await adminOk(req))) {
        return send(res, 401, { error: 'Admin login required' });
      }
      const id = decodeURIComponent(m[1]);
      if (req.method === 'PUT') {
        const updated = await store.updateProduct(id, await body(req));
        if (!updated) return send(res, 404, { error: 'Not found' });
        return send(res, 200, updated);
      }
      if (req.method === 'DELETE') {
        const removed = await store.deleteProduct(id);
        if (!removed) return send(res, 404, { error: 'Not found' });
        res.writeHead(204);
        return res.end();
      }
    }

    if (p === '/api/orders' && req.method === 'GET') {
      if (!(await adminOk(req))) return send(res, 401, { error: 'Admin login required' });
      return send(res, 200, await store.getOrders());
    }

    if (p === '/api/orders' && req.method === 'POST') {
      const order = await store.createOrder(await body(req));
      return send(res, 200, order);
    }

    if (p === '/api/upload' && req.method === 'POST') {
      if (!(await adminOk(req))) return send(res, 401, { error: 'Admin login required' });
      const x = await body(req);
      if (!x.data) return send(res, 400, { error: 'No image data provided' });
      let buffer;
      let ext = '.jpg';
      let contentType = 'image/jpeg';
      const imgMatch = x.data.match(/^data:([A-Za-z-+\/]+);base64,(.+)$/);
      if (imgMatch) {
        const mimeType = imgMatch[1].toLowerCase();
        buffer = Buffer.from(imgMatch[2], 'base64');
        if (mimeType.includes('png')) { ext = '.png'; contentType = 'image/png'; }
        else if (mimeType.includes('webp')) { ext = '.webp'; contentType = 'image/webp'; }
        else if (mimeType.includes('gif')) { ext = '.gif'; contentType = 'image/gif'; }
        else if (mimeType.includes('svg')) { ext = '.svg'; contentType = 'image/svg+xml'; }
        else if (mimeType.includes('jpeg') || mimeType.includes('jpg')) { ext = '.jpg'; contentType = 'image/jpeg'; }
      } else {
        buffer = Buffer.from(x.data, 'base64');
        if (x.filename) ext = path.extname(x.filename).toLowerCase() || '.jpg';
        contentType = mime[ext] || 'image/jpeg';
      }
      const fname = 'prod_' + Date.now() + '_' + crypto.randomBytes(4).toString('hex') + ext;
      await store.saveUpload({ filename: fname, contentType, buffer });
      return send(res, 200, { url: '/uploads/' + fname, filename: fname });
    }

    const upMatch = p.match(/^\/uploads\/([^/]+)$/);
    if (upMatch && req.method === 'GET') {
      const filename = path.basename(upMatch[1]);
      const uploaded = await store.getUpload(filename);
      if (uploaded) {
        return send(res, 200, uploaded.data, uploaded.contentType, {
          'Cache-Control': 'public, max-age=31536000, immutable'
        });
      }
    }

    const file = p === '/' ? '/index.html' : p;
    let fp = path.normalize(path.join(PUB, file));
    if (fs.existsSync(fp) && fs.statSync(fp).isDirectory()) fp = path.join(fp, 'index.html');
    if (!fp.startsWith(PUB) || !fs.existsSync(fp) || fs.statSync(fp).isDirectory()) {
      return send(res, 404, 'Not found', 'text/plain');
    }
    send(res, 200, fs.readFileSync(fp), mime[path.extname(fp).toLowerCase()] || 'application/octet-stream');
  } catch (e) {
    send(res, e.statusCode || 500, { error: e.message });
  }
});

const PORT = process.env.PORT || 3000;

async function start() {
  await store.initDb();
  server.listen(PORT, '0.0.0.0', () => {
    console.log(`Hanuman Fashion: http://localhost:${PORT} and http://127.0.0.1:${PORT} (db: ${store.getMode()})`);
  });
}

let shuttingDown = false;
async function shutdown(signal) {
  if (shuttingDown) return;
  shuttingDown = true;
  console.log(`\nReceived ${signal}, shutting down...`);
  server.close(async () => {
    try {
      await store.closeDb();
    } finally {
      process.exit(0);
    }
  });
}

process.on('SIGTERM', () => shutdown('SIGTERM'));
process.on('SIGINT', () => shutdown('SIGINT'));

start().catch(err => {
  console.error('[DB] Failed to start server:', err);
  process.exit(1);
});
