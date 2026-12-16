# Coding Standards

- TypeScript strict.
- ESLint + Prettier enforced in CI.
- Prefer small cohesive services/functions.
- Business rules belong in domain/application layers, not controllers or React components.
- Controllers translate HTTP to application commands/queries.
- Repositories encapsulate persistence queries but avoid pointless abstraction.
- DTO validation at boundaries.
- No provider SDK usage outside adapters/infrastructure.
- No cross-module access to another module's private tables through Prisma as a shortcut.
- Shared packages contain genuinely shared concepts, not a dumping ground.
- Use feature/module stable keys as constants.
- Comments explain why, not obvious code.
