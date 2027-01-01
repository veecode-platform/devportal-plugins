import type { DatabaseService } from '@backstage/backend-plugin-api';
import Keyv from 'keyv';

const TABLE = 'ldap_ended_sessions';

type Database = Awaited<ReturnType<DatabaseService['getClient']>>;

async function createTable(db: Database): Promise<void> {
  if (await db.schema.hasTable(TABLE)) return;
  try {
    await db.schema.createTable(TABLE, table => {
      table.string('user_key').primary();
      table.text('value').notNullable();
    });
  } catch (error) {
    // Another replica that starts at the same time can create it first.
    if (!(await db.schema.hasTable(TABLE))) throw error;
  }
}

/**
 * Keeps the record of ended sessions in the database of the auth plugin, so
 * that every replica reads it and a restart does not lose it.
 */
export async function createEndedSessionStore(
  database: DatabaseService,
): Promise<Keyv> {
  const db = await database.getClient();
  await createTable(db);

  return new Keyv({
    store: {
      async get(key: string): Promise<string | undefined> {
        const row = await db(TABLE).where({ user_key: key }).first();
        return row?.value;
      },
      async set(key: string, value: string): Promise<void> {
        await db(TABLE)
          .insert({ user_key: key, value })
          .onConflict('user_key')
          .merge();
      },
      async delete(key: string): Promise<boolean> {
        return (await db(TABLE).where({ user_key: key }).del()) > 0;
      },
      async clear(): Promise<void> {
        await db(TABLE).del();
      },
    },
  });
}
