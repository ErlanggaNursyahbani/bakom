# Bakom COMINT — web

Next.js 16 app. Read `../docs/CONTRACT.md` (schema, helpers, routes, ownership) and `../DESIGN.md` first.

```bash
cp .env.example .env.local   # fill secrets (see comments)
npm run db:migrate && npm run db:seed
npm run dev                  # http://localhost:3000 — first login forces MFA enrollment
npm test && npm run test:int && npm run typecheck
```
