import { assertProductionEnvironment } from '../src/server/deployment';
try {
  assertProductionEnvironment(process.env);
  console.log('Configuration de production valide. Aucun secret affiché.');
} catch (error) {
  console.error(error instanceof Error ? error.message : 'Configuration de production invalide.');
  process.exitCode = 1;
}
