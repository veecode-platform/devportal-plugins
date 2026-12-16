import { useCallback, useEffect, useMemo, useState } from 'react';
import Box from '@mui/material/Box';
import CircularProgress from '@mui/material/CircularProgress';
import InputAdornment from '@mui/material/InputAdornment';
import Skeleton from '@mui/material/Skeleton';
import TextField from '@mui/material/TextField';
import Typography from '@mui/material/Typography';
import SearchIcon from '@mui/icons-material/Search';
import {
  CardTab,
  ItemCardGrid,
  TabbedCard,
} from '@backstage/core-components';
import { useKongServiceManager } from '../../context/KongServiceManagerContext';
import { useTranslation } from '../../hooks/useTranslation';
import { PluginCard } from './PluginCard';
import type {
  AssociatedPluginsResponse,
  PluginPerCategory,
} from '@veecode-platform/backstage-plugin-kong-service-manager-common';
import type { TranslationFunction } from '@backstage/core-plugin-api/alpha';
import type { kongServiceManagerTranslationRef } from '../../translations';

function formatCategory(
  slug: string,
  t: TranslationFunction<typeof kongServiceManagerTranslationRef.T>,
): string {
  const categoryLabels: Record<string, string> = {
    ai: t('pluginsList.categories.ai'),
    authentication: t('pluginsList.categories.authentication'),
    security: t('pluginsList.categories.security'),
    'traffic-control': t('pluginsList.categories.trafficControl'),
    serverless: t('pluginsList.categories.serverless'),
    transformation: t('pluginsList.categories.transformation'),
    logging: t('pluginsList.categories.logging'),
    analytics: t('pluginsList.categories.analytics'),
  };
  return (
    categoryLabels[slug] ??
    slug
      .replace(/-/g, ' ')
      .replace(/\b\w/g, c => c.toUpperCase())
  );
}

function PluginCardSkeleton() {
  return (
    <ItemCardGrid>
      {Array.from({ length: 6 }).map((_, i) => (
        <Skeleton
          key={i}
          variant="rectangular"
          height={220}
          sx={{ borderRadius: '8px' }}
        />
      ))}
    </ItemCardGrid>
  );
}

type PluginsListProps = {
  onEnablePlugin: (pluginSlug: string) => void;
  onEditPlugin: (pluginId: string, pluginName: string) => void;
  onPluginToggled?: (pluginName: string, enabled: boolean) => void;
  canEnable?: boolean;
  canToggleEnabled?: boolean;
  canEdit?: boolean;
};

export function PluginsList({
  onEnablePlugin,
  onEditPlugin,
  onPluginToggled,
  canEnable,
  canToggleEnabled,
  canEdit,
}: PluginsListProps) {
  const { t } = useTranslation();
  const {
    state,
    fetchAssociatedPlugins,
    fetchAvailablePlugins,
    editServicePlugin,
  } = useKongServiceManager();

  const {
    associatedPlugins,
    availablePlugins,
    loading,
    instance,
    serviceName,
  } = state;

  const [search, setSearch] = useState('');
  const [togglingId, setTogglingId] = useState<string | null>(null);

  useEffect(() => {
    if (instance && serviceName) {
      fetchAssociatedPlugins();
      fetchAvailablePlugins();
    }
  }, [instance, serviceName, fetchAssociatedPlugins, fetchAvailablePlugins]);

  const associatedByName = useMemo(() => {
    const map = new Map<string, AssociatedPluginsResponse>();
    for (const p of associatedPlugins) {
      map.set(p.name, p);
    }
    return map;
  }, [associatedPlugins]);

  const handleToggleEnabled = useCallback(
    async (pluginId: string, pluginName: string, nextEnabled: boolean) => {
      setTogglingId(pluginId);
      try {
        await editServicePlugin(pluginId, { enabled: nextEnabled });
        onPluginToggled?.(pluginName, nextEnabled);
      } catch {
        // Error already handled by context (state.error); the refetch on
        // editServicePlugin restores the switch to the gateway's real state.
      } finally {
        setTogglingId(null);
      }
    },
    [editServicePlugin, onPluginToggled],
  );

  const filterCategories = useCallback(
    (categories: PluginPerCategory[], onlyAssociated: boolean) => {
      const term = search.toLowerCase();
      return categories
        .map(cat => ({
          ...cat,
          plugins: cat.plugins.filter(p => {
            if (onlyAssociated && !associatedByName.has(p.slug)) return false;
            if (term && !p.name.toLowerCase().includes(term) && !p.slug.toLowerCase().includes(term)) {
              return false;
            }
            return true;
          }),
        }))
        .filter(cat => cat.plugins.length > 0);
    },
    [search, associatedByName],
  );

  const allFiltered = useMemo(
    () => filterCategories(availablePlugins, false),
    [availablePlugins, filterCategories],
  );

  const associatedFiltered = useMemo(
    () => filterCategories(availablePlugins, true),
    [availablePlugins, filterCategories],
  );

  const renderCategories = (categories: PluginPerCategory[]) => {
    if (loading && availablePlugins.length === 0) {
      return <PluginCardSkeleton />;
    }

    if (categories.length === 0) {
      return (
        <Box p={4} textAlign="center">
          <Typography color="text.secondary">
            {search
              ? t('pluginsList.noPluginsFiltered', { search })
              : t('pluginsList.noPluginsEmpty')}
          </Typography>
        </Box>
      );
    }

    return categories.map(cat => (
      <Box key={cat.category} mb={3}>
        <Typography variant="h6" sx={{ mb: 1.5 }}>
          {formatCategory(cat.category, t)}
        </Typography>
        <ItemCardGrid>
          {cat.plugins.map(plugin => {
            const assoc = associatedByName.get(plugin.slug);
            return (
              <PluginCard
                key={plugin.slug}
                plugin={plugin}
                associatedId={assoc?.id}
                enabled={assoc?.enabled}
                canEnable={canEnable}
                canEdit={canEdit}
                canToggleEnabled={canToggleEnabled}
                togglingEnabled={togglingId === assoc?.id}
                onEnable={onEnablePlugin}
                onEdit={onEditPlugin}
                onToggleEnabled={handleToggleEnabled}
              />
            );
          })}
        </ItemCardGrid>
      </Box>
    ));
  };

  return (
    <Box>
      <Box display="flex" alignItems="center" justifyContent="space-between" mb={2}>
        <Typography variant="h5">{t('pluginsList.title')}</Typography>
        <Box display="flex" alignItems="center" gap={1}>
          {loading && <CircularProgress size={20} />}
          <TextField
            size="small"
            placeholder={t('pluginsList.searchPlaceholder')}
            value={search}
            onChange={e => setSearch(e.target.value)}
            InputProps={{
              startAdornment: (
                <InputAdornment position="start">
                  <SearchIcon fontSize="small" />
                </InputAdornment>
              ),
            }}
            sx={{ width: 240 }}
          />
        </Box>
      </Box>

      <TabbedCard title="">
        <CardTab label={t('pluginsList.allPlugins')}>
          <Box p={2}>{renderCategories(allFiltered)}</Box>
        </CardTab>
        <CardTab label={t('pluginsList.associatedPlugins')}>
          <Box p={2}>{renderCategories(associatedFiltered)}</Box>
        </CardTab>
      </TabbedCard>
    </Box>
  );
}
