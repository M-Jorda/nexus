import type { Strings } from '../fr';

export const journal: Strings['journal'] = {
  intro: (day: number, total: number): string => `Getting to know you · day ${day} of ${total}`,
  weekAgo: 'A week ago',
  monthAgo: 'A month ago',
  yearAgo: 'A year ago',
  mood: 'YOUR MOOD',
  moodLabel: (value: number): string => `Mood ${value} of 5`,
  preparing: 'Claude is preparing your questions…',
  notAdapted: 'The theme’s questions: no network, the AI couldn’t tailor them to your day.',
  answerPlaceholder: 'Write, or dictate with the keyboard’s mic…',
  examenLabel: 'Your answer to the evening review, open the note',
  examen: '🌙 YOUR EVENING REVIEW',
  free: 'Write freely',
  freePlaceholder: 'Whatever comes to mind, unfiltered.',
  freeLabel: 'Free writing',
  thatDay: 'ON THIS DAY',
  profileLink: 'What I know about you ›',
  profileHint:
    'Claude writes it from your journal, on your PC only. Correct anything that’s wrong: it will take it into account. It isn’t a psychologist’s opinion, only what your pages show.',
  profileAway: 'Your PC can’t be reached: here is the last version read. It can be corrected once the PC is back.',
  profileEmpty: 'Nothing yet: it starts from your getting-to-know-you week, then grows with your pages.',
  profileLabel: 'What I know about you',
  profilePlaceholder: 'You can also write it yourself.',
  saveCorrections: 'Save my corrections',
  rereading: 'Claude is rereading your journal…',
  update: 'Update with Claude',
  unavailable: 'Claude isn’t available on the PC right now: try again later.',
  themes: {
    intentions: {
      title: 'Intentions',
      questions: [
        'What do you expect from this week?',
        'What matters most to you these days?',
        'One thing you want to do differently this week?',
      ],
    },
    relations: {
      title: 'Relationships',
      questions: [
        'Who mattered to you today?',
        'A conversation that stayed with you?',
        'What would you like to tell someone but don’t dare to?',
      ],
    },
    body: {
      title: 'Body and energy',
      questions: [
        'How is your body today?',
        'Sleep, exercise, food: what is helping you right now?',
        'What drained your energy this week?',
      ],
    },
    work: {
      title: 'Work and projects',
      questions: [
        'What is moving forward in your projects?',
        'What is stuck, and why do you think so?',
        'What are you putting off?',
      ],
    },
    emotions: {
      title: 'Emotions',
      questions: [
        'A strong emotion this week? Where did it come from?',
        'What is on your mind right now?',
        'Which moment of the week felt most like you? Tell it.',
      ],
    },
    pleasure: {
      title: 'Pleasure and discovery',
      questions: [
        'What made you feel good this week?',
        'A recent discovery: a place, a book, an idea?',
        'Something you want to treat yourself to soon?',
      ],
    },
    review: {
      title: 'Review',
      questions: [
        'What do you keep from this week?',
        'What will you change next week?',
        'The moment of the week you want to remember?',
      ],
    },
    'intro-story': {
      title: 'Getting to know you — your story',
      questions: [
        'Introduce yourself as you would to someone you’ve just met and find interesting.',
        'Which moments of your life shaped who you are the most?',
        'What do people often not know about you?',
      ],
    },
    'intro-values': {
      title: 'Getting to know you — your values',
      questions: [
        'What really matters to you?',
        'What makes you angry, and what does that say about your values?',
        'A decision you would make again without hesitating, and why?',
      ],
    },
    'intro-stress': {
      title: 'Getting to know you — stress and resources',
      questions: [
        'What stresses you most right now?',
        'What truly recharges you?',
        'How do you react when things aren’t going well? And what helps you then?',
      ],
    },
    'intro-dreams': {
      title: 'Getting to know you — your dreams',
      questions: [
        'Where would you like to be in a year? In five years?',
        'What would you do if you couldn’t fail?',
        'A dream you have set aside?',
      ],
    },
    'intro-habits': {
      title: 'Getting to know you — your habits',
      questions: [
        'What does a good day look like for you?',
        'One habit that does you good, and one you would like to change?',
        'When are you most productive, and least?',
      ],
    },
    'intro-people': {
      title: 'Getting to know you — the people close to you',
      questions: [
        'Who matters most in your life today?',
        'Who would you like to get closer to?',
        'What do you value in the people around you?',
      ],
    },
    'intro-voice': {
      title: 'Getting to know you — how to talk to you',
      questions: [
        'How do you like to be spoken to when things are hard: gently, frankly, with humour?',
        'What do you expect from this journal?',
        'Read back over your week: what surprises you?',
      ],
    },
  },
};
