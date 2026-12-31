import MonetizationOnIcon from '@material-ui/icons/MonetizationOn';

// Exports of the old frontend system. No default export: the portal would load it as a second plugin.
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
