// @ts-check

/** @param {import("knex").Knex} knex */
exports.up = async function up(knex) {
  await knex.schema.createTable('cost_per_app_days', table => {
    // One closed UTC day, YYYY-MM-DD.
    table.string('day', 10).notNullable();
    table.integer('version').notNullable();
    // Hash of the settings the day was read with; see usageSourceKey.
    table.string('source', 64).notNullable();
    // DayUsage as JSON; text keeps it portable between Postgres and SQLite.
    table.text('usage').notNullable();
    table.timestamp('computed_at').notNullable().defaultTo(knex.fn.now());
    // Another version or other settings keep their own row, so a rollout or a
    // settings change never overwrites the day the running reports read.
    table.primary(['day', 'version', 'source']);
  });
};

/** @param {import("knex").Knex} knex */
exports.down = async function down(knex) {
  await knex.schema.dropTable('cost_per_app_days');
};
