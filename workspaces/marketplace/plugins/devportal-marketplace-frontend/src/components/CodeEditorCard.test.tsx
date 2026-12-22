/*
 * Copyright The Backstage Authors
 *
 * Licensed under the Apache License, Version 2.0 (the "License");
 * you may not use this file except in compliance with the License.
 * You may obtain a copy of the License at
 *
 *     http://www.apache.org/licenses/LICENSE-2.0
 *
 * Unless required by applicable law or agreed to in writing, software
 * distributed under the License is distributed on an "AS IS" BASIS,
 * WITHOUT WARRANTIES OR CONDITIONS OF ANY KIND, either express or implied.
 * See the License for the specific language governing permissions and
 * limitations under the License.
 */

import { render, screen } from '@testing-library/react';
import { createTheme, ThemeProvider } from '@mui/material/styles';

import { CodeEditorCard } from './CodeEditorCard';

jest.mock('./CodeEditor', () => ({
  CodeEditor: () => <div data-testid="code-editor" />,
}));

describe('CodeEditorCard', () => {
  it('gives the editor the height of the card without help from the theme', async () => {
    render(
      <ThemeProvider theme={createTheme()}>
        <CodeEditorCard onLoad={jest.fn()} />
      </ThemeProvider>,
    );

    const content = (await screen.findByTestId('code-editor')).parentElement!;
    expect(content).toHaveStyle({ display: 'flex', flexGrow: '1' });
    expect(content.parentElement).toHaveStyle({
      display: 'flex',
      flexDirection: 'column',
    });
  });
});
