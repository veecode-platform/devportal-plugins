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

import { Entity } from '@backstage/catalog-model';
import {
  aggregateOf,
  ClusterAllocation,
  entityTarget,
  findAllocation,
  hasCostAnnotation,
  parseLabelEquality,
  reduceAllocations,
  yesterdaySpend,
} from './allocations';

const SELECTOR = 'backstage.io/kubernetes-label-selector';
const NAMESPACE = 'backstage.io/kubernetes-namespace';
const ID = 'backstage.io/kubernetes-id';

function entityWith(
  name: string,
  annotations: Record<string, string> = {},
): Entity {
  return {
    apiVersion: 'backstage.io/v1alpha1',
    kind: 'Component',
    metadata: { name, namespace: 'default', annotations },
  };
}

const ROWS: Record<string, ClusterAllocation> = {
  'sample-app-back': {
    name: 'sample-app-back',
    cpuCost: 0.01,
    ramCost: 0.02,
    totalCost: 0.0336,
    efficiency: 0.5,
  },
  'shared-namespace': {
    name: 'shared-namespace',
    cpuCost: 1,
    ramCost: 1,
    totalCost: 2,
    efficiency: null,
  },
  'loki-id': {
    name: 'loki-id',
    cpuCost: 0.5,
    ramCost: 0.5,
    totalCost: 1,
    efficiency: null,
  },
  'demo-system': {
    name: 'demo-system',
    cpuCost: 0.1,
    ramCost: 0.1,
    totalCost: 0.2,
    efficiency: null,
  },
};

describe('parseLabelEquality', () => {
  it('parses key=value and key==value, with spaces around the operator', () => {
    expect(parseLabelEquality('app.kubernetes.io/part-of=sample-app')).toEqual({
      key: 'app.kubernetes.io/part-of',
      value: 'sample-app',
    });
    expect(parseLabelEquality('  app ==  sample-app-back ')).toEqual({
      key: 'app',
      value: 'sample-app-back',
    });
  });

  it.each([
    ['a set-based selector', 'app in (loki, alloy)'],
    ['several terms', 'app=a,team=b'],
    ['inequality', 'app!=a'],
    ['an empty value', 'app='],
    ['nothing', ''],
    ['no selector', undefined],
  ])('rejects %s', (_case, selector) => {
    expect(parseLabelEquality(selector)).toBeNull();
  });
});

describe('entityTarget', () => {
  it('reads the label value of a single equality selector, ignoring the namespace annotation', () => {
    const entity = entityWith('sample-app-back', {
      [SELECTOR]: 'app=sample-app-back',
      [NAMESPACE]: 'shared-namespace',
    });

    expect(entityTarget(entity)).toEqual({
      kind: 'label',
      label: 'app',
      value: 'sample-app-back',
    });
    expect(aggregateOf(entityTarget(entity))).toBe('label:app');
  });

  it('tries the namespace annotation, then the id annotation, then the entity name', () => {
    expect(
      entityTarget(
        entityWith('demo-system', { [NAMESPACE]: 'shared', [ID]: 'loki-id' }),
      ),
    ).toEqual({
      kind: 'namespace',
      candidates: ['shared', 'loki-id', 'demo-system'],
    });
    expect(
      entityTarget(entityWith('demo-system', { [ID]: 'loki-id' })),
    ).toEqual({ kind: 'namespace', candidates: ['loki-id', 'demo-system'] });
    expect(entityTarget(entityWith('demo-system'))).toEqual({
      kind: 'namespace',
      candidates: ['demo-system'],
    });
  });

  it('keeps the namespace rules for a selector that is not a single equality', () => {
    const entity = entityWith('loki', {
      [SELECTOR]: 'app.kubernetes.io/instance in (loki, alloy)',
      [ID]: 'loki-id',
    });

    expect(aggregateOf(entityTarget(entity))).toBe('namespace');
    expect(findAllocation(ROWS, entityTarget(entity))?.name).toBe('loki-id');
  });
});

describe('findAllocation', () => {
  it('returns the row under the selector value, with no namespace fallback', () => {
    const target = entityTarget(
      entityWith('shared-namespace', { [SELECTOR]: 'app=sample-app-front' }),
    );

    expect(findAllocation(ROWS, target)).toBeNull();
  });

  it('returns the first candidate OpenCost reports', () => {
    const target = entityTarget(
      entityWith('demo-system', { [NAMESPACE]: 'missing', [ID]: 'loki-id' }),
    );

    expect(findAllocation(ROWS, target)?.name).toBe('loki-id');
  });

  it('never reads an inherited object key as a row', () => {
    expect(
      findAllocation(ROWS, { kind: 'namespace', candidates: ['constructor'] }),
    ).toBeNull();
    expect(
      findAllocation(ROWS, {
        kind: 'label',
        label: 'app',
        value: '__proto__',
      }),
    ).toBeNull();
  });

  it('returns null when nothing matches', () => {
    expect(
      findAllocation(ROWS, entityTarget(entityWith('aws-ec2-sandbox'))),
    ).toBeNull();
  });
});

describe('hasCostAnnotation', () => {
  it('is true for each annotation that chooses a row, even an empty one', () => {
    expect(hasCostAnnotation(entityWith('app-a', { [NAMESPACE]: 'x' }))).toBe(
      true,
    );
    expect(hasCostAnnotation(entityWith('app-a', { [ID]: '' }))).toBe(true);
    expect(hasCostAnnotation(entityWith('app-a', { [SELECTOR]: 'a=b' }))).toBe(
      true,
    );
  });

  it('is false for an entity without those annotations', () => {
    expect(hasCostAnnotation(entityWith('app-a', { other: 'x' }))).toBe(false);
    expect(hasCostAnnotation(entityWith('app-a'))).toBe(false);
  });
});

describe('reduceAllocations', () => {
  it('keeps only the fields the cards read, and drops rows that are not objects', () => {
    const body = {
      data: [
        {
          default: {
            name: 'default',
            cpuCost: 0.05,
            ramCost: 0.1,
            totalCost: 0.15,
            pvCost: 9,
            cpuEfficiency: 0.2,
          },
          broken: 'not a row',
        },
      ],
    };

    expect(reduceAllocations(body)).toEqual({
      default: {
        name: 'default',
        cpuCost: 0.05,
        ramCost: 0.1,
        totalCost: 0.15,
        efficiency: 0.2,
      },
    });
  });

  it('keeps a figure OpenCost did not report as null, never as zero', () => {
    const reduced = reduceAllocations({
      data: [{ app: { name: 'app', totalCost: 7, cpuCost: 'n/a' } }],
    });

    expect(reduced.app).toEqual({
      name: 'app',
      cpuCost: null,
      ramCost: null,
      totalCost: 7,
      efficiency: null,
    });
  });

  it.each([
    ['an answer without data', {}],
    ['an empty data list', { data: [] }],
    ['a first row that is not an object', { data: ['x'] }],
    ['a body that is not an object', 'text'],
    ['a missing body', undefined],
  ])('answers an empty map for %s', (_case, body) => {
    expect(reduceAllocations(body)).toEqual({});
  });
});

describe('yesterdaySpend', () => {
  it('adds up the spend and averages the efficiency of the rows that cost something', () => {
    const spend = yesterdaySpend({
      a: { name: 'a', cpuCost: 3, ramCost: 1, totalCost: 4, efficiency: 0.5 },
      b: {
        name: 'b',
        cpuCost: 4,
        ramCost: 2,
        totalCost: 6,
        efficiency: 0.25,
      },
      idle: {
        name: 'idle',
        cpuCost: 0,
        ramCost: 0,
        totalCost: 0,
        efficiency: 0,
      },
    });

    expect(spend).toEqual({ spend: 10, efficiency: 0.375 });
  });

  it('is unmeasured, not zero, when there are no rows', () => {
    expect(yesterdaySpend({})).toEqual({ spend: null, efficiency: null });
  });

  it('has no efficiency when no row costs anything', () => {
    expect(
      yesterdaySpend({
        a: { name: 'a', cpuCost: 0, ramCost: 0, totalCost: 0, efficiency: 0 },
      }),
    ).toEqual({ spend: 0, efficiency: null });
  });

  it('is unmeasured, not zero, when no row reports its cost', () => {
    expect(
      yesterdaySpend({
        a: {
          name: 'a',
          cpuCost: null,
          ramCost: null,
          totalCost: null,
          efficiency: null,
        },
      }),
    ).toEqual({ spend: null, efficiency: null });
  });

  it('leaves an unreported efficiency out of the average instead of counting it as zero', () => {
    expect(
      yesterdaySpend({
        a: { name: 'a', cpuCost: 3, ramCost: 1, totalCost: 4, efficiency: 0.5 },
        b: {
          name: 'b',
          cpuCost: 4,
          ramCost: 2,
          totalCost: 6,
          efficiency: null,
        },
      }),
    ).toEqual({ spend: 10, efficiency: 0.5 });
  });
});
