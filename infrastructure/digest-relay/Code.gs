// NEXUS — relais du dev digest (Mel, 2026-11-11 : « que ce soit le téléphone
// qui aille chercher les mails, au cas où le PC ne soit pas allumé »).
//
// Tourne chez Google, sur le compte digest@example.com : le téléphone
// l'appelle en HTTPS et reçoit les digests des 14 derniers jours, TOUS les
// mails de chaque jour (Mel, 2026-11-12 : le digest arrive en deux mails,
// 1/2 et 2/2, et un envoi peut en compléter un plus tôt le même jour). Lecture
// seule : rien n'est marqué lu, déplacé ni supprimé.
//
// Après une modification de ce fichier : Déployer → Gérer les déploiements →
// ✏️ → Version : Nouvelle version → Déployer (l'URL ne change pas).
//
// Installation (une fois) :
// 1. script.google.com, connecté à digest@example.com → Nouveau projet.
// 2. Remplacer le contenu de Code.gs par ce fichier ; changer KEY ci-dessous.
// 3. Déployer → Nouveau déploiement → type « Application Web » ;
//    Exécuter en tant que : Moi ; Qui a accès : Tout le monde → Déployer,
//    autoriser l'accès à Gmail.
// 4. Dans NEXUS (Dev digest), coller l'URL de l'application Web suivie de
//    ?key=<KEY>, par ex. https://script.google.com/macros/s/AKfy…/exec?key=…

const KEY = 'CHANGE-MOI-une-longue-phrase-secrete'

function doGet(e) {
  if (!e || !e.parameter || e.parameter.key !== KEY) {
    return json({ error: 'forbidden' })
  }
  // Les mails que le téléphone a déjà lus (?have=id1,id2…) : leur contenu
  // n'est pas renvoyé, seulement leur identité.
  const have = {}
  String(e.parameter.have || '').split(',').forEach(function (id) {
    if (id) have[id] = true
  })
  const mails = []
  const seen = {}
  GmailApp.search('subject:digest newer_than:14d', 0, 100).forEach(function (thread) {
    thread.getMessages().forEach(function (message) {
      // « Dev Digest - échec - … » : rien à lire, le digest du jour reste.
      if (/[ée]chec|failed/i.test(message.getSubject())) return
      if (seen[message.getId()]) return
      seen[message.getId()] = true
      const date = message.getDate()
      const known = !!have[message.getId()]
      const html = known ? null : message.getBody()
      mails.push({
        id: message.getId(),
        day: Utilities.formatDate(date, 'Europe/Paris', 'yyyy-MM-dd'),
        subject: message.getSubject(),
        receivedAt: date.toISOString(),
        html: html,
        // Le texte brut seulement quand il n'y a pas de HTML (moitié moins lourd).
        text: known || html ? null : message.getPlainBody(),
      })
    })
  })
  // Le plus récent d'abord ; dans un jour, l'ordre d'arrivée se lit sur receivedAt.
  mails.sort(function (a, b) {
    return a.receivedAt < b.receivedAt ? 1 : -1
  })
  return json({ mails: mails })
}

function json(value) {
  return ContentService.createTextOutput(JSON.stringify(value)).setMimeType(ContentService.MimeType.JSON)
}
