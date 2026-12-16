import type { Strings } from '../fr';
import { unit } from '../unit';

export const energie: Strings['energie'] = {
  activity: {
    steps: (n: string): string => `${n} pasos`,
    totalKcal: (n: string): string => `${n} kcal en total`,
    activeKcal: (n: string): string => `${n} kcal activas`,
    restingHr: (n: number): string => `FC en reposo ${n}`,
    sleep: (duration: string): string => `sueño ${duration}`,
    unreadable: 'Health Connect no se puede leer (¿permisos?).',
    empty:
      'Health Connect no contiene datos: activa el uso compartido en la app de tu reloj (Mi Fitness, Samsung Health…).',
    pushed: 'Guardado en el teléfono y enviado a NEXUS.',
    local: 'Guardado en el teléfono; tu PC lo recibirá en cuanto esté accesible.',
    failed: 'Guardado en el teléfono; no se pudo enviar (¿PC inaccesible?).',
    notConnected: 'Leído en el teléfono. Conecta Health Connect en Ajustes para enviarlo a NEXUS.',
    connected: (last: string | null): string =>
      `Conectado${last ? ` · último envío ${last}` : ' · ningún envío todavía'}`,
    available: 'Disponible, todavía no conectado (Ajustes → Salud conectada).',
    notInstalled: 'Health Connect no está instalado.',
    updateRequired: 'Health Connect necesita una actualización.',
    unavailable: 'No disponible en esta versión de la app.',
    title: 'Datos de salud',
    reading: 'Leyendo…',
    readNow: 'Leer Health Connect ahora',
    openWatch: 'Abrir la app del reloj (sincronizar)',
    watchOpened: (app: string): string =>
      `${app} abierta: espera a que el reloj se sincronice, vuelve y toca «Leer Health Connect ahora».`,
    noWatch: 'No se encontró ninguna app de reloj (Mi Fitness, Samsung Health, Garmin Connect, Fitbit, Zepp).',
    onPhone: 'En el teléfono (14 días)',
    noActivity: 'Ninguna actividad.',
    weighIn: (kg: string): string => `pesaje ${kg} ${unit()}`,
    readLog: 'Lecturas registradas (inicio)',
    readLogHint:
      'Los pasos del día leídos en Health Connect, y los guardados en el teléfono antes y después; debajo, los pasos de cada aplicación.',
    forced: ' · pedida',
    auto: ' · auto',
    error: (error: string): string => ` · fallo: ${error}`,
    readKept: (read: string, before: string, after: string, rows: number): string =>
      ` · leído ${read} · guardado ${before} → ${after}${rows > 1 ? ` · ¡${rows} filas para este día!` : ''}`,
    aggregate: (n: string): string => ` · total Health Connect ${n}, duplicados quitados`,
    cappedFrom: (n: string): string => ` · ${n} leídos, demasiados para la distancia del día: ajustados a tu zancada`,
    beforeDuplicates: (n: string): string => ` (${n} antes de duplicados)`,
    received: 'Recibido por NEXUS (30 días)',
    signIn: 'Conéctate al PC para ver lo que se ha recibido.',
    loadFailed: 'No se pudo cargar (desliza para reintentar).',
    nothing: 'Nada recibido todavía.',
  },
  card: {
    missing: { heightCm: 'tu altura', dateOfBirth: 'tu fecha de nacimiento', sex: 'tu sexo', weighIn: 'un pesaje' },
    title: 'Peso estimado',
    firstWeighIn: 'Añade un pesaje abajo para empezar la estimación.',
    completeProfile: (fields: string): string => `Completa tu perfil: falta ${fields}. Toca para abrirlo.`,
    withSteps: 'con tus pasos',
    withWorkouts: 'con tus sesiones',
    weighed: 'PESADO ESTA MAÑANA',
    estimated: 'PESO ESTIMADO ESTA MAÑANA',
    pace: (kg: string): string => `Tu ritmo en 4 semanas: ${kg} ${unit()} por semana`,
    tomorrow: (kg: string, margin: string): string => `Mañana por la mañana: ${kg} ${unit()} ${margin}`,
    ifGoal: (kcal: string): string => `, si terminas en tu objetivo de ${kcal}`,
    spent: 'Gasto',
    eaten: 'Comido',
    ongoing: 'en curso',
    balance: 'Balance',
    tonight: 'esta noche',
    deficit: 'déficit',
    surplus: 'superávit',
    watch: (kcal: string): string => `El reloj indica +${kcal} de actividad.`,
    learned: (kcal: string): string => `Gasto real: ${kcal}/día, reajustado con tus pesajes.`,
    formula: (reason: string): string => `Gasto calculado con una fórmula. ${reason}`,
    projection: (percent: number, less: boolean): string =>
      `Curva estimada reajustada con tus pesajes: gastas un ${percent} % ${less ? 'menos' : 'más'} de lo calculado.`,
    noSex: 'Sexo no indicado en el perfil: se usa una fórmula media.',
    water: (): string =>
      unit() === 'lb'
        ? 'El agua hace variar el peso de 2 a 4 lb de un día a otro.'
        : 'El agua hace variar el peso de 1 a 2 kg de un día a otro.',
  },
  forecast: {
    shortNight: (hours: string): string => `Noche corta: ${hours}`,
    goodNight: (hours: string): string => `Buena noche: ${hours}`,
    restingHr: (bpm: number): string => `Pulso en reposo +${bpm} por encima de lo habitual`,
    deficitStreak: (n: number): string => `${n}.º día de déficit seguido`,
    yesterdayDeficit: (kcal: number): string => `Déficit de ayer: −${kcal} kcal`,
    yesterdayLoad: 'Día muy activo ayer',
  },
  watch: {
    title: 'RELOJ',
    signIn: 'Conecta tu PC para ver los datos de tu reloj.',
    nothing: 'Nada recibido todavía.',
    day: (day: string, steps: string, sleep: string, active: string): string =>
      `${day}: ${steps}, sueño ${sleep}, ${active} activas`,
    details: 'Detalles y sincronización →',
  },
  diagnostic: {
    androidOnly: 'Solo Android.',
    module: (present: boolean): string => `Módulo nativo: ${present ? 'presente' : 'ausente (reinstala el APK)'}`,
  },
  links: {
    sessions: (on: string, off: string): string =>
      `Tu energía los días con sesión: ${on}/5, frente a ${off}/5 sin ella.`,
    sleep: (on: string, off: string): string =>
      `Tu energía tras una noche de 7 h o más: ${on}/5, frente a ${off}/5 tras una más corta.`,
  },
};
