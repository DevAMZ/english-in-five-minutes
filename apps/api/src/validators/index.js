import { z } from 'zod';
import { fail } from '../lib/errors.js';

z.config(z.locales.es());

const name = z
  .string()
  .trim()
  .min(2, 'Escribe al menos 2 caracteres.')
  .max(100, 'Utiliza un máximo de 100 caracteres.')
  .regex(/^[\p{L}\p{M} '\u2019-]+$/u, 'Utiliza letras, espacios, guiones o apóstrofos.');
export const email = z
  .string()
  .trim()
  .toLowerCase()
  .max(254)
  .pipe(z.email('Escribe un correo electrónico válido.'));
export const password = z
  .string()
  .min(12, 'La contraseña debe tener al menos 12 caracteres.')
  .refine(
    (value) => Buffer.byteLength(value, 'utf8') <= 72,
    'La contraseña es demasiado larga. Reduce su longitud.',
  );
const phone = z
  .string()
  .trim()
  .max(25)
  .regex(/^[+\d ()-]*$/, 'Escribe un teléfono válido.')
  .optional()
  .default('');
const pagination = {
  search: z.string().trim().max(100).optional().default(''),
  page: z.coerce.number().int().min(1).max(100000).optional().default(1),
  limit: z.coerce.number().int().min(1).max(100).optional().default(20),
};
export const pageSchema = z.object(pagination).strict();
export const signupSchema = z
  .object({ firstName: name, lastName: name, email, phone, password, confirmPassword: z.string() })
  .strict()
  .refine((data) => data.password === data.confirmPassword, {
    path: ['confirmPassword'],
    message: 'Las contraseñas no coinciden.',
  });
export const loginSchema = z.object({ email, password: z.string().min(1).max(256) }).strict();
export const googleChallengeSchema = z
  .object({
    purpose: z.enum(['login', 'link']),
    password: z.string().min(1).max(256).optional(),
  })
  .strict();
export const googleCredentialSchema = z
  .object({
    credential: z.string().min(50).max(10000),
    firstName: z.string().max(100).optional(),
    lastName: z.string().max(100).optional(),
  })
  .strict();
export const googleProfileSchema = z.object({ firstName: name, lastName: name }).strict();
export const forgotSchema = z.object({ email }).strict();
export const resetSchema = z
  .object({ token: z.string().regex(/^[a-f0-9]{64}$/), password, confirmPassword: z.string() })
  .strict()
  .refine((data) => data.password === data.confirmPassword, {
    path: ['confirmPassword'],
    message: 'Las contraseñas no coinciden.',
  });
export const profileSchema = z.object({ firstName: name, lastName: name, phone }).strict();
export const accessSchema = z
  .object({
    id: z.coerce.number().int().positive().max(2147483647),
    role: z.enum(['superadmin', 'admin', 'student']),
    active: z.boolean(),
  })
  .strict();
export const slugSchema = z
  .object({
    slug: z
      .string()
      .regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/)
      .max(150),
  })
  .strict();
const money = z
  .union([z.string(), z.number()])
  .transform(String)
  .refine(
    (value) => /^\d{1,8}(\.\d{1,2})?$/.test(value) && Number(value) > 0,
    'El precio debe ser mayor a $0 y tener máximo dos decimales.',
  );
export const courseSchema = z
  .object({
    id: z.number().int().positive().max(2147483647).nullable().optional().default(null),
    slug: slugSchema.shape.slug,
    title: z.string().trim().max(120),
    summary: z.string().trim().max(250),
    description: z.string().trim().max(20000),
    price: money.nullable(),
    level: z.enum(['beginner', 'intermediate', 'advanced']),
    status: z.enum(['draft', 'published', 'inactive']),
  })
  .strict()
  .superRefine((data, ctx) => {
    if (data.status === 'published') {
      for (const [key, valid, message] of [
        ['title', data.title.length >= 5, 'El título debe tener al menos 5 caracteres.'],
        ['summary', data.summary.length > 0, 'Escribe la descripción corta.'],
        ['description', data.description.length > 0, 'Escribe la descripción completa.'],
        ['price', data.price !== null, 'Indica el precio del curso.'],
      ])
        if (!valid) ctx.addIssue({ code: 'custom', path: [key], message });
    }
  });
export function validate(schema, data) {
  const parsed = schema.safeParse(data);
  if (!parsed.success) {
    const fields = {};
    for (const issue of parsed.error.issues)
      fields[issue.path.join('.') || 'form'] ??= issue.message;
    throw fail('Revisa los datos del formulario.', 422, 'VALIDATION_ERROR', fields);
  }
  return parsed.data;
}
