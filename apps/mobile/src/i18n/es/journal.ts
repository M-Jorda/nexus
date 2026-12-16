import type { Strings } from '../fr';

export const journal: Strings['journal'] = {
  intro: (day: number, total: number): string => `Presentación · día ${day} de ${total}`,
  weekAgo: 'Hace una semana',
  monthAgo: 'Hace un mes',
  yearAgo: 'Hace un año',
  mood: 'TU ÁNIMO',
  moodLabel: (value: number): string => `Ánimo ${value} de 5`,
  preparing: 'Claude está preparando tus preguntas…',
  notAdapted: 'Preguntas del tema: sin red, la IA no pudo adaptarlas a tu día.',
  answerPlaceholder: 'Escribe o dicta con el micro del teclado…',
  examenLabel: 'Tu respuesta al examen de la noche, abrir la nota',
  examen: '🌙 TU EXAMEN DE LA NOCHE',
  free: 'Escribe libremente',
  freePlaceholder: 'Lo que te venga, sin filtro.',
  freeLabel: 'Escritura libre',
  thatDay: 'ESE DÍA',
  profileLink: 'Lo que sé de ti ›',
  profileHint:
    'Claude lo escribe a partir de tu diario, solo en tu PC. Corrige lo que no sea cierto: lo tendrá en cuenta. No es la opinión de un psicólogo, solo lo que dejan ver tus páginas.',
  profileAway: 'No se puede contactar con el PC: esta es la última ficha leída. Se podrá corregir cuando vuelva.',
  profileEmpty: 'Nada todavía: la ficha nace de tu semana de presentación y luego crece con tus páginas.',
  profileLabel: 'Lo que sé de ti',
  profilePlaceholder: 'También puedes escribirla tú.',
  saveCorrections: 'Guardar mis correcciones',
  rereading: 'Claude está releyendo tu diario…',
  update: 'Actualizar con Claude',
  unavailable: 'Claude no está disponible en el PC ahora mismo: inténtalo más tarde.',
  themes: {
    intentions: {
      title: 'Intenciones',
      questions: [
        '¿Qué esperas de esta semana?',
        '¿Qué es lo que más te importa estos días?',
        '¿Algo que quieras hacer de otra manera esta semana?',
      ],
    },
    relations: {
      title: 'Relaciones',
      questions: [
        '¿Quién ha sido importante para ti hoy?',
        '¿Una conversación que se te haya quedado grabada?',
        '¿Qué te gustaría decirle a alguien sin atreverte?',
      ],
    },
    body: {
      title: 'Cuerpo y energía',
      questions: [
        '¿Cómo está tu cuerpo hoy?',
        'Sueño, deporte, alimentación: ¿qué te está ayudando ahora mismo?',
        '¿Qué te ha quitado energía esta semana?',
      ],
    },
    work: {
      title: 'Trabajo y proyectos',
      questions: [
        '¿Qué avanza en tus proyectos?',
        '¿Qué está bloqueado, y por qué crees que es?',
        '¿Qué estás dejando para más tarde?',
      ],
    },
    emotions: {
      title: 'Emociones',
      questions: [
        '¿Una emoción fuerte esta semana? ¿De dónde venía?',
        '¿Qué te ronda la cabeza ahora mismo?',
        '¿Qué momento de la semana se ha parecido más a ti? Cuéntalo.',
      ],
    },
    pleasure: {
      title: 'Placer y descubrimiento',
      questions: [
        '¿Qué te ha sentado bien esta semana?',
        '¿Un descubrimiento reciente: un lugar, un libro, una idea?',
        '¿Un capricho que quieras darte pronto?',
      ],
    },
    review: {
      title: 'Balance',
      questions: [
        '¿Qué te quedas de esta semana?',
        '¿Qué cambias la semana que viene?',
        '¿El momento de la semana que quieres recordar?',
      ],
    },
    'intro-story': {
      title: 'Presentación — tu historia',
      questions: [
        'Preséntate como lo harías ante alguien que acabas de conocer y que te interesa.',
        '¿Qué momentos de tu vida han pesado más en lo que eres?',
        '¿Qué suele desconocer la gente de ti?',
      ],
    },
    'intro-values': {
      title: 'Presentación — tus valores',
      questions: [
        '¿Qué es realmente importante para ti?',
        '¿Qué te enfada, y qué dice eso de tus valores?',
        '¿Una decisión que volverías a tomar sin dudar, y por qué?',
      ],
    },
    'intro-stress': {
      title: 'Presentación — estrés y recursos',
      questions: [
        '¿Qué es lo que más te estresa ahora mismo?',
        '¿Qué te recarga de verdad?',
        '¿Cómo reaccionas cuando las cosas van mal? ¿Y qué te ayuda entonces?',
      ],
    },
    'intro-dreams': {
      title: 'Presentación — tus sueños',
      questions: [
        '¿Dónde te gustaría estar dentro de un año? ¿Y dentro de cinco?',
        '¿Qué harías si no pudieras fracasar?',
        '¿Un sueño que hayas dejado de lado?',
      ],
    },
    'intro-habits': {
      title: 'Presentación — tus hábitos',
      questions: [
        '¿Cómo es un buen día para ti?',
        '¿Un hábito que te sienta bien, y otro que te gustaría cambiar?',
        '¿Cuándo rindes más, y cuándo menos?',
      ],
    },
    'intro-people': {
      title: 'Presentación — tus seres queridos',
      questions: [
        '¿Quién es lo más importante en tu vida hoy?',
        '¿A quién te gustaría acercarte?',
        '¿Qué valoras de la gente que te rodea?',
      ],
    },
    'intro-voice': {
      title: 'Presentación — cómo hablarte',
      questions: [
        '¿Cómo te gusta que te hablen cuando las cosas van mal: con suavidad, con franqueza, con humor?',
        '¿Qué esperas de este diario?',
        'Relee tu semana: ¿qué te sorprende?',
      ],
    },
  },
};
