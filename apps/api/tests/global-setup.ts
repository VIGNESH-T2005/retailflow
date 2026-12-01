import { execFileSync } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const testDatabaseUrl =
  process.env.TEST_DATABASE_URL ??
  'postgresql://retailflow:retailflow@localhost:5432/retailflow_test?schema=public';

export default function setup(): void {
  const repositoryRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../..');
  const prismaCli = path.resolve(repositoryRoot, 'node_modules/prisma/build/index.js');

  try {
    execFileSync(
      process.execPath,
      [prismaCli, 'migrate', 'deploy', '--config', 'apps/api/prisma7.config.ts'],
      {
        cwd: repositoryRoot,
        env: { ...process.env, DATABASE_URL: testDatabaseUrl },
        stdio: 'pipe',
      },
    );
  } catch (error) {
    if (error instanceof Error && 'stderr' in error) {
      const stderr = (error as { stderr?: Buffer | string }).stderr;
      if (stderr) {
        process.stderr.write(stderr.toString());
      }
    }

    throw error;
  }
}
