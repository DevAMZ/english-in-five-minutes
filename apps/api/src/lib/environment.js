import dotenv from 'dotenv';
import path from 'node:path';

export function loadApiEnvironment(directory, env = process.env) {
  const explicit = env.API_ENV_FILE?.trim();
  const file = path.resolve(directory, explicit || '.env');
  const result = dotenv.config({ path: file, processEnv: env, quiet: true });
  if (result.error && explicit) {
    throw new Error(
      'No se pudo leer API_ENV_FILE. Revisa el archivo de configuración seleccionado.',
    );
  }
  return file;
}
