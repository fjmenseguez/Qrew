import config from '@qrew/eslint-config/node';

export default [{ ignores: ['src/generated/**', 'migrations/**', 'prisma.config.ts'] }, ...config];
