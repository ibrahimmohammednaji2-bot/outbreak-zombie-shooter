/*
 * Where the server keeps its accounts, sessions and orders.
 *
 *   DATABASE_URL set → a table in that Postgres database. This is what a free
 *                      host needs: Render's free servers lose their disk every
 *                      time they restart or go to sleep, which would wipe every
 *                      account. Neon's free Postgres keeps them for good.
 *   otherwise        → a JSON file (DATA_FILE, or server/data.json), for running
 *                      the server on a PC, or on a host with a real disk.
 *
 * The server keeps a copy of everything in memory, `db`, loaded once at
 * startup, and reads from that. Every change is written as the row it
 * changed — one account, one session, one order — and every write returns a
 * promise, which the server waits on before it tells a player "saved". So a
 * write that fails is answered as a failure, never as a success that quietly
 * vanishes on the next restart.
 *
 * Writes to the same row happen in the order they were asked for; writes to
 * different rows do not wait on each other, so one row that will not go in
 * can never hold up anyone else's.
 *
 * Each row is kept as text holding JSON, not as Postgres's jsonb. jsonb
 * refuses a few things JSON allows (\u0000, half of an emoji), and one
 * refused row used to stop every write after it.
 */
import fs from "node:fs";

export const COLLECTIONS = ["users", "sessions", "orders", "pending"];

/*
 * Collections with no prototype: an account called "constructor" or
 * "__proto__" is then just a name, not something every plain object
 * already has.
 */
const bag = (from) => Object.assign(Object.create(null), from ?? {});
const empty = () => Object.fromEntries(COLLECTIONS.map((c) => [c, bag()]));

/** `pgModule` is only for a test to hand in a stand-in database; the server never passes it. */
export async function openStore({ databaseUrl, file, pgModule }) {
  return databaseUrl ? openPostgres(databaseUrl, pgModule) : openFile(file);
}

/** One promise per row, so writes to a row line up and writes to different rows do not. */
function rowQueue() {
  const chains = new Map();
  const all = new Set();
  return {
    run(key, job) {
      const prev = chains.get(key) ?? Promise.resolve();
      const p = prev.catch(() => {}).then(job);
      chains.set(key, p);
      all.add(p);
      p.catch(() => {}).finally(() => {
        all.delete(p);
        if (chains.get(key) === p) chains.delete(key);
      });
      // a caller that does not wait cannot crash the server with a failure
      // the collection only: a key is an account name or a session token, and neither belongs in a log
      p.catch((e) => console.error(`database write failed (${String(key).split("/")[0]}):`, e.message));
      return p;
    },
    /** Every write asked for so far, finished (for a clean shutdown). */
    idle: () => Promise.allSettled([...all]),
  };
}

function openFile(file) {
  let data = empty();
  const q = rowQueue();
  // the whole file each time: this is for one PC, not for a crowd
  const writeAll = () => {
    const tmp = `${file}.tmp`;
    fs.writeFileSync(tmp, JSON.stringify(data, null, 2));
    fs.renameSync(tmp, file); // atomic, so a crash cannot half-write it
  };
  /*
   * Make a change, write the file, and if the file will not take it, undo
   * the change here too — or the next get() would hand back, as stored,
   * something that never reached the disk.
   */
  const commit = (change) => {
    const before = Object.fromEntries(COLLECTIONS.map((c) => [c, data[c]]));
    for (const c of COLLECTIONS) data[c] = bag(data[c]);
    change();
    try {
      writeAll();
    } catch (e) {
      Object.assign(data, before);
      throw e;
    }
  };
  return {
    kind: `file (${file})`,
    async load() {
      try {
        const raw = JSON.parse(fs.readFileSync(file, "utf8"));
        data = Object.fromEntries(COLLECTIONS.map((c) => [c, bag(raw[c])]));
      } catch {
        data = empty();
      }
      // the server's copy and the file's are separate objects, so a change is only
      // in the file once it has been put
      return Object.fromEntries(COLLECTIONS.map((c) => [c, bag(JSON.parse(JSON.stringify(data[c])))]));
    },
    put(coll, id, value) {
      const copy = structuredClone(value);
      return q.run("file", async () => commit(() => (data[coll][id] = copy)));
    },
    async insert(coll, id, value) {
      const copy = structuredClone(value);
      let made = false;
      await q.run("file", async () => {
        if (Object.hasOwn(data[coll], id)) return;
        commit(() => (data[coll][id] = copy));
        made = true;
      });
      return made;
    },
    remove(coll, id) {
      return q.run("file", async () => {
        if (!Object.hasOwn(data[coll], id)) return;
        commit(() => delete data[coll][id]);
      });
    },
    removeSessionsOf(userId) {
      return q.run("file", async () =>
        commit(() => {
          for (const [t, who] of Object.entries(data.sessions)) if (who === userId) delete data.sessions[t];
        }),
      );
    },
    async get(coll, id) {
      return Object.hasOwn(data[coll], id) ? structuredClone(data[coll][id]) : null;
    },
    idle: q.idle,
  };
}

/*
 * The first contact with the database is allowed to be slow. A free Neon
 * branch nobody has used for a day is archived and only comes back on the
 * next connection, and a compute that scaled to zero has to start first;
 * Neon's advice for both is to retry with backoff. Without this one slow
 * first connection rejected the top-level await in server.js, and the process
 * exited before it ever listened — on the very request that had woken Render.
 * A password or database name that is simply wrong will not fix itself, so
 * those fail at once rather than after the whole wait.
 */
const FIRST_CONTACT_WAIT = 45_000;
const PERMANENT = new Set(["28P01", "28000", "3D000", "42501"]); // bad password, no such role or database, no permission
async function patiently(what, job, wait = FIRST_CONTACT_WAIT) {
  const started = Date.now();
  for (let attempt = 1, pause = 2_000; ; attempt++, pause = Math.min(pause * 2, 8_000)) {
    try {
      return await job();
    } catch (e) {
      const left = wait - (Date.now() - started);
      if (PERMANENT.has(e?.code) || left < 1_000) throw e;
      const nap = Math.min(pause, left);
      console.warn(`database ${what}: attempt ${attempt} failed (${e?.code ?? e?.message}) — trying again in ${Math.round(nap / 1000)} s`);
      await new Promise((ok) => setTimeout(ok, nap));
    }
  }
}

async function openPostgres(url, pgModule) {
  const pg = pgModule ?? (await import("pg")).default;
  const local = /localhost|127\.0\.0\.1|sslmode=disable/.test(url);
  const pool = new pg.Pool({
    connectionString: url,
    ssl: local ? false : { rejectUnauthorized: true },
    max: 4,
    // a database that does not answer is a failed write, not a server that hangs for ever
    connectionTimeoutMillis: 15_000,
    query_timeout: 20_000,
    keepAlive: true,
  });
  // Neon closes idle connections; without a listener that error would end the process
  pool.on("error", (e) => console.error("database connection error:", e.message));

  // every step here is safe to run twice, which is what lets the whole of it be retried
  await patiently("setup", async () => {
    await pool.query("create table if not exists za_docs (coll text not null, id text not null, data text not null, primary key (coll, id))");
    // a table made by an earlier version kept jsonb: turn it into text once
    const { rows: cols } = await pool.query(
      "select data_type from information_schema.columns where table_name = 'za_docs' and column_name = 'data'",
    );
    if (cols[0] && cols[0].data_type !== "text") {
      await pool.query("alter table za_docs alter column data type text using data::text");
    }
  });

  const q = rowQueue();
  const key = (coll, id) => `${coll}/${id}`;

  return {
    kind: "postgres",
    async load() {
      const db = empty();
      const { rows } = await patiently("load", () => pool.query("select coll, id, data from za_docs"));
      for (const r of rows) {
        if (!db[r.coll]) db[r.coll] = bag();
        try {
          db[r.coll][r.id] = JSON.parse(r.data);
        } catch {
          console.error(`unreadable row in ${r.coll} skipped`);
        }
      }
      return db;
    },
    put(coll, id, value) {
      const json = JSON.stringify(value);
      return q.run(key(coll, id), () =>
        pool.query(
          "insert into za_docs (coll, id, data) values ($1, $2, $3) on conflict (coll, id) do update set data = excluded.data",
          [coll, id, json],
        ),
      );
    },
    /** Only if nothing has that id yet — in the database, whatever this server's memory thinks. */
    async insert(coll, id, value) {
      const json = JSON.stringify(value);
      const r = await q.run(key(coll, id), () =>
        pool.query("insert into za_docs (coll, id, data) values ($1, $2, $3) on conflict (coll, id) do nothing", [coll, id, json]),
      );
      return r.rowCount === 1;
    },
    remove(coll, id) {
      return q.run(key(coll, id), () => pool.query("delete from za_docs where coll = $1 and id = $2", [coll, id]));
    },
    removeSessionsOf(userId) {
      return q.run(`sessions-of/${userId}`, () =>
        pool.query("delete from za_docs where coll = 'sessions' and data = $1", [JSON.stringify(userId)]),
      );
    },
    /** The row as the database has it now — for a name or a token this server has not seen. */
    async get(coll, id) {
      const { rows } = await pool.query("select data from za_docs where coll = $1 and id = $2", [coll, id]);
      if (!rows[0]) return null;
      try {
        return JSON.parse(rows[0].data);
      } catch {
        return null;
      }
    },
    idle: q.idle,
  };
}
