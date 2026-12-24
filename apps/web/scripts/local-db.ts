// Local development only: a real PostgreSQL process on loopback, no remote service.
import EmbeddedPostgres from 'embedded-postgres';
import { existsSync, readFileSync, renameSync } from 'node:fs';
import { resolve } from 'node:path';
const databaseDir = resolve('.local/postgres');
// Some suspended Linux environments retain zombie PIDs after their processes stop.
// Recover only our own cluster's lock, and only when its recorded PID is a zombie.
const pidFile = resolve(databaseDir, 'postmaster.pid');
if (process.platform === 'linux' && existsSync(pidFile)) {
  const [pid, directory] = readFileSync(pidFile, 'utf8').split('\n');
  if (/^\d+$/.test(pid) && directory === databaseDir) {
    try {
      if (/\) Z /.test(readFileSync(`/proc/${pid}/stat`, 'utf8'))) {
        renameSync(pidFile, `${pidFile}.stale-${Date.now()}`);
      }
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error;
    }
  }
}
const pg = new EmbeddedPostgres({ databaseDir, port:5432, user:'postgres', password:'postgres', persistent:true, autoRehydrateSymlinks:true, postgresFlags:['-h','127.0.0.1','-k',''], onLog:console.log, onError:console.error });
if (!existsSync(resolve(databaseDir,'PG_VERSION'))) await pg.initialise();
await pg.start();
const client = pg.getPgClient();
try {
  await client.connect();
  if (!(await client.query("SELECT 1 FROM pg_database WHERE datname='tradr'")).rowCount) await client.query('CREATE DATABASE tradr');
} finally { await client.end(); }
console.log('Local PostgreSQL ready: postgresql://postgres:postgres@localhost:5432/tradr');
for (const signal of ['SIGINT','SIGTERM'] as const) process.on(signal,()=>{void pg.stop().then(()=>process.exit(0));});
// The child process keeps this CLI alive until Ctrl+C.
