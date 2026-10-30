import { createBroker } from './broker.js';
const broker = createBroker();
let stopping = false;
async function stop() {
  if (stopping) return;
  stopping = true;
  await broker.stop();
  process.exitCode = 0;
}
process.on('SIGINT', stop);
process.on('SIGTERM', stop);
try {
  await broker.start();
} catch (error) {
  console.error('No se pudo iniciar el API:', error.message);
  await broker.stop();
  process.exitCode = 1;
}
