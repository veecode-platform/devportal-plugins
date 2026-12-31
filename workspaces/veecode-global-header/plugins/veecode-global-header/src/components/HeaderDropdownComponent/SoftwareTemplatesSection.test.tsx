import { screen } from '@testing-library/react';
import { renderInTestApp, TestApiProvider } from '@backstage/test-utils';
import { catalogApiRef } from '@backstage/plugin-catalog-react';
import { catalogApiMock } from '@backstage/plugin-catalog-react/testUtils';
import {
  MockTrans,
  mockUseTranslation,
} from '../../test-utils/mockTranslations';
import { SoftwareTemplatesSection } from './SoftwareTemplatesSection';

jest.mock('../../hooks/useTranslation', () => ({
  useTranslation: mockUseTranslation,
}));

jest.mock('../../components/Trans', () => ({
  Trans: MockTrans,
}));

const template = (name: string, namespace?: string) => ({
  apiVersion: 'scaffolder.backstage.io/v1beta3',
  kind: 'Template',
  metadata: { name, title: `Title of ${name}`, namespace },
});

describe('SoftwareTemplatesSection', () => {
  it('links each template to its form in its own namespace', async () => {
    const catalogApi = catalogApiMock({
      entities: [
        template('service', 'team-a'),
        template('website', 'default'),
        template('library'),
      ],
    });

    await renderInTestApp(
      <TestApiProvider apis={[[catalogApiRef, catalogApi]]}>
        <SoftwareTemplatesSection handleClose={jest.fn()} />
      </TestApiProvider>,
    );

    const hrefOf = async (name: string) =>
      (await screen.findByText(`Title of ${name}`))
        .closest('a')
        ?.getAttribute('href');

    expect(await hrefOf('service')).toBe('/create/templates/team-a/service');
    expect(await hrefOf('website')).toBe('/create/templates/default/website');
    expect(await hrefOf('library')).toBe('/create/templates/default/library');
  });
});
