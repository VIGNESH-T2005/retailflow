import { existsSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { config } from 'dotenv';

let loaded = false;

function findEnvFile(startDirectory: string): string | undefined {
  let current = path.resolve(startDirectory);

  for (;;) {
    const candidate = path.join(current, '.env');
    if (existsSync(candidate)) {
      return candidate;
    }

    const parent = path.dirname(current);
    if (parent === current) {
      return undefined;
    }

    current = parent;
  }
}

/**
 * Loads the workspace-level .env file once. Platform-provided environment
 * variables always win because dotenv does not overwrite existing values.
 */
export function loadEnvironment(): void {
  if (loaded) {
    return;
  }

  loaded = true;

  const moduleDirectory = path.dirname(fileURLToPath(import.meta.url));
  const envFile = findEnvFile(moduleDirectory) ?? findEnvFile(process.cwd());

  if (envFile) {
    config({ path: envFile, quiet: true });
  }
}
