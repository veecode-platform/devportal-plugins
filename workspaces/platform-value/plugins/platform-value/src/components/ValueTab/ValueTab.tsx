import { useState } from 'react';
import {
  Content,
  EmptyState,
  Header,
  Page,
  Progress,
  ResponseErrorPanel,
} from '@backstage/core-components';
import { usePermission } from '@backstage/plugin-permission-react';
import { platformValueReadPermission } from '@veecode-platform/backstage-plugin-platform-value-common';
import { useValueTranslation } from '../../translations';
import { PeriodSelect } from './PeriodSelect';
import { ValueOverview } from './ValueOverview';
import { DEFAULT_PERIOD_DAYS, type PeriodDays } from './period';

const ValueContent = ({ days }: { days: PeriodDays }) => {
  const t = useValueTranslation();
  const permission = usePermission({
    permission: platformValueReadPermission,
  });

  if (permission.loading) {
    return <Progress />;
  }
  if (permission.error) {
    return <ResponseErrorPanel error={permission.error} />;
  }
  if (!permission.allowed) {
    return (
      <EmptyState
        missing="info"
        title={t('permission.title')}
        description={t('permission.text', {
          permission: platformValueReadPermission.name,
        })}
      />
    );
  }
  return <ValueOverview days={days} />;
};

export const ValueTab = () => {
  const t = useValueTranslation();
  const [days, setDays] = useState<PeriodDays>(DEFAULT_PERIOD_DAYS);
  return (
    <Page themeId="home">
      <Header title={t('page.title')} subtitle={t('page.subtitle')}>
        <PeriodSelect value={days} onChange={setDays} />
      </Header>
      <Content>
        <ValueContent days={days} />
      </Content>
    </Page>
  );
};
