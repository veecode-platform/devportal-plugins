// The plugin of the new frontend system is the default export; the old one keeps its names.
export { default, costInsightsTranslationsModule } from './nfs';
import MonetizationOnIcon from '@material-ui/icons/MonetizationOn';

export const CostInsightsIcon = MonetizationOnIcon;

export { awsCostInsightsPlugin, costInsightsAwsPlugin } from './plugin';
export {
  CostInsightsProjectGrowthInstructionsPage,
  CostInsightsLabelDataflowInstructionsPage,
} from '@backstage-community/plugin-cost-insights';

export { CleanCostInsightsPage as CostInsightsPage } from './components/CleanCostInsightsPage';
export { CleanEntityCostCard as EntityCostInsightsContent } from './components/CleanEntityCostCard';
export { EntityAppCostContent } from './components/AppCostTab';
export { EntityClusterCostCard } from './components/EntityClusterCostCard';
export { GlobalClusterCostCard } from './components/GlobalClusterCostCard';

export {
  costInsightsTranslations,
  costInsightsTranslationRef,
} from './translations';
