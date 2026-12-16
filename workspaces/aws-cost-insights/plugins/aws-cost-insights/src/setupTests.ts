/**
 * Copyright Amazon.com, Inc. or its affiliates. All Rights Reserved.
 * Licensed under the Apache License, Version 2.0 (the "License").
 * You may not use this file except in compliance with the License.
 * You may obtain a copy of the License at
 *   http://www.apache.org/licenses/LICENSE-2.0
 * Unless required by applicable law or agreed to in writing, software
 * distributed under the License is distributed on an "AS IS" BASIS,
 * WITHOUT WARRANTIES OR CONDITIONS OF ANY KIND, either express or implied.
 * See the License for the specific language governing permissions and
 * limitations under the License.
 */

import '@testing-library/jest-dom';
import { configure } from '@testing-library/react';

// The gate machine runs several suites at once, so waits and tests get more time.
configure({ asyncUtilTimeout: 5000 });
jest.setTimeout(20000);

// recharts ResponsiveContainer needs ResizeObserver, which JSDOM lacks.
global.ResizeObserver = class {
  observe() {}
  unobserve() {}
  disconnect() {}
} as any;
