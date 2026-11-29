const http = require('http');
const crypto = require('crypto');
const Redis = require('ioredis');

const redis = new Redis(process.env.REDIS_URL || 'redis://localhost:6379');
const QUOTA = Number(process.env.QUOTA) || 20;

function send(res, code, obj) {
  res.writeHead(code, { 'Content-Type': 'application/json' });
  res.end(JSON.stringify(obj));
}

async function readBody(req) {
  let data = '';
  for await (const chunk of req) data += chunk;
  try { return JSON.parse(data || '{}'); } catch { return null; }
}

const server = http.createServer(async (req, res) => {
  try {
    if (req.method === 'GET' && req.url === '/health') return send(res, 200, { status: 'ok' });

    if (req.method === 'GET' && req.url === '/stats') {
      const [queued, done, failed, retries] = await Promise.all([
        redis.llen('queue'),
        redis.get('stats:done'),
        redis.get('stats:failed'),
        redis.get('stats:retries'),
      ]);
      return send(res, 200, {
        queued,
        done: Number(done || 0),
        failed: Number(failed || 0),
        retries: Number(retries || 0),
      });
    }

    if (req.method === 'POST' && req.url === '/jobs') {
      const b = await readBody(req);
      if (!b || typeof b.userId !== 'string' || typeof b.prompt !== 'string') {
        return send(res, 400, { error: 'userId et prompt (texte) requis' });
      }
      const day = new Date().toISOString().slice(0, 10);
      const qkey = `quota:${b.userId}:${day}`;
      const n = await redis.incr(qkey);
      if (n === 1) await redis.expire(qkey, 86400);
      if (n > QUOTA) return send(res, 429, { error: 'quota journalier atteint', quota: QUOTA });

      const id = crypto.randomUUID();
      await redis.hset(`job:${id}`, {
        status: 'queued',
        userId: b.userId,
        prompt: b.prompt.slice(0, 200),
        attempts: 0,
        createdAt: Date.now(),
      });
      await redis.lpush('queue', id);
      return send(res, 202, { id, status: 'queued' });
    }

    const m = req.url.match(/^\/jobs\/([0-9a-f-]+)$/);
    if (req.method === 'GET' && m) {
      const job = await redis.hgetall(`job:${m[1]}`);
      if (!job || !job.status) return send(res, 404, { error: 'job introuvable' });
      return send(res, 200, job);
    }

    return send(res, 404, { error: 'not found' });
  } catch (e) {
    console.error(e);
    return send(res, 500, { error: 'erreur interne' });
  }
});

server.listen(4000, () => console.log('queue-api sur :4000'));
