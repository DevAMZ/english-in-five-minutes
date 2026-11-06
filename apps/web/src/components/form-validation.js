import { z } from 'zod';

// These constraints mirror the existing form attributes. Business rules stay on the API.
export function validateFields(fields) {
  const errors = {};
  for (const field of fields) {
    if (!field.name || field.disabled) continue;
    const value = String(field.value ?? '');
    const schema = z.string().superRefine((text, ctx) => {
      const issue = (message) => ctx.addIssue({ code: 'custom', message });
      if (field.required && (field.type === 'checkbox' ? !field.checked : !text)) {
        issue(
          field.type === 'checkbox'
            ? 'Confirma esta opción para continuar.'
            : 'Completa este campo.',
        );
        return;
      }
      if (!text) return;
      if (field.minLength > 0 && text.length < field.minLength)
        issue(`Escribe al menos ${field.minLength} caracteres.`);
      if (field.maxLength > 0 && text.length > field.maxLength)
        issue(`Escribe como máximo ${field.maxLength} caracteres.`);
      if (field.type === 'email' && !z.email().safeParse(text).success)
        issue('Escribe un correo electrónico válido.');
      if (field.type === 'url' && !z.url().safeParse(text).success)
        issue('Escribe una dirección web válida, incluyendo https://.');
      if (field.type === 'number') {
        const number = Number(text);
        if (!Number.isFinite(number)) issue('Escribe un número válido.');
        else if (field.min !== '' && field.min != null && number < Number(field.min))
          issue(`El valor mínimo es ${field.min}.`);
        else if (field.max !== '' && field.max != null && number > Number(field.max))
          issue(`El valor máximo es ${field.max}.`);
        else if (field.step && field.step !== 'any') {
          const quotient = (number - Number(field.min || 0)) / Number(field.step);
          if (Math.abs(quotient - Math.round(quotient)) > 1e-7)
            issue(`Usa incrementos de ${field.step}.`);
        }
      }
      if (field.pattern && !new RegExp(`^(?:${field.pattern})$`, 'u').test(text))
        issue(field.title || 'Revisa el formato de este campo.');
    });
    const result = schema.safeParse(value);
    if (!result.success) errors[field.name] = result.error.issues[0].message;
  }
  return errors;
}

export function readFormFields(form) {
  return Array.from(form.elements)
    .filter(
      (element) =>
        element.name &&
        !['submit', 'button', 'reset'].includes(element.type) &&
        (element.type !== 'hidden' || element.dataset.validate === 'true'),
    )
    .map((element) => ({
      name: element.name,
      value: element.value,
      type: element.type,
      disabled: element.matches(':disabled'),
      checked: element.checked,
      required: element.required || element.dataset.required === 'true',
      minLength: element.minLength,
      maxLength: element.maxLength,
      min: element.min,
      max: element.max,
      step: element.step,
      pattern: element.pattern,
      title: element.title,
    }));
}
