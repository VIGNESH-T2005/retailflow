import { readFileSync } from 'node:fs';
import { z } from 'zod';

const packageJsonSchema = z.object({
  version: z.string().min(1),
});

const packageJsonPath = new URL('../../package.json', import.meta.url);
const rawPackageJson: unknown = JSON.parse(readFileSync(packageJsonPath, 'utf8'));
const packageJson = packageJsonSchema.parse(rawPackageJson);

export const serviceInfo = Object.freeze({
  name: 'retailflow-api',
  version: packageJson.version,
});
