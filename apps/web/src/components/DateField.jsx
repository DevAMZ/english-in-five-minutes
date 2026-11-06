import { useEffect, useRef, useState } from 'react';
import { DateTimePicker } from '@mui/x-date-pickers/DateTimePicker';
import { DateTime } from 'luxon';

export default function DateField({
  label,
  name,
  value,
  onChange,
  disabled,
  required,
  error,
  hint,
}) {
  const emitted = useRef(value);
  const [date, setDate] = useState(() =>
    value ? DateTime.fromISO(value, { zone: 'America/Mexico_City' }) : null,
  );
  const [invalid, setInvalid] = useState(false);
  useEffect(() => {
    if (value !== emitted.current) {
      setDate(value ? DateTime.fromISO(value, { zone: 'America/Mexico_City' }) : null);
      emitted.current = value;
    }
  }, [value]);
  const message = error || (invalid ? 'Escribe una fecha y una hora válidas.' : hint);
  return (
    <div className="field date-field" data-field-name={name}>
      <DateTimePicker
        label={label}
        value={date}
        disabled={disabled}
        ampm={false}
        desktopModeMediaQuery="@media (min-width: 760px) and (pointer: fine)"
        timezone="America/Mexico_City"
        format="dd/MM/yyyy HH:mm"
        timeSteps={{ minutes: 1 }}
        onError={(reason) => setInvalid(!!reason)}
        onChange={(next) => {
          setDate(next);
          const local = next?.isValid ? next.toFormat("yyyy-MM-dd'T'HH:mm") : '';
          emitted.current = local;
          onChange?.({ target: { name, value: local } });
        }}
        slotProps={{
          textField: { fullWidth: true, required, error: !!error || invalid, helperText: message },
        }}
      />
      <input
        type="hidden"
        name={name}
        value={value || ''}
        disabled={disabled}
        data-validate="true"
        data-required={required ? 'true' : 'false'}
      />
    </div>
  );
}
