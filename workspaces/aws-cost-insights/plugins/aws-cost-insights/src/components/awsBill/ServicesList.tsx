import { FC, useState } from 'react';
import Box from '@material-ui/core/Box';
import Button from '@material-ui/core/Button';
import { useTranslationRef } from '@backstage/core-plugin-api/alpha';
import { costInsightsTranslationRef } from '../../translations';
import { BillDay } from '../../api/CostPerAppClient';
import { BarList, CostValue, sumAmounts, useCostColors } from '../costShared';
import { TAX_SERVICE, billServices, shortServiceName } from './billModel';

/** Each service of the period, taxes included. The smallest fold into one row. */
export const ServicesList: FC<{
  days: ReadonlyArray<BillDay>;
  /** How many services show before the rest folds. */
  rows?: number;
}> = ({ days, rows = 14 }) => {
  const { t } = useTranslationRef(costInsightsTranslationRef);
  const colors = useCostColors();
  const [showAll, setShowAll] = useState(false);
  const services = billServices(days);
  const folded = !showAll && services.length > rows + 1;
  const shown = folded ? services.slice(0, rows) : services;
  const rest = services.slice(shown.length);
  return (
    <>
      <BarList
        label={t('adminCost.bill.services')}
        color={colors.group.running}
        items={[
          ...shown.map(({ name, amount }) => ({
            key: name,
            name:
              name === TAX_SERVICE
                ? t('adminCost.bill.taxes')
                : shortServiceName(name),
            title: name,
            value: amount,
          })),
          ...(folded
            ? [
                {
                  key: '',
                  name: t('adminCost.bill.otherServices' as any, {
                    count: String(rest.length),
                  }),
                  value: sumAmounts(rest),
                  bar: false,
                  onClick: () => setShowAll(true),
                },
              ]
            : []),
        ]}
        renderValue={value => <CostValue value={value} />}
      />
      {showAll && (
        <Box mt={1}>
          <Button size="small" onClick={() => setShowAll(false)}>
            {t('adminCost.showFewer')}
          </Button>
        </Box>
      )}
    </>
  );
};
