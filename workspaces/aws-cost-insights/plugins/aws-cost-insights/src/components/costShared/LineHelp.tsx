import { FC, useState } from 'react';
import Box from '@material-ui/core/Box';
import IconButton from '@material-ui/core/IconButton';
import Popover from '@material-ui/core/Popover';
import Typography from '@material-ui/core/Typography';
import HelpOutlineIcon from '@material-ui/icons/HelpOutline';
import { useTranslationRef } from '@backstage/core-plugin-api/alpha';
import { costInsightsTranslationRef } from '../../translations';
import { CostPerAppLineKey } from '../../api/CostPerAppClient';
import { LINE_HELP_KEYS, LINE_LABEL_KEYS } from './lines';

// A button, not a hover tooltip, so the explanation works from the keyboard
// and on touch screens. An extra paragraph adds a second note under the first.
export const FigureHelp: FC<{
  label: string;
  help: string;
  extra?: string;
}> = ({ label, help, extra }) => {
  const { t } = useTranslationRef(costInsightsTranslationRef);
  const [anchor, setAnchor] = useState<HTMLElement | null>(null);
  return (
    <>
      <IconButton
        size="small"
        aria-label={t('costShared.helpButton' as any, { line: label })}
        onClick={event => setAnchor(event.currentTarget)}
      >
        <HelpOutlineIcon fontSize="inherit" />
      </IconButton>
      <Popover
        open={anchor !== null}
        anchorEl={anchor}
        onClose={() => setAnchor(null)}
        anchorOrigin={{ vertical: 'bottom', horizontal: 'left' }}
      >
        <Box p={1.5} maxWidth={320}>
          <Typography variant="body2">{help}</Typography>
          {extra && (
            <Typography variant="body2" style={{ marginTop: 8 }}>
              {extra}
            </Typography>
          )}
        </Box>
      </Popover>
    </>
  );
};

export const LineHelp: FC<{ line: CostPerAppLineKey; extra?: string }> = ({
  line,
  extra,
}) => {
  const { t } = useTranslationRef(costInsightsTranslationRef);
  return (
    <FigureHelp
      label={t(LINE_LABEL_KEYS[line])}
      help={t(LINE_HELP_KEYS[line])}
      extra={extra}
    />
  );
};
