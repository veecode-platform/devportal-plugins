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

import { clusterUsage } from './clusterUsage';

const direct = {
  'team-dev/app-a': 10,
  'kube-system/__unallocated__': 20,
  'other/__unallocated__': 10,
};
const withIdle = {
  'team-dev/app-a': 25,
  'kube-system/__unallocated__': 50,
  'other/__unallocated__': 25,
};
const groups = { apps: 10, platformByNamespace: { 'kube-system': 20 } };

describe('clusterUsage', () => {
  it('splits the capacity into apps, platform, other and idle', () => {
    expect(clusterUsage({ direct, withIdle, ...groups })).toEqual({
      apps: 0.1,
      platform: 0.2,
      other: 0.1,
      idle: 0.6,
      platformNamespaces: [{ namespace: 'kube-system', share: 0.2 }],
    });
  });

  it('counts idle capacity once when OpenCost also reports it as a bucket', () => {
    const bucket = { '__idle__/__unmounted__': 60 };

    expect(
      clusterUsage({
        direct: { ...direct, ...bucket },
        withIdle: { ...withIdle, ...bucket },
        ...groups,
      }),
    ).toEqual(clusterUsage({ direct, withIdle, ...groups }));
  });

  it('has no usage without cost', () => {
    expect(
      clusterUsage({
        direct: {},
        withIdle: {},
        apps: 0,
        platformByNamespace: {},
      }),
    ).toBeNull();
  });
});
