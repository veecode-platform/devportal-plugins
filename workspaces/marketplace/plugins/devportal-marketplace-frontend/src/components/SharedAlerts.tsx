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

import Alert from '@mui/material/Alert';
import AlertTitle from '@mui/material/AlertTitle';
import Typography from '@mui/material/Typography';
import Link from '@mui/material/Link';
import { useTranslation } from '../hooks/useTranslation';

type BackendRestartAlertProps = {
  count: number;
  itemInfo: React.ReactNode;
  viewItemsLabel: string;
  onViewItems: () => void;
};

export const BackendRestartAlert = ({
  count,
  itemInfo,
  viewItemsLabel,
  onViewItems,
}: BackendRestartAlertProps) => {
  const { t } = useTranslation();

  if (count === 0) {
    return null;
  }

  return (
    <Alert severity="info" sx={{ mb: '1rem' }}>
      <AlertTitle>{t('alert.backendRestartRequired')}</AlertTitle>
      {itemInfo}
      {count > 1 && (
        <Typography component="div" sx={{ pt: '8px' }}>
          <Link component="button" underline="none" onClick={onViewItems}>
            {viewItemsLabel}
          </Link>
        </Typography>
      )}
    </Alert>
  );
};
