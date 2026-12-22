// Small helpers that keep yt-dlp from being spawned without bound.

export class BusyError extends Error {
  constructor() {
    super("Server is busy");
    this.name = "BusyError";
  }
}

/**
 * Run at most `max` jobs at once. With `newestFirst`, the most recent request
 * is served first, so the song you just clicked does not wait behind songs you
 * already skipped past.
 */
export function createLimiter(max, { newestFirst = false, maxQueue = 40 } = {}) {
  let active = 0;
  const queue = [];

  const pump = () => {
    while (active < max && queue.length) {
      const job = newestFirst ? queue.pop() : queue.shift();
      active += 1;
      job();
    }
  };

  return function limit(task) {
    return new Promise((resolve, reject) => {
      if (queue.length >= maxQueue) {
        reject(new BusyError());
        return;
      }
      queue.push(() => {
        Promise.resolve()
          .then(task)
          .then(resolve, reject)
          .finally(() => {
            active -= 1;
            pump();
          });
      });
      pump();
    });
  };
}

/** Cache with expiry. Concurrent callers for the same key share one load. */
export function createTtlCache({ ttlMs, max = 200 }) {
  const values = new Map();
  const pending = new Map();

  return function cached(key, load, ttlFor) {
    const hit = values.get(key);
    if (hit && hit.expires > Date.now()) return Promise.resolve(hit.value);
    const running = pending.get(key);
    if (running) return running;

    const promise = Promise.resolve()
      .then(load)
      .then((value) => {
        const ttl = ttlFor ? ttlFor(value) : ttlMs;
        values.delete(key);
        values.set(key, { value, expires: Date.now() + ttl });
        while (values.size > max) values.delete(values.keys().next().value);
        return value;
      })
      .finally(() => pending.delete(key));

    pending.set(key, promise);
    return promise;
  };
}

/** Run `worker` over `items` with a fixed concurrency, keeping item order. */
export async function mapWithConcurrency(items, concurrency, worker) {
  const out = new Array(items.length);
  let next = 0;
  const runners = Array.from({ length: Math.min(concurrency, items.length) }, async () => {
    while (next < items.length) {
      const index = next++;
      out[index] = await worker(items[index], index);
    }
  });
  await Promise.all(runners);
  return out;
}
