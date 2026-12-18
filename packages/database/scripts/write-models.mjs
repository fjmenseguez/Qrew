import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const contract = JSON.parse(readFileSync(resolve(root, 'src/prisma/contract.json'), 'utf8'));
const models = [...new Set(Object.values(contract.roots).map((row) => row.model))].sort();
const fields = models.map((name) => {
  const camel = name.charAt(0).toLowerCase() + name.slice(1);
  return `  ${camel}: ModelDelegate;`;
});
const source = `import type { ModelDelegate } from './prisma-compat.js';

export interface PrismaModels {
${fields.join('\n')}
}
`;
writeFileSync(resolve(root, 'src/prisma-models.ts'), source);
console.log(`wrote ${models.length} models`);
