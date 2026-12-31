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

import { useState } from 'react';
import {
  Content,
  LinkButton,
  MarkdownContent,
} from '@backstage/core-components';
import { configApiRef, useApi } from '@backstage/core-plugin-api';
import { CatalogFilterLayout } from '@backstage/plugin-catalog-react';

import Card from '@mui/material/Card';
import Grid from '@mui/material/Grid';
import Stack from '@mui/material/Stack';
import Typography from '@mui/material/Typography';
import Launch from '@mui/icons-material/Launch';

import { SearchTextField } from '../shared-components/SearchTextField';

import { useCollections } from '../hooks/useCollections';
import { useFilteredPlugins } from '../hooks/useFilteredPlugins';
import { ExtensionsCatalogGrid } from './ExtensionsCatalogGrid';
import { ExtensionsPluginFilter } from './ExtensionsPluginFilter';
import { CollectionHorizontalScrollRow } from './CollectionHorizontalScrollRow';
import { useInstallationContext } from './InstallationContext';
import { InstalledPluginsDialog } from './InstalledPluginsDialog';
import notFoundImag from '../assets/notfound.png';
import { BackendRestartAlert } from './SharedAlerts';
import { useTranslation } from '../hooks/useTranslation';
import { PLUGIN_LIST_URL, PLUGINS_DOCS_URL } from '../consts';

const EmptyState = ({ isError }: { isError?: boolean }) => {
  const { t } = useTranslation();
  const documentationUrl = useApi(configApiRef).getOptionalString(
    'extensions.documentationUrl',
  );

  return (
    <Content>
      <Grid
        container
        alignItems="center"
        style={{ maxWidth: 1000, margin: 'auto' }}
      >
        <Grid item xs={6}>
          <Stack gap={3} justifyContent="center">
            <Typography variant="h1">
              {isError
                ? t('emptyState.mustEnableBackend')
                : t('emptyState.noPluginsFound')}
            </Typography>
            <Typography variant="body1">
              {isError
                ? t('emptyState.configureBackend')
                : t('emptyState.noPluginsDescription')}
            </Typography>
            <Grid container spacing={2}>
              {!isError && (
                <Grid item>
                  <LinkButton
                    variant="contained"
                    color="primary"
                    to={documentationUrl ?? PLUGIN_LIST_URL}
                    endIcon={<Launch />}
                  >
                    {t('button.viewAll')}
                  </LinkButton>
                </Grid>
              )}
              <Grid item>
                <LinkButton
                  variant="outlined"
                  color="primary"
                  to={documentationUrl ?? PLUGINS_DOCS_URL}
                  endIcon={<Launch />}
                >
                  {t('button.viewDocumentation')}
                </LinkButton>
              </Grid>
            </Grid>
          </Stack>
        </Grid>
        <Grid item xs={6}>
          <img src={notFoundImag} alt="" style={{ width: '100%' }} />
        </Grid>
      </Grid>
    </Content>
  );
};

export const ExtensionsCatalogContent = () => {
  const { t } = useTranslation();
  const [openInstalledPluginsDialog, setOpenInstalledPluginsDialog] =
    useState(false);
  const { installedPlugins } = useInstallationContext();
  const featuredCollections = useCollections({
    filter: {
      'metadata.name': 'featured',
    },
  });
  const filteredPlugins = useFilteredPlugins();

  let title = t('header.pluginsPage');
  if (filteredPlugins.data && filteredPlugins.data.totalItems > 0) {
    // const { filteredItems, totalItems } = filteredPlugins.data;
    // if (filteredItems !== totalItems) {
    //   title += ` (${filteredItems} of ${totalItems})`;
    // } else {
    //   title += ` (${totalItems})`;
    // }
    title += ` (${filteredPlugins.data.filteredItems})`;
  }

  if (filteredPlugins.error?.message.includes('404')) {
    return <EmptyState isError />;
  }

  if (filteredPlugins.data?.totalItems === 0) {
    return <EmptyState />;
  }

  const installedPluginsCount = Object.entries(installedPlugins)?.length ?? 0;

  const getPluginAlertMessage = (count: number, pluginName?: string) => {
    if (count > 1) {
      return (
        <MarkdownContent
          content={(t as any)('alert.multiplePluginRestart', {
            count: count.toString(),
          })}
        />
      );
    }

    return (
      <MarkdownContent
        content={(t as any)('alert.singlePluginRestart', {
          pluginName: pluginName || '',
        })}
      />
    );
  };

  const pluginInfo = () => {
    const pluginName = Object.keys(installedPlugins)[0];
    return <>{getPluginAlertMessage(installedPluginsCount, pluginName)}</>;
  };

  return (
    <>
      <BackendRestartAlert
        count={installedPluginsCount}
        itemInfo={pluginInfo()}
        viewItemsLabel={t('alert.viewPlugins')}
        onViewItems={() => setOpenInstalledPluginsDialog(true)}
      />
      <CatalogFilterLayout>
        <CatalogFilterLayout.Filters>
          <ExtensionsPluginFilter />
        </CatalogFilterLayout.Filters>
        <CatalogFilterLayout.Content>
          <Stack direction="column" gap={3}>
            {featuredCollections.data?.items?.map(collection => (
              <CollectionHorizontalScrollRow
                key={`${collection.metadata.namespace}/${collection.metadata.name}`}
                collection={collection}
              />
            ))}

            <Card>
              <Stack gap={3} sx={{ p: 2 }}>
                <Stack
                  direction="row"
                  justifyContent="space-between"
                  alignItems="center"
                >
                  <Typography variant="h4">{title}</Typography>
                  <SearchTextField variant="search" />
                </Stack>

                <ExtensionsCatalogGrid />
              </Stack>
            </Card>
          </Stack>
        </CatalogFilterLayout.Content>
      </CatalogFilterLayout>
      <InstalledPluginsDialog
        open={openInstalledPluginsDialog}
        onClose={setOpenInstalledPluginsDialog}
      />
    </>
  );
};
