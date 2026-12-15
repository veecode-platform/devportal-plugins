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
import { PeriodSelect } from './PeriodSelect';
import { ValueOverview } from './ValueOverview';
import { DEFAULT_PERIOD_DAYS, type PeriodDays } from './period';

const ValueContent = ({ days }: { days: PeriodDays }) => {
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
        title="Permission required"
        description={`Ask an administrator for the ${platformValueReadPermission.name} permission to see these values.`}
      />
    );
  }
  return <ValueOverview days={days} />;
};

export const ValueTab = () => {
  const [days, setDays] = useState<PeriodDays>(DEFAULT_PERIOD_DAYS);
  return (
    <Page themeId="home">
      <Header
        title="Adoption Insights"
        subtitle="What the platform saves, read from the systems"
      >
        <PeriodSelect value={days} onChange={setDays} />
      </Header>
      <Content>
        <ValueContent days={days} />
      </Content>
    </Page>
  );
};
