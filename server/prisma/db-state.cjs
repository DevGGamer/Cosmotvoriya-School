// Prints the migration state of the database at DATABASE_URL (used by docker-entrypoint.sh):
//   fresh    — no app tables yet (migrate deploy creates everything)
//   legacy   — tables exist but no _prisma_migrations: created by the old `prisma db push`
//              entrypoint, needs a one-time baseline of 0_init
//   migrated — managed by prisma migrate
// Exits non-zero when the database is unreachable (the entrypoint retries).
const { PrismaClient } = require('@prisma/client');

const prisma = new PrismaClient();

async function main() {
  const rows = await prisma.$queryRawUnsafe(`
    SELECT
      (SELECT count(*) FROM information_schema.tables
        WHERE table_schema = 'public' AND table_name = '_prisma_migrations')::int AS migrations,
      (SELECT count(*) FROM information_schema.tables
        WHERE table_schema = 'public' AND table_name = 'User')::int AS app`);
  const { migrations, app } = rows[0];
  console.log(migrations ? 'migrated' : app ? 'legacy' : 'fresh');
}

main()
  .catch((err) => {
    console.error(err.message);
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());
