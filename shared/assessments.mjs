import { z } from 'zod';

const text = (min, max, message) =>
  z
    .string()
    .trim()
    .refine((value) => [...value].length >= min && [...value].length <= max, message);
export const assessmentQuestionSchema = z
  .object({
    prompt: text(3, 500, 'La pregunta debe tener entre 3 y 500 caracteres.'),
    options: z
      .array(text(1, 200, 'Escribe una opción de hasta 200 caracteres.'))
      .min(2)
      .max(6),
    correctIndex: z.number().int().min(0).max(5),
    explanation: text(3, 1000, 'La explicación debe tener entre 3 y 1,000 caracteres.'),
  })
  .strict()
  .refine((q) => q.correctIndex < q.options.length, {
    path: ['correctIndex'],
    message: 'Selecciona una respuesta correcta de esta pregunta.',
  });
export const assessmentEditorSchema = z
  .object({
    revision: z.number().int().min(0).max(2147483646),
    title: text(3, 120, 'El título debe tener entre 3 y 120 caracteres.'),
    status: z.enum(['draft', 'published']),
    questions: z.array(assessmentQuestionSchema).min(1, 'Añade al menos una pregunta.').max(50),
  })
  .strict()
  .refine((data) => new TextEncoder().encode(JSON.stringify(data.questions)).length <= 50000, {
    path: ['questions'],
    message: 'La evaluación supera el tamaño permitido. Reduce el contenido.',
  });
export const assessmentAnswerSchema = z
  .object({
    questionId: z.number().int().min(1).max(50),
    optionIndex: z.number().int().min(0).max(5),
  })
  .strict();
export const assessmentAnswersSchema = z
  .array(assessmentAnswerSchema)
  .min(1)
  .max(50)
  .refine(
    (answers) => new Set(answers.map((a) => a.questionId)).size === answers.length,
    'Cada pregunta debe tener una sola respuesta.',
  );
