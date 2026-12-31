import * as root from './index';

const rootNames = [
  'costInsightsTranslationRef',
  'costInsightsTranslations',
  'costInsightsTranslationsModule',
  'default',
];
const legacyNames = [
  'CostInsightsIcon',
  'CostInsightsLabelDataflowInstructionsPage',
  'CostInsightsPage',
  'CostInsightsProjectGrowthInstructionsPage',
  'EntityAppCostContent',
  'EntityClusterCostCard',
  'EntityCostInsightsContent',
  'GlobalClusterCostCard',
  'awsCostInsightsPlugin',
  'costInsightsAwsPlugin',
];

describe('package entry points', () => {
  it('has the new frontend system as the default export of the root', () => {
    expect(root.default).toMatchObject({ $$type: '@backstage/FrontendPlugin' });
  });

  it('keeps the old frontend system out of the root', () => {
    expect(Object.keys(root).sort()).toEqual(rootNames);
  });

  it('exports the old frontend system from ./legacy, without a default', async () => {
    const legacy = await import('./legacy');
    expect(Object.keys(legacy).sort()).toEqual(legacyNames);
  });
});
