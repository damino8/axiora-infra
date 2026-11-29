const Redis = require('ioredis');

const url = process.env.REDIS_URL || 'redis://localhost:6379';
const redis = new Redis(url);
const blocker = new Redis(url); // connexion dédiée au BRPOP bloquant
const WORK_MS = Number(process.env.WORK_MS) || 3000;
const FAIL_RATE = Number(process.env.FAIL_RATE) || 0.2;
const MAX_ATTEMPTS = 3;
const me = process.env.HOSTNAME || 'local';

let running = true;
process.on('SIGTERM', () => { running = false; });

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function main() {
  console.log(`worker ${me} démarré (WORK_MS=${WORK_MS}, FAIL_RATE=${FAIL_RATE})`);
  while (running) {
    try {
      const r = await blocker.brpop('queue', 5);
      if (!r) continue;
      const id = r[1];
      const key = `job:${id}`;
      const attempts = await redis.hincrby(key, 'attempts', 1);
      await redis.hset(key, { status: 'processing', worker: me });

      await sleep(WORK_MS); // simulation de la génération d'image

      if (Math.random() < FAIL_RATE) {
        if (attempts >= MAX_ATTEMPTS) {
          await redis.hset(key, { status: 'failed' });
          await redis.incr('stats:failed');
          console.log(`job ${id} échec définitif`);
        } else {
          await redis.hset(key, { status: 'retrying' });
          await redis.incr('stats:retries');
          await sleep(1000 * 2 ** attempts); // backoff exponentiel
          await redis.lpush('queue', id);
        }
        continue;
      }

      await redis.hset(key, {
        status: 'done',
        result: `https://example.invalid/fake-image/${id}.png`,
        finishedAt: Date.now(),
      });
      await redis.incr('stats:done');
      console.log(`job ${id} terminé`);
    } catch (e) {
      console.error('erreur worker', e.message);
      await sleep(1000);
    }
  }
  process.exit(0);
}

main();
