// @ts-check

/** @param {import("knex").Knex} knex */
exports.up = async function up(knex) {
  await knex.schema.createTable('cost_per_app_days', table => {
    // One closed UTC day, YYYY-MM-DD.
    table.string('day', 10).primary();
    table.integer('version').notNullable();
    // DayUsage as JSON; text keeps it portable between Postgres and SQLite.
    table.text('usage').notNullable();
    table.timestamp('computed_at').notNullable().defaultTo(knex.fn.now());
  });
};

/** @param {import("knex").Knex} knex */
exports.down = async function down(knex) {
  await knex.schema.dropTable('cost_per_app_days');
};
