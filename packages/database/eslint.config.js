import config from '@qrew/eslint-config/node';

export default [{ ignores: ['generated/**', 'dist/**', 'src/prisma/**'] }, ...config];
