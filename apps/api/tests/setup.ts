import { afterAll } from 'vitest';
import { disconnectDatabase } from '../src/lib/prisma.js';

afterAll(async () => {
  await disconnectDatabase();
});
