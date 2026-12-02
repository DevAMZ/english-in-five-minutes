// Preguntas originales de práctica, relacionadas con las lecciones de demostración.
const question = (prompt, options, correctIndex, explanation) => ({
  prompt, options, correctIndex, explanation,
});

export const assessmentDemo = {
  'ingles-desde-cero': [
    question('Llegas a clase a las diez de la mañana. ¿Cómo saludas?',
      ['Good night.', 'Good morning.', 'Goodbye.', 'See you later.'], 1,
      '«Good morning» se utiliza para saludar por la mañana. «Good night» se usa al despedirte o ir a dormir.'),
    question('Quieres decir que te llamas Ana. ¿Qué frase usas?',
      ['My name is Ana.', 'I like Ana.', 'I am from Ana.', 'Good night, Ana.'], 0,
      '«My name is Ana» significa «Me llamo Ana». También puedes presentarte con «I am Ana».'),
    question('¿Qué pregunta significa «¿De dónde eres?»?',
      ['How are you?', 'What is your name?', 'Where are you from?', 'Do you like music?'], 2,
      '«Where are you from?» pregunta por tu lugar de origen. Una respuesta posible es «I am from Mexico».'),
    question('¿Qué frase describe una actividad que haces habitualmente?',
      ['I studied English yesterday.', 'I will study English tomorrow.', 'I am studying English now.', 'I study English every day.'], 3,
      'El presente simple de «I study English every day» expresa un hábito: estudio inglés todos los días.'),
    question('¿Cómo preguntas si a alguien le gusta la música?',
      ['Are you from music?', 'Do you like music?', 'What is your music name?', 'Good morning, music.'], 1,
      '«Do you like music?» significa «¿Te gusta la música?». Puedes responder «Yes, I do» o «No, I do not». ✨'),
  ],
  'ingles-entrevistas': [
    question('¿Qué frase presenta tu perfil como desarrollador de software?',
      ['I would like a coffee.', 'I am a software developer.', 'See you next week.', 'Where are you from?'], 1,
      '«I am a software developer» presenta tu profesión. Después puedes explicar qué construyes y con qué herramientas.'),
    question('Completaste una plataforma de cursos. ¿Qué frase comunica ese trabajo pasado?',
      ['I will build a course platform tomorrow.', 'I am building a course platform now.', 'I built a course platform.', 'Could you build a course platform?'], 2,
      '«Built» es el pasado de «build». «I built a course platform» comunica que construiste una plataforma de cursos.'),
    question('¿Qué estructura ayuda a explicar un problema técnico que resolviste?',
      ['Describir el problema, explicar tu acción y contar el resultado.', 'Enumerar tecnologías sin explicar el problema.', 'Describir únicamente el resultado sin contexto.', 'Cambiar de tema antes de explicar tu participación.'], 0,
      'Presenta el problema, tu responsabilidad, la acción que realizaste y el resultado. Usa experiencias que puedas explicar con honestidad.'),
    question('Necesitas unos segundos para pensar una respuesta. ¿Qué puedes decir?',
      ['Goodbye, I am finished.', 'I do not have a name.', 'Where is the coffee?', 'Let me think for a moment.'], 3,
      '«Let me think for a moment» pide un momento para organizar tu respuesta sin inventar información.'),
    question('¿Qué opción es más útil al explicar una fortaleza durante una entrevista?',
      ['Afirmar que nunca cometes errores.', 'Decir «I solve problems» y acompañarlo con un ejemplo concreto.', 'Mencionar una habilidad que no puedes explicar.', 'Evitar relacionar la fortaleza con tu experiencia.'], 1,
      'Una fortaleza es más clara si la acompañas con una situación real, tu acción y su resultado. ✨'),
  ],
  'conversaciones-reales': [
    question('Necesitas ayuda. ¿Qué frase hace la petición con amabilidad?',
      ['I am from Mexico.', 'Could you help me, please?', 'See you later.', 'I finished the report.'], 1,
      '«Could you help me, please?» es una forma amable de pedir ayuda.'),
    question('Quieres proponer un horario. ¿Qué pregunta resulta adecuada?',
      ['What is your favorite music?', 'Where are you from?', 'Are you free on Thursday at three?', 'What is your name?'], 2,
      '«Are you free on Thursday at three?» consulta si la otra persona está disponible el jueves a las tres.'),
    question('No escuchaste una frase. ¿Cómo pides que la repitan?',
      ['Could you say that again, please?', 'My name is Ana.', 'I like reading.', 'Goodbye for now.'], 0,
      '«Could you say that again, please?» pide que repitan lo dicho de forma cortés.'),
    question('¿Qué frase comunica un bloqueo de trabajo?',
      ['I finished the task yesterday.', 'The task is complete.', 'I like the new design.', 'I am waiting for access to the database.'], 3,
      'Esperar acceso a la base de datos describe una dependencia que impide continuar. Comunicarla ayuda al equipo a resolver el bloqueo.'),
    question('Quieres confirmar que entendiste una explicación. ¿Qué frase usas?',
      ['Good night, everyone.', 'Let me check if I understood.', 'My name is Luis.', 'I have breakfast at eight.'], 1,
      '«Let me check if I understood» permite confirmar tu comprensión antes de continuar la conversación. ✨'),
  ],
};

export function demoQuestions(slug) {
  // Los cursos personalizados reciben práctica general de inglés si no hay un ejemplo específico.
  return structuredClone(assessmentDemo[slug] || assessmentDemo['ingles-desde-cero']);
}
