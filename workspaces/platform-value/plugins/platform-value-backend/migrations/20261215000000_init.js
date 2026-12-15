/** @param {import("knex").Knex} knex */
exports.up = async function up(knex) {
  await knex.schema.createTable('platform_value_template_run', table => {
    table.string('task_id', 255).primary();
    table.string('day', 10).notNullable().index();
    table.string('template_ref', 255).notNullable();
    table.string('template_title', 255).nullable();
    table.string('created_by', 255).notNullable();
    table.string('status', 32).notNullable();
    table.string('created_at', 40).notNullable();
    table.string('completed_at', 40).nullable();
    // Double, not float: PostgreSQL's float is a 4-byte real, which loses
    // precision on sums of hours and monetary values.
    table.double('duration_minutes').nullable();
    table.boolean('counted').notNullable();
    table.string('not_counted_reason', 32).nullable();
    table.double('estimate_hours').nullable();
    table.text('estimate_source').nullable();
    table.string('collected_at', 40).notNullable();
  });

  await knex.schema.createTable('platform_value_daily_reading', table => {
    table.string('measure_id', 255).notNullable();
    table.string('day', 10).notNullable();
    table.string('status', 16).notNullable();
    table.double('value').nullable();
    table.text('reason').nullable();
    table.string('collected_at', 40).notNullable();
    table.primary(['measure_id', 'day']);
  });

  await knex.schema.createTable('platform_value_source_status', table => {
    table.string('source', 32).primary();
    table.string('last_run_at', 40).nullable();
    table.string('last_success_at', 40).nullable();
    table.text('last_error').nullable();
  });

  // One row per interval of days that a successful collection read. The
  // intervals of a source are merged on every collection, see addCoverage.
  await knex.schema.createTable('platform_value_source_coverage', table => {
    table.string('source_id', 32).notNullable();
    table.string('from_day', 10).notNullable();
    table.string('through_at', 40).notNullable();
    table.primary(['source_id', 'from_day']);
  });
};

/** @param {import("knex").Knex} knex */
exports.down = async function down(knex) {
  await knex.schema.dropTableIfExists('platform_value_source_coverage');
  await knex.schema.dropTableIfExists('platform_value_source_status');
  await knex.schema.dropTableIfExists('platform_value_daily_reading');
  await knex.schema.dropTableIfExists('platform_value_template_run');
};
