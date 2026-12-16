import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
import FormLabel from '@mui/material/FormLabel';
import IconButton from '@mui/material/IconButton';
import TextField from '@mui/material/TextField';
import AddIcon from '@mui/icons-material/Add';
import DeleteIcon from '@mui/icons-material/Delete';
import { useTranslation } from '../../../hooks/useTranslation';

type IncrementalFieldsProps = {
  name: string;
  required: boolean;
  items: string[];
  onChange: (values: string[]) => void;
};

export function IncrementalFields({
  name,
  required,
  items,
  onChange,
}: IncrementalFieldsProps) {
  const { t } = useTranslation();
  const handleChange = (index: number, value: string) => {
    const updated = [...items];
    updated[index] = value;
    onChange(updated);
  };

  const handleAdd = () => onChange([...items, '']);

  const handleRemove = (index: number) => {
    onChange(items.filter((_, i) => i !== index));
  };

  return (
    <Box sx={{ mb: 2, width: '100%' }}>
      <FormLabel
        sx={{
          fontWeight: 'bold',
          fontSize: 'body2.fontSize',
          mb: 1,
          display: 'block',
        }}
      >
        config.{name}
      </FormLabel>

      {items.map((item, index) => (
        <Box key={index} display="flex" alignItems="center" gap={0.5} mb={0.5}>
          <TextField
            size="small"
            variant="outlined"
            fullWidth
            required={required}
            value={item}
            onChange={e => handleChange(index, e.target.value)}
          />
          <IconButton size="small" onClick={() => handleRemove(index)}>
            <DeleteIcon fontSize="small" />
          </IconButton>
        </Box>
      ))}

      <Button
        size="small"
        variant="outlined"
        startIcon={<AddIcon />}
        onClick={handleAdd}
        sx={{ mt: 0.5 }}
      >
        {t('incrementalFields.add')}
      </Button>
    </Box>
  );
}
