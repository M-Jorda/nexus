// Mel, 2026-10-11 — Savoir: « l'histoire de l'Espagne, les gros trucs qui se
// sont passés il y a longtemps, puis les événements marquants des dernières
// années, qui ont forgé le pays — un court texte, et un lien vers une vidéo
// YouTube de quelques minutes à 30 minutes max en espagnol ».
// Written into the app (offline, no AI call). Each video was checked on
// 2026-10-11: public, in Spanish, its length below.
// Mel, 2026-11-25 (« l'app en anglais, des mots en français »): each
// chapter in French, English and Spanish, shown in the app's language; the
// videos stay in Spanish.

import type { Locale } from '../i18n';

interface ChapterText {
  years: string;
  title: string;
  text: string;
}

export interface EspanaChapter {
  id: string;
  era: 'old' | 'recent';
  video: { id: string; minutes: number; channel: string };
  fr: ChapterText;
  en: ChapterText;
  es: ChapterText;
}

export const ESPANA_ERAS: ReadonlyArray<{ era: EspanaChapter['era']; title: Record<Locale, string> }> = [
  { era: 'old', title: { fr: 'Il y a longtemps', en: 'Long ago', es: 'Hace mucho tiempo' } },
  { era: 'recent', title: { fr: 'Le XXᵉ siècle et aujourd’hui', en: 'The 20th century and today', es: 'El siglo XX y hoy' } },
];

export const ESPANA_CHAPTERS: EspanaChapter[] = [
  {
    id: 'origines',
    era: 'old',
    video: { id: '-mDDRHz0VZ8', minutes: 20, channel: 'Pero eso es otra Historia' },
    fr: {
      years: 'avant 218 av. J.-C.',
      title: 'Avant Rome : Tartessos, Ibères et Celtes',
      text: 'Avant les Romains, la péninsule est une mosaïque de peuples. Au sud, autour du Guadalquivir, le royaume de Tartessos vend son argent et son cuivre aux Phéniciens, qui fondent des comptoirs sur la côte : Gadir (Cadix) et Malaka, la future Málaga. Les Ibères vivent à l’est et au sud, les Celtes au centre et au nord-ouest, les Celtibères entre les deux. Les Grecs puis les Carthaginois s’installent à leur tour sur les côtes.',
    },
    en: {
      years: 'before 218 BC',
      title: 'Before Rome: Tartessos, Iberians and Celts',
      text: 'Before the Romans, the peninsula is a mosaic of peoples. In the south, around the Guadalquivir, the kingdom of Tartessos sells its silver and copper to the Phoenicians, who found trading posts on the coast: Gadir (Cádiz) and Malaka, the future Málaga. The Iberians live in the east and south, the Celts in the centre and north-west, the Celtiberians in between. The Greeks, then the Carthaginians, settle on the coasts in turn.',
    },
    es: {
      years: 'antes del 218 a. C.',
      title: 'Antes de Roma: Tartessos, íberos y celtas',
      text: 'Antes de los romanos, la península es un mosaico de pueblos. En el sur, en torno al Guadalquivir, el reino de Tartessos vende su plata y su cobre a los fenicios, que fundan factorías en la costa: Gadir (Cádiz) y Malaka, la futura Málaga. Los íberos viven en el este y el sur, los celtas en el centro y el noroeste, los celtíberos entre ambos. Los griegos y después los cartagineses se instalan a su vez en las costas.',
    },
  },
  {
    id: 'hispania',
    era: 'old',
    video: { id: 'wOaa2MmYOKQ', minutes: 11, channel: 'Memorias de Pez' },
    fr: {
      years: '218 av. J.-C. – Vᵉ siècle',
      title: 'Hispania, province romaine',
      text: 'En 218 av. J.-C., en guerre contre Carthage, Rome débarque dans la péninsule. La conquête dure deux siècles, jusqu’aux guerres cantabres sous Auguste. Hispania devient l’une des provinces les plus romanisées : le latin (d’où vient l’espagnol), le droit, les villes, les routes, des aqueducs comme celui de Ségovie. Elle donne à Rome les empereurs Trajan et Hadrien, et le philosophe Sénèque, né à Cordoue.',
    },
    en: {
      years: '218 BC – 5th century',
      title: 'Hispania, a Roman province',
      text: 'In 218 BC, at war with Carthage, Rome lands in the peninsula. The conquest takes two centuries, until the Cantabrian Wars under Augustus. Hispania becomes one of the most Romanised provinces: Latin (where Spanish comes from), law, cities, roads, aqueducts like the one in Segovia. It gives Rome the emperors Trajan and Hadrian, and the philosopher Seneca, born in Córdoba.',
    },
    es: {
      years: '218 a. C. – siglo V',
      title: 'Hispania, provincia romana',
      text: 'En el 218 a. C., en guerra con Cartago, Roma desembarca en la península. La conquista dura dos siglos, hasta las guerras cántabras bajo Augusto. Hispania se convierte en una de las provincias más romanizadas: el latín (de donde viene el español), el derecho, las ciudades, las calzadas, acueductos como el de Segovia. Da a Roma los emperadores Trajano y Adriano, y el filósofo Séneca, nacido en Córdoba.',
    },
  },
  {
    id: 'wisigoths',
    era: 'old',
    video: { id: 'OnTV8xRNmgA', minutes: 17, channel: 'Pero eso es otra Historia' },
    fr: {
      years: 'Vᵉ siècle – 711',
      title: 'Le royaume wisigoth de Tolède',
      text: 'Quand l’Empire romain d’Occident s’effondre, des peuples germaniques entrent dans la péninsule : Suèves, Vandales, Alains, puis les Wisigoths. Ceux-ci font de Tolède leur capitale et unifient presque toute la péninsule. En 589, leur roi Récarède embrasse le catholicisme, ce qui rapproche Wisigoths et Hispano-Romains. Miné par les luttes pour le trône, le royaume s’effondre en 711 face aux armées musulmanes.',
    },
    en: {
      years: '5th century – 711',
      title: 'The Visigothic kingdom of Toledo',
      text: 'When the Western Roman Empire collapses, Germanic peoples enter the peninsula: Suebi, Vandals, Alans, then the Visigoths. They make Toledo their capital and unify almost the whole peninsula. In 589 their king Reccared embraces Catholicism, bringing Visigoths and Hispano-Romans closer. Worn down by fights over the throne, the kingdom collapses in 711 before the Muslim armies.',
    },
    es: {
      years: 'siglo V – 711',
      title: 'El reino visigodo de Toledo',
      text: 'Cuando cae el Imperio romano de Occidente, pueblos germánicos entran en la península: suevos, vándalos, alanos y después los visigodos. Estos hacen de Toledo su capital y unifican casi toda la península. En el 589 su rey Recaredo abraza el catolicismo, lo que acerca a visigodos e hispanorromanos. Minado por las luchas por el trono, el reino se derrumba en el 711 ante los ejércitos musulmanes.',
    },
  },
  {
    id: 'al-andalus',
    era: 'old',
    video: { id: 'iRvKC_-FfUE', minutes: 18, channel: 'Academia Play' },
    fr: {
      years: '711 – 1492',
      title: 'Al-Ándalus',
      text: 'En 711, des troupes arabes et berbères traversent le détroit de Gibraltar et conquièrent presque toute la péninsule en quelques années. Avec le califat de Cordoue, au Xᵉ siècle, Al-Ándalus est l’un des États les plus riches et les plus savants d’Europe : la Mezquita, les sciences, la philosophie, l’irrigation. Il se divise ensuite en petits royaumes, les taifas. Málaga en garde la trace (l’Alcazaba, Gibralfaro), et des milliers de mots espagnols viennent de l’arabe : aceite, almohada, ojalá.',
    },
    en: {
      years: '711 – 1492',
      title: 'Al-Andalus',
      text: 'In 711, Arab and Berber troops cross the Strait of Gibraltar and conquer almost the whole peninsula within a few years. Under the Caliphate of Córdoba, in the 10th century, Al-Andalus is one of the richest and most learned states in Europe: the Mezquita, science, philosophy, irrigation. It later splits into small kingdoms, the taifas. Málaga still bears its mark (the Alcazaba, Gibralfaro), and thousands of Spanish words come from Arabic: aceite, almohada, ojalá.',
    },
    es: {
      years: '711 – 1492',
      title: 'Al-Ándalus',
      text: 'En el 711, tropas árabes y bereberes cruzan el estrecho de Gibraltar y conquistan casi toda la península en pocos años. Con el califato de Córdoba, en el siglo X, Al-Ándalus es uno de los Estados más ricos y sabios de Europa: la Mezquita, las ciencias, la filosofía, el regadío. Después se divide en pequeños reinos, las taifas. Málaga conserva su huella (la Alcazaba, Gibralfaro), y miles de palabras españolas vienen del árabe: aceite, almohada, ojalá.',
    },
  },
  {
    id: 'reconquista',
    era: 'old',
    video: { id: '1lx48U8mQ-U', minutes: 11, channel: 'Memorias de Pez' },
    fr: {
      years: '722 – 1492',
      title: 'La Reconquête',
      text: 'Dans les montagnes du nord, de petits royaumes chrétiens résistent ; la tradition fait commencer la Reconquête à Covadonga, vers 722. Pendant près de huit siècles, León, la Castille, l’Aragon, la Navarre et le Portugal avancent vers le sud, entre guerres, alliances et longues cohabitations. La victoire de Las Navas de Tolosa (1212) ouvre l’Andalousie : Cordoue tombe en 1236, Séville en 1248. Il ne reste alors que le royaume nasride de Grenade, dont fait partie Málaga.',
    },
    en: {
      years: '722 – 1492',
      title: 'The Reconquista',
      text: 'In the northern mountains, small Christian kingdoms hold out; tradition dates the start of the Reconquista to Covadonga, around 722. For nearly eight centuries, León, Castile, Aragon, Navarre and Portugal push south, between wars, alliances and long coexistence. The victory of Las Navas de Tolosa (1212) opens Andalusia: Córdoba falls in 1236, Seville in 1248. Only the Nasrid kingdom of Granada remains, Málaga included.',
    },
    es: {
      years: '722 – 1492',
      title: 'La Reconquista',
      text: 'En las montañas del norte resisten pequeños reinos cristianos; la tradición sitúa el comienzo de la Reconquista en Covadonga, hacia el 722. Durante casi ocho siglos, León, Castilla, Aragón, Navarra y Portugal avanzan hacia el sur, entre guerras, alianzas y largas convivencias. La victoria de Las Navas de Tolosa (1212) abre Andalucía: Córdoba cae en 1236, Sevilla en 1248. Solo queda entonces el reino nazarí de Granada, del que forma parte Málaga.',
    },
  },
  {
    id: '1492',
    era: 'old',
    video: { id: 'kFlvliJXDWo', minutes: 27, channel: 'Academia Play' },
    fr: {
      years: '1469 – 1492',
      title: 'Les Rois catholiques et 1492',
      text: 'Le mariage d’Isabelle de Castille et de Ferdinand d’Aragon (1469) unit les deux grandes couronnes. Ils prennent Málaga en 1487 après un long siège, puis Grenade le 2 janvier 1492 : c’est la fin d’Al-Ándalus. La même année, ils expulsent les Juifs qui refusent de se convertir et financent Christophe Colomb, qui touche l’Amérique le 12 octobre — aujourd’hui la fête nationale espagnole. L’Espagne se tourne vers l’Atlantique.',
    },
    en: {
      years: '1469 – 1492',
      title: 'The Catholic Monarchs and 1492',
      text: 'The marriage of Isabella of Castile and Ferdinand of Aragon (1469) unites the two great crowns. They take Málaga in 1487 after a long siege, then Granada on 2 January 1492: Al-Andalus is over. That same year they expel the Jews who refuse to convert and fund Christopher Columbus, who reaches America on 12 October — today Spain’s national day. Spain turns towards the Atlantic.',
    },
    es: {
      years: '1469 – 1492',
      title: 'Los Reyes Católicos y 1492',
      text: 'El matrimonio de Isabel de Castilla y Fernando de Aragón (1469) une las dos grandes coronas. Toman Málaga en 1487 tras un largo asedio, y luego Granada el 2 de enero de 1492: es el fin de Al-Ándalus. Ese mismo año expulsan a los judíos que se niegan a convertirse y financian a Cristóbal Colón, que llega a América el 12 de octubre, hoy la fiesta nacional de España. España se vuelve hacia el Atlántico.',
    },
  },
  {
    id: 'empire',
    era: 'old',
    video: { id: 'R1DumQhYFm8', minutes: 15, channel: 'Memorias de Pez' },
    fr: {
      years: 'XVIᵉ – XVIIᵉ siècle',
      title: 'L’Empire et le Siècle d’or',
      text: 'Charles Quint, petit-fils des Rois catholiques, hérite en 1516 de l’Espagne, de l’Amérique, des Pays-Bas et d’une partie de l’Italie, puis devient empereur en 1519 : on dira que le soleil ne se couche jamais sur son empire. Son fils Philippe II fait de Madrid la capitale et bâtit l’Escurial. L’argent d’Amérique afflue, mais les guerres en Europe ruinent le pays. C’est aussi le Siècle d’or : Cervantes écrit Don Quichotte, Velázquez peint Les Ménines.',
    },
    en: {
      years: '16th – 17th century',
      title: 'The Empire and the Golden Age',
      text: 'Charles V, grandson of the Catholic Monarchs, inherits Spain, America, the Netherlands and part of Italy in 1516, then becomes emperor in 1519: the sun, people said, never set on his empire. His son Philip II makes Madrid the capital and builds El Escorial. American silver pours in, but wars in Europe ruin the country. It is also the Golden Age: Cervantes writes Don Quixote, Velázquez paints Las Meninas.',
    },
    es: {
      years: 'siglos XVI – XVII',
      title: 'El Imperio y el Siglo de Oro',
      text: 'Carlos V, nieto de los Reyes Católicos, hereda en 1516 España, América, los Países Bajos y parte de Italia, y en 1519 se convierte en emperador: se dirá que en su imperio nunca se pone el sol. Su hijo Felipe II hace de Madrid la capital y construye El Escorial. Llega la plata de América, pero las guerras en Europa arruinan el país. Es también el Siglo de Oro: Cervantes escribe el Quijote, Velázquez pinta Las Meninas.',
    },
  },
  {
    id: 'bourbons',
    era: 'old',
    video: { id: 'IXe06px0iOs', minutes: 8, channel: 'A Rey muerto, Rey puesto' },
    fr: {
      years: '1700 – 1714',
      title: 'Les Bourbons arrivent',
      text: 'En 1700, Charles II meurt sans enfant : c’est la fin des Habsbourg d’Espagne. Il lègue le trône à Philippe d’Anjou, petit-fils de Louis XIV, ce qui déclenche la guerre de Succession. Philippe V l’emporte mais cède Gibraltar à l’Angleterre (traité d’Utrecht, 1713). Après la prise de Barcelone le 11 septembre 1714 — aujourd’hui la fête de la Catalogne —, il supprime les lois propres à l’Aragon et à la Catalogne et centralise le pays. Le roi actuel, Felipe VI, est un Bourbon.',
    },
    en: {
      years: '1700 – 1714',
      title: 'The Bourbons arrive',
      text: 'In 1700 Charles II dies childless: the Spanish Habsburgs come to an end. He leaves the throne to Philip of Anjou, grandson of Louis XIV, which sets off the War of the Spanish Succession. Philip V wins but gives Gibraltar to England (Treaty of Utrecht, 1713). After taking Barcelona on 11 September 1714 — today Catalonia’s national day — he abolishes the laws of Aragon and Catalonia and centralises the country. The present king, Felipe VI, is a Bourbon.',
    },
    es: {
      years: '1700 – 1714',
      title: 'Llegan los Borbones',
      text: 'En 1700 muere Carlos II sin hijos: es el fin de los Austrias españoles. Deja el trono a Felipe de Anjou, nieto de Luis XIV, lo que desata la guerra de Sucesión. Felipe V gana, pero cede Gibraltar a Inglaterra (Tratado de Utrecht, 1713). Tras tomar Barcelona el 11 de septiembre de 1714, hoy la Diada de Cataluña, suprime los fueros de Aragón y Cataluña y centraliza el país. El rey actual, Felipe VI, es un Borbón.',
    },
  },
  {
    id: 'napoleon',
    era: 'old',
    video: { id: 'Xaza3ltRcyc', minutes: 11, channel: 'Memorias de Pez' },
    fr: {
      years: '1808 – 1814',
      title: 'Napoléon et la Constitution de Cadix',
      text: 'En 1808, Napoléon fait abdiquer les rois d’Espagne et place son frère Joseph sur le trône. Le 2 mai, Madrid se soulève ; la répression inspire à Goya ses plus célèbres tableaux. Suit une guerre de six ans, avec l’aide anglaise et une « guérilla », un mot espagnol entré dans toutes les langues. À Cadix assiégée, des députés votent en 1812 la première Constitution espagnole, « la Pepa ». Le XIXᵉ siècle sera une longue lutte entre absolutistes et libéraux.',
    },
    en: {
      years: '1808 – 1814',
      title: 'Napoleon and the Constitution of Cádiz',
      text: 'In 1808 Napoleon forces the Spanish kings to abdicate and puts his brother Joseph on the throne. On 2 May Madrid rises up; the repression inspires Goya’s most famous paintings. Six years of war follow, with British help and a “guerrilla”, a Spanish word that entered every language. In besieged Cádiz, deputies pass the first Spanish Constitution in 1812, “la Pepa”. The 19th century will be a long struggle between absolutists and liberals.',
    },
    es: {
      years: '1808 – 1814',
      title: 'Napoleón y la Constitución de Cádiz',
      text: 'En 1808 Napoleón obliga a abdicar a los reyes de España y pone en el trono a su hermano José. El 2 de mayo Madrid se levanta; la represión inspira a Goya sus cuadros más célebres. Sigue una guerra de seis años, con ayuda inglesa y una «guerrilla», palabra española que ha pasado a todos los idiomas. En el Cádiz sitiado, los diputados aprueban en 1812 la primera Constitución española, «la Pepa». El siglo XIX será una larga lucha entre absolutistas y liberales.',
    },
  },
  {
    id: '1898',
    era: 'old',
    video: { id: 'sVNdLSY1HDo', minutes: 7, channel: 'Academia Play' },
    fr: {
      years: '1810 – 1898',
      title: '1898, la fin de l’Empire',
      text: 'Au début du XIXᵉ siècle, presque toute l’Amérique espagnole prend son indépendance. Il ne reste que Cuba, Porto Rico et les Philippines. En 1898, la guerre contre les États-Unis, née de l’insurrection cubaine, est perdue en quelques mois, et avec elle les dernières colonies. C’est le « Désastre de 98 » : un choc national qui pousse les écrivains de la « génération de 98 » à se demander ce qu’est l’Espagne et comment la moderniser.',
    },
    en: {
      years: '1810 – 1898',
      title: '1898, the end of the Empire',
      text: 'In the early 19th century, almost all of Spanish America becomes independent. Only Cuba, Puerto Rico and the Philippines remain. In 1898 the war against the United States, born of the Cuban uprising, is lost in a few months, and with it the last colonies. It is the “Disaster of 98”: a national shock that leads the writers of the “Generation of 98” to ask what Spain is and how to modernise it.',
    },
    es: {
      years: '1810 – 1898',
      title: '1898, el fin del Imperio',
      text: 'A principios del siglo XIX, casi toda la América española se independiza. Solo quedan Cuba, Puerto Rico y Filipinas. En 1898 la guerra contra Estados Unidos, nacida de la insurrección cubana, se pierde en pocos meses, y con ella las últimas colonias. Es el «Desastre del 98»: un golpe nacional que lleva a los escritores de la «Generación del 98» a preguntarse qué es España y cómo modernizarla.',
    },
  },
  {
    id: 'republique',
    era: 'recent',
    video: { id: 'OZirgERQ2qc', minutes: 10, channel: 'Memorias de Pez' },
    fr: {
      years: '1931 – 1936',
      title: 'La Seconde République',
      text: 'En avril 1931, après des élections municipales gagnées par les républicains dans les villes, le roi Alphonse XIII quitte le pays : la République est proclamée. Elle lance de grandes réformes — droit de vote des femmes, réforme agraire, séparation de l’Église et de l’État, écoles, autonomie de la Catalogne — mais le pays se déchire entre gauche et droite. La violence politique monte, et en février 1936 le Front populaire gagne les élections.',
    },
    en: {
      years: '1931 – 1936',
      title: 'The Second Republic',
      text: 'In April 1931, after municipal elections won by the republicans in the cities, King Alfonso XIII leaves the country: the Republic is proclaimed. It launches major reforms — votes for women, land reform, separation of Church and State, schools, Catalan autonomy — but the country is torn between left and right. Political violence rises, and in February 1936 the Popular Front wins the elections.',
    },
    es: {
      years: '1931 – 1936',
      title: 'La Segunda República',
      text: 'En abril de 1931, tras unas elecciones municipales ganadas por los republicanos en las ciudades, el rey Alfonso XIII deja el país: se proclama la República. Emprende grandes reformas (voto femenino, reforma agraria, separación de la Iglesia y el Estado, escuelas, autonomía de Cataluña), pero el país se desgarra entre izquierda y derecha. La violencia política crece, y en febrero de 1936 gana las elecciones el Frente Popular.',
    },
  },
  {
    id: 'guerre-civile',
    era: 'recent',
    video: { id: 'yj9N9DTtdas', minutes: 20, channel: 'Academia Play' },
    fr: {
      years: '1936 – 1939',
      title: 'La guerre civile',
      text: 'Les 17 et 18 juillet 1936, une partie de l’armée, dont le général Franco, se soulève contre la République. Le coup d’État échoue à moitié et le pays se coupe en deux. L’Allemagne nazie et l’Italie fasciste aident les nationalistes ; l’URSS et les Brigades internationales, les républicains. Guernica est bombardée en 1937. Málaga tombe en février 1937, et ceux qui fuient vers Almería sont mitraillés sur la route : « la Desbandá ». Franco gagne le 1ᵉʳ avril 1939 ; la guerre a fait des centaines de milliers de morts.',
    },
    en: {
      years: '1936 – 1939',
      title: 'The Civil War',
      text: 'On 17 and 18 July 1936, part of the army, General Franco among them, rises against the Republic. The coup half fails and the country splits in two. Nazi Germany and Fascist Italy help the Nationalists; the USSR and the International Brigades, the Republicans. Guernica is bombed in 1937. Málaga falls in February 1937, and those fleeing towards Almería are machine-gunned on the road: “la Desbandá”. Franco wins on 1 April 1939; the war has killed hundreds of thousands.',
    },
    es: {
      years: '1936 – 1939',
      title: 'La Guerra Civil',
      text: 'El 17 y 18 de julio de 1936, una parte del ejército, con el general Franco, se subleva contra la República. El golpe fracasa a medias y el país se parte en dos. La Alemania nazi y la Italia fascista ayudan a los nacionales; la URSS y las Brigadas Internacionales, a los republicanos. Guernica es bombardeada en 1937. Málaga cae en febrero de 1937, y quienes huyen hacia Almería son ametrallados en la carretera: «la Desbandá». Franco gana el 1 de abril de 1939; la guerra deja cientos de miles de muertos.',
    },
  },
  {
    id: 'franquisme',
    era: 'recent',
    video: { id: 'BCrCOFBOM1M', minutes: 13, channel: 'Academia Play' },
    fr: {
      years: '1939 – 1975',
      title: 'Le franquisme',
      text: 'Franco gouverne seul pendant 36 ans. Les premières années sont dures : répression, prisons, exil, faim et isolement. Dans les années 1950, l’alliance avec les États-Unis, puis l’ouverture économique des années 1960, apportent la croissance et le tourisme de masse, qui transforme la Costa del Sol. Mais partis et syndicats libres restent interdits, et les langues régionales sont tenues à l’écart. Franco désigne Juan Carlos de Bourbon pour lui succéder et meurt le 20 novembre 1975.',
    },
    en: {
      years: '1939 – 1975',
      title: 'Francoism',
      text: 'Franco rules alone for 36 years. The first years are hard: repression, prisons, exile, hunger and isolation. In the 1950s the alliance with the United States, then the economic opening of the 1960s, bring growth and mass tourism, which transforms the Costa del Sol. But free parties and unions remain banned, and regional languages are pushed aside. Franco names Juan Carlos de Borbón as his successor and dies on 20 November 1975.',
    },
    es: {
      years: '1939 – 1975',
      title: 'El franquismo',
      text: 'Franco gobierna en solitario durante 36 años. Los primeros años son duros: represión, cárceles, exilio, hambre y aislamiento. En los años cincuenta, la alianza con Estados Unidos y después la apertura económica de los sesenta traen el crecimiento y el turismo de masas, que transforma la Costa del Sol. Pero los partidos y sindicatos libres siguen prohibidos, y las lenguas regionales quedan relegadas. Franco designa a Juan Carlos de Borbón como sucesor y muere el 20 de noviembre de 1975.',
    },
  },
  {
    id: 'transition',
    era: 'recent',
    video: { id: 'y-cpcl2ADXk', minutes: 13, channel: 'Memorias de Pez' },
    fr: {
      years: '1975 – 1978',
      title: 'La Transition et la Constitution',
      text: 'À la mort de Franco, le roi Juan Carlos Iᵉʳ et son Premier ministre Adolfo Suárez démontent la dictature de l’intérieur. Les partis sont légalisés, jusqu’au Parti communiste en 1977, et les premières élections libres depuis 1936 ont lieu en juin 1977. La Constitution, approuvée par référendum le 6 décembre 1978, fait de l’Espagne une monarchie parlementaire et crée les communautés autonomes, dont l’Andalousie. Un passage pacifique souvent cité en modèle, même si l’on débat encore de l’oubli des crimes passés.',
    },
    en: {
      years: '1975 – 1978',
      title: 'The Transition and the Constitution',
      text: 'When Franco dies, King Juan Carlos I and his Prime Minister Adolfo Suárez dismantle the dictatorship from within. Parties are legalised, the Communist Party included in 1977, and the first free elections since 1936 are held in June 1977. The Constitution, approved by referendum on 6 December 1978, makes Spain a parliamentary monarchy and creates the autonomous communities, Andalusia among them. A peaceful transition often held up as a model, though the forgetting of past crimes is still debated.',
    },
    es: {
      years: '1975 – 1978',
      title: 'La Transición y la Constitución',
      text: 'A la muerte de Franco, el rey Juan Carlos I y su presidente del Gobierno Adolfo Suárez desmontan la dictadura desde dentro. Se legalizan los partidos, incluido el Partido Comunista en 1977, y en junio de 1977 se celebran las primeras elecciones libres desde 1936. La Constitución, aprobada en referéndum el 6 de diciembre de 1978, hace de España una monarquía parlamentaria y crea las comunidades autónomas, entre ellas Andalucía. Un paso pacífico citado a menudo como modelo, aunque aún se debate el olvido de los crímenes del pasado.',
    },
  },
  {
    id: '23f',
    era: 'recent',
    video: { id: 'KSR-nXPSqBM', minutes: 11, channel: 'Memorias de Pez' },
    fr: {
      years: '23 février 1981',
      title: 'Le 23-F',
      text: 'Pendant le vote d’investiture d’un nouveau Premier ministre, le lieutenant-colonel Antonio Tejero entre au Congrès avec des gardes civils armés et tire en l’air. Pendant une nuit, le pays retient son souffle. Le roi apparaît à la télévision, en uniforme, pour défendre la Constitution, et le coup d’État échoue. Ce soir-là, la jeune démocratie a tenu.',
    },
    en: {
      years: '23 February 1981',
      title: '23-F',
      text: 'During the investiture vote of a new Prime Minister, Lieutenant Colonel Antonio Tejero storms Congress with armed Civil Guards and fires into the air. For one night the country holds its breath. The king appears on television, in uniform, to defend the Constitution, and the coup fails. That evening, the young democracy held.',
    },
    es: {
      years: '23 de febrero de 1981',
      title: 'El 23-F',
      text: 'Durante la votación de investidura de un nuevo presidente del Gobierno, el teniente coronel Antonio Tejero entra en el Congreso con guardias civiles armados y dispara al aire. Durante una noche, el país contiene la respiración. El rey aparece en televisión, de uniforme, para defender la Constitución, y el golpe fracasa. Esa noche, la joven democracia resistió.',
    },
  },
  {
    id: 'europe',
    era: 'recent',
    video: { id: 'tJZZ2q576ik', minutes: 6, channel: 'RTVE Noticias' },
    fr: {
      years: '1986 – 1992',
      title: 'L’Europe, puis 1992',
      text: 'Sous les socialistes de Felipe González, au pouvoir depuis 1982, l’Espagne entre dans la Communauté européenne le 1ᵉʳ janvier 1986, avec le Portugal. Les fonds européens financent autoroutes, trains et modernisation. En 1992, le pays se montre au monde : Jeux olympiques de Barcelone, Exposition universelle de Séville et premier train à grande vitesse, l’AVE Madrid–Séville.',
    },
    en: {
      years: '1986 – 1992',
      title: 'Europe, then 1992',
      text: 'Under Felipe González’s socialists, in power since 1982, Spain joins the European Community on 1 January 1986, together with Portugal. European funds pay for motorways, trains and modernisation. In 1992 the country shows itself to the world: the Barcelona Olympics, the Seville World Expo and the first high-speed train, the AVE Madrid–Seville.',
    },
    es: {
      years: '1986 – 1992',
      title: 'Europa, y después 1992',
      text: 'Con los socialistas de Felipe González, en el poder desde 1982, España entra en la Comunidad Europea el 1 de enero de 1986, junto a Portugal. Los fondos europeos financian autovías, trenes y modernización. En 1992 el país se muestra al mundo: Juegos Olímpicos de Barcelona, Exposición Universal de Sevilla y el primer tren de alta velocidad, el AVE Madrid-Sevilla.',
    },
  },
  {
    id: 'eta',
    era: 'recent',
    video: { id: 'LprC5DU59TU', minutes: 8, channel: 'Memorias de Pez' },
    fr: {
      years: '1959 – 2018',
      title: 'ETA',
      text: 'ETA naît en 1959 au Pays basque, sous Franco, pour réclamer l’indépendance par les armes. Elle continue de tuer après le retour de la démocratie : plus de 850 morts, dont le chef du gouvernement Carrero Blanco en 1973 et de nombreux civils. L’assassinat du jeune conseiller municipal Miguel Ángel Blanco, en 1997, soulève d’immenses manifestations. Affaiblie par la police et rejetée par la société, ETA renonce à la violence en 2011 et se dissout en 2018.',
    },
    en: {
      years: '1959 – 2018',
      title: 'ETA',
      text: 'ETA is born in 1959 in the Basque Country, under Franco, to demand independence by force of arms. It goes on killing after democracy returns: more than 850 dead, among them the head of government Carrero Blanco in 1973 and many civilians. The murder of the young town councillor Miguel Ángel Blanco, in 1997, brings huge demonstrations. Weakened by the police and rejected by society, ETA renounces violence in 2011 and disbands in 2018.',
    },
    es: {
      years: '1959 – 2018',
      title: 'ETA',
      text: 'ETA nace en 1959 en el País Vasco, bajo Franco, para reclamar la independencia por las armas. Sigue matando tras la vuelta de la democracia: más de 850 muertos, entre ellos el presidente del Gobierno Carrero Blanco en 1973 y numerosos civiles. El asesinato del joven concejal Miguel Ángel Blanco, en 1997, provoca enormes manifestaciones. Debilitada por la policía y rechazada por la sociedad, ETA renuncia a la violencia en 2011 y se disuelve en 2018.',
    },
  },
  {
    id: '11m',
    era: 'recent',
    video: { id: 'HsIm6CmKRU4', minutes: 5, channel: 'Agencia EFE' },
    fr: {
      years: '11 mars 2004',
      title: 'Le 11-M',
      text: 'Trois jours avant des élections, dix bombes explosent dans des trains de banlieue à Madrid : près de 200 morts et environ 2 000 blessés, l’attentat le plus meurtrier de l’histoire du pays, commis par des djihadistes. Le gouvernement de José María Aznar accuse d’abord ETA, alors que les indices pointent ailleurs. La colère est forte : le dimanche suivant, José Luis Rodríguez Zapatero gagne les élections et retire les troupes espagnoles d’Irak.',
    },
    en: {
      years: '11 March 2004',
      title: '11-M',
      text: 'Three days before an election, ten bombs explode in commuter trains in Madrid: nearly 200 dead and about 2,000 injured, the deadliest attack in the country’s history, carried out by jihadists. José María Aznar’s government first blames ETA, while the evidence points elsewhere. Anger runs high: the following Sunday, José Luis Rodríguez Zapatero wins the election and pulls Spanish troops out of Iraq.',
    },
    es: {
      years: '11 de marzo de 2004',
      title: 'El 11-M',
      text: 'Tres días antes de unas elecciones, diez bombas estallan en trenes de cercanías de Madrid: cerca de 200 muertos y unos 2.000 heridos, el atentado más mortífero de la historia del país, cometido por yihadistas. El Gobierno de José María Aznar acusa primero a ETA, aunque los indicios apuntan a otra parte. La indignación es grande: el domingo siguiente, José Luis Rodríguez Zapatero gana las elecciones y retira las tropas españolas de Irak.',
    },
  },
  {
    id: 'crise-2008',
    era: 'recent',
    video: { id: 'N7P2ExRF3GQ', minutes: 7, channel: 'Aleix Saló' },
    fr: {
      years: '2008 – 2014',
      title: 'La crise de 2008',
      text: 'Pendant les années 2000, l’Espagne construit à un rythme record, à crédit : c’est la bulle immobilière. Quand elle éclate avec la crise mondiale de 2008, les chantiers s’arrêtent, des caisses d’épargne s’effondrent et le chômage dépasse 26 % en 2013, plus de 50 % chez les jeunes. Des milliers de familles perdent leur logement, et beaucoup de jeunes partent travailler à l’étranger.',
    },
    en: {
      years: '2008 – 2014',
      title: 'The 2008 crisis',
      text: 'In the 2000s Spain builds at a record pace, on credit: the housing bubble. When it bursts with the global crisis of 2008, building sites stop, savings banks collapse and unemployment passes 26% in 2013, over 50% among the young. Thousands of families lose their homes, and many young people leave to work abroad.',
    },
    es: {
      years: '2008 – 2014',
      title: 'La crisis de 2008',
      text: 'Durante los años 2000, España construye a un ritmo récord, a crédito: es la burbuja inmobiliaria. Cuando estalla con la crisis mundial de 2008, las obras se paran, varias cajas de ahorros se hunden y el paro supera el 26 % en 2013, más del 50 % entre los jóvenes. Miles de familias pierden su vivienda y muchos jóvenes se van a trabajar al extranjero.',
    },
  },
  {
    id: '15m',
    era: 'recent',
    video: { id: 'OM9mhI9o6bM', minutes: 6, channel: 'laSexta Noticias' },
    fr: {
      years: '15 mai 2011',
      title: 'Le 15-M, les Indignés',
      text: 'En pleine crise, des milliers de personnes, surtout jeunes, occupent la Puerta del Sol à Madrid, puis les places de tout le pays, aux cris de « ils ne nous représentent pas ». Le mouvement des Indignés dénonce le chômage, les banques et la corruption. Il fait naître de nouveaux partis, comme Podemos en 2014, et fait éclater aux élections de 2015 le duo PSOE–PP qui gouvernait depuis les années 1980.',
    },
    en: {
      years: '15 May 2011',
      title: '15-M, the Indignados',
      text: 'In the middle of the crisis, thousands of people, mostly young, occupy the Puerta del Sol in Madrid, then squares all over the country, shouting “they don’t represent us”. The Indignados movement denounces unemployment, the banks and corruption. It gives birth to new parties, like Podemos in 2014, and at the 2015 elections breaks up the PSOE–PP pair that had governed since the 1980s.',
    },
    es: {
      years: '15 de mayo de 2011',
      title: 'El 15-M, los Indignados',
      text: 'En plena crisis, miles de personas, sobre todo jóvenes, ocupan la Puerta del Sol de Madrid y después las plazas de todo el país al grito de «no nos representan». El movimiento de los Indignados denuncia el paro, los bancos y la corrupción. De él nacen nuevos partidos, como Podemos en 2014, y en las elecciones de 2015 rompe el bipartidismo PSOE-PP que gobernaba desde los años ochenta.',
    },
  },
  {
    id: 'catalogne',
    era: 'recent',
    video: { id: 'HNFtux_V2AM', minutes: 10, channel: 'Memorias de Pez' },
    fr: {
      years: '2010 – 2017',
      title: 'La Catalogne et le référendum de 2017',
      text: 'La Catalogne a sa langue, ses institutions et une longue histoire propre. Après que le Tribunal constitutionnel a réduit son nouveau statut d’autonomie en 2010, l’indépendantisme grandit. Le 1ᵉʳ octobre 2017, le gouvernement catalan organise un référendum interdit par la justice ; la police intervient dans des bureaux de vote. Le Parlement catalan déclare l’indépendance le 27 octobre, Madrid suspend l’autonomie (article 155), et des dirigeants sont jugés ou s’exilent, comme Carles Puigdemont. Le sujet divise encore le pays.',
    },
    en: {
      years: '2010 – 2017',
      title: 'Catalonia and the 2017 referendum',
      text: 'Catalonia has its own language, institutions and a long history of its own. After the Constitutional Court cut back its new statute of autonomy in 2010, the independence movement grows. On 1 October 2017 the Catalan government holds a referendum banned by the courts; the police step into polling stations. The Catalan Parliament declares independence on 27 October, Madrid suspends autonomy (Article 155), and leaders are tried or go into exile, like Carles Puigdemont. The question still divides the country.',
    },
    es: {
      years: '2010 – 2017',
      title: 'Cataluña y el referéndum de 2017',
      text: 'Cataluña tiene su lengua, sus instituciones y una larga historia propia. Después de que el Tribunal Constitucional recortara su nuevo Estatuto de autonomía en 2010, el independentismo crece. El 1 de octubre de 2017, el Gobierno catalán organiza un referéndum prohibido por la justicia; la policía interviene en colegios electorales. El Parlament declara la independencia el 27 de octubre, Madrid suspende la autonomía (artículo 155) y varios dirigentes son juzgados o se exilian, como Carles Puigdemont. El tema aún divide al país.',
    },
  },
];
