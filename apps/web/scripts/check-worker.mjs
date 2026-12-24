import { stat } from 'node:fs/promises';
try {
  const file=await stat(process.env.TRADR_WORKER_HEARTBEAT ?? '.runtime/worker-heartbeat');
  if (Date.now()-file.mtimeMs>30000) process.exitCode=1;
} catch { process.exitCode=1; }
