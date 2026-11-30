const http = require('http');
const crypto = require('crypto');
const Redis = require('ioredis');

const redis = new Redis(process.env.REDIS_URL || 'redis://localhost:6379');
const QUOTA = Number(process.env.QUOTA) || 20;
const SECRET = process.env.AUTH_SECRET;
const MAX_BODY = 4096;
const RATE_LIMIT = Number(process.env.RATE_LIMIT) || 60; // requetes/min/IP

if (!SECRET || SECRET.length < 16) {
  console.error('AUTH_SECRET manquant ou trop court');
  process.exit(1);
}

function send(res, code, obj) {
  res.writeHead(code, { 'Content-Type': 'application/json' });
  res.end(JSON.stringify(obj));
}

function b64(buf) {
  return Buffer.from(buf).toString('base64url');
}

// Jeton : base64url(payload).base64url(hmac)
function verify(token) {
  if (typeof token !== 'string') return null;
  const parts = token.split('.');
  if (parts.length !== 2) return null;
  const expected = crypto.createHmac('sha256', SECRET).update(parts[0]).digest();
  let given;
  try { given = Buffer.from(parts[1], 'base64url'); } catch { return null; }
  if (given.length !== expected.length || !crypto.timingSafeEqual(given, expected)) return null;
  try {
    const p = JSON.parse(Buffer.from(parts[0], 'base64url').toString());
    if (typeof p.sub !== 'string' || !p.sub || p.sub.length > 64) return null;
    if (typeof p.exp !== 'number' || p.exp * 1000 < Date.now()) return null;
    return p;
  } catch { return null; }
}

async function readBody(req) {
  let size = 0;
  const chunks = [];
  for await (const c of req) {
    size += c.length;
    if (size > MAX_BODY) return { tooLarge: true };
    chunks.push(c);
  }
  try { return { data: JSON.parse(Buffer.concat(chunks).toString() || '{}') }; }
  catch { return { data: null }; }
}

async function rateLimited(ip) {
  const key = `rate:${ip}:${Math.floor(Date.now() / 60000)}`;
  const n = await redis.incr(key);
  if (n === 1) await redis.expire(key, 70);
  return n > RATE_LIMIT;
}

const server = http.createServer(async (req, res) => {
  try {
    if (req.method === 'GET' && req.url === '/health') return send(res, 200, { status: 'ok' });

    const ip = req.socket.remoteAddress || 'unknown';
    if (await rateLimited(ip)) return send(res, 429, { error: 'trop de requetes' });

    if (req.method === 'GET' && req.url === '/stats') {
      const [queued, done, failed, retries] = await Promise.all([
        redis.llen('queue'), redis.get('stats:done'), redis.get('stats:failed'), redis.get('stats:retries'),
      ]);
      return send(res, 200, { queued, done: Number(done || 0), failed: Number(failed || 0), retries: Number(retries || 0) });
    }

    // Toutes les routes /jobs exigent un jeton valide
    if (req.url.startsWith('/jobs')) {
      const h = req.headers['authorization'] || '';
      const user = verify(h.startsWith('Bearer ') ? h.slice(7) : '');
      if (!user) return send(res, 401, { error: 'authentification requise' });

      if (req.method === 'POST' && req.url === '/jobs') {
        const b = await readBody(req);
        if (b.tooLarge) return send(res, 413, { error: 'corps trop volumineux' });
        if (!b.data || typeof b.data.prompt !== 'string' || !b.data.prompt.trim()) {
          return send(res, 400, { error: 'prompt (texte) requis' });
        }
        const day = new Date().toISOString().slice(0, 10);
        const qkey = `quota:${user.sub}:${day}`;
        const n = await redis.incr(qkey);
        if (n === 1) await redis.expire(qkey, 86400);
        if (n > QUOTA) return send(res, 429, { error: 'quota journalier atteint', quota: QUOTA });

        const id = crypto.randomUUID();
        await redis.hset(`job:${id}`, {
          status: 'queued', userId: user.sub, prompt: b.data.prompt.slice(0, 200), attempts: 0, createdAt: Date.now(),
        });
        await redis.lpush('queue', id);
        return send(res, 202, { id, status: 'queued' });
      }

      const m = req.url.match(/^\/jobs\/([0-9a-f-]+)$/);
      if (req.method === 'GET' && m) {
        const job = await redis.hgetall(`job:${m[1]}`);
        // un utilisateur ne voit que ses propres jobs
        if (!job || !job.status || job.userId !== user.sub) return send(res, 404, { error: 'job introuvable' });
        return send(res, 200, job);
      }
    }

    return send(res, 404, { error: 'not found' });
  } catch (e) {
    console.error(e.message);
    return send(res, 500, { error: 'erreur interne' });
  }
});

server.listen(4000, () => console.log('queue-api sur :4000'));
