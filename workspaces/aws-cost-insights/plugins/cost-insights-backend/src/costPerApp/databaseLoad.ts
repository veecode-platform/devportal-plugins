/**
 * Copyright Amazon.com, Inc. or its affiliates. All Rights Reserved.
 * Licensed under the Apache License, Version 2.0 (the "License").
 * You may not use this file except in compliance with the License.
 * You may obtain a copy of the License at
 *     http://www.apache.org/licenses/LICENSE-2.0
 * Unless required by applicable law or agreed to in writing, software
 * distributed under the License is distributed on an "AS IS" BASIS,
 * WITHOUT WARRANTIES OR CONDITIONS OF ANY KIND, either express or implied.
 * See the License for the specific language governing permissions and
 * limitations under the License.
 */

/**
 * The database load signal: the number of active sessions per database, sampled
 * by the apps' database exporter with one label per database. Its hourly average
 * is the average number of active sessions over that hour. The name, labels and
 * query live here only.
 */
export const DATABASE_LOAD = {
  metric: 'pg_stat_activity_count',
  datnameLabel: 'datname',
  stateLabel: 'state',
  activeState: 'active',
  /** Width of each hour in the query, and the spacing of its points, in seconds. */
  hourSeconds: 3600,
  /**
   * Spacing of the samples averaged inside each hour. It divides the hour, so
   * every hourly point averages the same sixty instants and no two hours share
   * one.
   */
  sampleStep: '1m',
} as const;

/**
 * Per database, the average number of active sessions in the hour that ends at
 * each point. The exporter splits a database's sessions into several series
 * (by state, user, application, wait event), and a session can move between
 * them within the hour, so the series are added up per database at each
 * instant first and only that sum is averaged. `selector` holds extra label
 * matchers, such as the job that names one server's exporter, or is empty for
 * every server.
 */
export function databaseLoadQuery(selector: string): string {
  const { metric, datnameLabel, stateLabel, activeState, sampleStep } =
    DATABASE_LOAD;
  const matchers = [`${stateLabel}="${activeState}"`, selector]
    .filter(matcher => matcher !== '')
    .join(', ');
  return `avg_over_time((sum by (${datnameLabel}) (${metric}{${matchers}}))[1h:${sampleStep}])`;
}
