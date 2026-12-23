// Everything the ready-made panel says. German is the default; a game passes `english` or its own words.
import type { Kind, Lage, Step, Zustellung } from '../hub.ts';
import type { VoiceState } from '../voice.ts';

export interface Words {
  locale: string;
  chat: string;
  open: string;
  close: string;
  back: string;
  talks: string;
  settings: string;
  newTalk: string;
  yourTalks: string;
  signedInAs: (name: string) => string;
  signedIn: string;
  signIn: string;
  tryAgain: string;
  oneMoment: string;
  signInLine: string;
  signInNote: string;
  freshCode: string;
  code: string;
  openLink: string;
  waitingBrowser: string;
  cancel: string;
  expired: string;
  refused: string;
  nothingYet: string;
  looking: string;
  olderTalks: string;
  fromStart: string;
  sayHere: string;
  newMark: string;
  newBelow: string;
  lead: string;
  you: string;
  picture: string;
  draft: string;
  write: string;
  writeListening: string;
  send: string;
  sent: string;
  shot: string;
  addPicture: string;
  retake: string;
  removeShot: string;
  removePicture: string;
  enlarge: string;
  closePicture: string;
  tooMany: string;
  notAPicture: string;
  needWords: string;
  mic: string;
  micStop: string;
  voice: Record<VoiceState, string>;
  voiceSilent: string;
  voiceHearing: string;
  voiceDown: string;
  voiceNone: string;
  voicePrivacy: string;
  language: string;
  goesAlong: string;
  leaveOut: string;
  addPlace: string;
  neverPlace: string;
  sending: string;
  notSent: string;
  tryNow: string;
  offlineKept: string;
  tooLong: (over: number) => string;
  empty: string;
  rejected: (why: string) => string;
  state: Record<Lage, string>;
  short: Record<Lage, string>;
  delivery: Record<Zustellung, string>;
  kind: Record<Kind, string>;
  step: Record<Step['stand'], string>;
  stepsHead: (done: number, total: number, now: number, stopped: boolean) => string;
  stepsAll: (n: number) => string;
  stepsLess: string;
  more: (n: number) => string;
  estimate: (minutes: number) => string;
  estimateNote: (at: Date, over: boolean) => string;
  stop: string;
  stopAll: string;
  stopTitle: string;
  keepGoing: string;
  stopping: string;
  stopFailed: string;
  stopped: string;
  notices: string;
  noticesLine: string;
  chromeAsk: string;
  chromeOn: string;
  chromeBlocked: string;
  chromeMissing: string;
  listenOpen: string;
  listenOpenLine: string;
  shotOpen: string;
  shotOpenLine: string;
  along: string;
  alongLine: string;
  signOut: string;
  paused: string;
  backHint: string;
  lineHint: string;
  finder: string;
  finderKeys: string;
  snap: string;
  newer: string;
  newerLine: string;
  load: string;
  arrived: string;
  arrivedLine: string;
  /** on another page of the game (the public one): the finished wishes are on the test page */
  away: (n: number) => string;
  awayLine: string;
  openTest: string;
  unread: (n: number) => string;
  ago: (iso: string) => string;
  /** the core answers in English; this turns its fixed sentences into the panel's language */
  trouble: (line: string) => string;
}

const dateOf = (iso: string, locale: string) => new Date(iso).toLocaleDateString(locale, { day: 'numeric', month: 'short' });
const seconds = (iso: string) => (Date.now() - new Date(iso).getTime()) / 1000;

const TROUBLE_DE: Record<string, string> = {
  'You are signed out. Sign in again.': 'Du bist abgemeldet. Melde dich neu an.',
  'You no longer have access to this game.': 'Du hast für dieses Spiel keinen Zugang mehr.',
  'This game address is not allowed yet. The owner can add it.': 'Diese Spieladresse ist noch nicht freigegeben.',
  'NoteTree could not take this note.': 'NoteTree konnte diese Nachricht nicht annehmen.',
  'Too many tries. A short pause, then again.': 'Zu viele Versuche. Kurz warten, dann noch einmal.',
  'NoteTree does not answer right now.': 'NoteTree antwortet gerade nicht.',
  'You are offline.': 'Du bist offline.',
  'The sign-in is not open yet. Try again later.': 'Die Anmeldung ist gerade nicht offen. Versuch es später.',
  'NoteTree does not know this yet.': 'NoteTree kennt das noch nicht.',
};

const de: Words = {
  locale: 'de',
  chat: 'KI-Chat',
  open: 'KI-Chat öffnen',
  close: 'Schließen',
  back: 'Alle Gespräche',
  talks: 'Gespräche',
  settings: 'Einstellungen',
  newTalk: 'Neues Gespräch',
  yourTalks: 'Deine Gespräche',
  signedInAs: (name) => `Angemeldet als ${name}`,
  signedIn: 'Angemeldet',
  signIn: 'Anmelden',
  tryAgain: 'Noch einmal',
  oneMoment: 'Einen Moment…',
  signInLine: 'Hier kannst du dir etwas fürs Spiel wünschen. Einmal anmelden, dann bleibt es so.',
  signInNote: 'Kein Passwort im Spiel: Du bestätigst im Browser mit deinem NoteTree-Konto.',
  freshCode: 'Ein neuer Code ist einen Tipp entfernt.',
  code: 'Dein Code',
  openLink: 'Anmeldeseite öffnen',
  waitingBrowser: 'Ich warte auf dich im Browser',
  cancel: 'Abbrechen',
  expired: 'Der Code ist abgelaufen.',
  refused: 'Die Anmeldung wurde nicht angenommen. Bitte den Besitzer um eine Einladung zu diesem Spiel.',
  nothingYet: 'Noch nichts da. Starte ein Gespräch und sag, was du dir wünschst.',
  looking: 'Deine Gespräche kommen…',
  olderTalks: 'Ältere Gespräche kommen…',
  fromStart: 'Von Anfang lesen',
  sayHere: 'Sag oder zeig, was du dir wünschst. Ich antworte dir hier.',
  newMark: 'Neu',
  newBelow: 'Neue Antwort unten',
  lead: 'Spielhilfe',
  you: 'Du',
  picture: 'Bild',
  draft: 'Entwurf',
  write: 'Dein Wunsch …',
  writeListening: 'Sprich. Deine Worte erscheinen hier.',
  send: 'Senden',
  sent: 'Abgeschickt!',
  shot: 'Spielbild',
  addPicture: 'Bild',
  retake: 'Neu im Spiel aufnehmen',
  removeShot: 'Spielbild weglassen',
  removePicture: 'Bild weglassen',
  enlarge: 'Bild vergrößern',
  closePicture: 'Tippen oder Esc zum Schließen',
  tooMany: 'Höchstens vier Bilder je Nachricht.',
  notAPicture: 'Diese Datei ist kein Bild, das ich lesen kann.',
  needWords: 'Schreib kurz, was auf dem Bild anders sein soll.',
  mic: 'Sprechen',
  micStop: 'Fertig gesprochen',
  voice: {
    off: 'Tipp auf das Mikrofon und sprich.',
    asking: 'Dein Browser fragt nach dem Mikrofon. Tippen geht solange.',
    listening: 'Ich höre zu.',
    finishing: 'Ich schreibe deine letzten Wörter auf…',
    blocked: 'Mikrofon blockiert. Erlaube es links neben der Adresse und tipp noch einmal. Tippen geht.',
    missing: 'Kein Mikrofon gefunden. Tippen geht.',
    busy: 'Das Mikrofon ließ sich nicht öffnen, vielleicht nutzt es eine andere App. Tippen geht.',
    unsupported: 'Dieser Browser kann nicht aufnehmen. Tippen geht.',
  },
  voiceSilent: 'Ich höre noch nichts. Ist das richtige Mikrofon gewählt?',
  voiceHearing: 'Ich höre zu. Deine Wörter erscheinen beim Sprechen.',
  voiceDown: 'Die Spracherkennung des Browsers antwortet nicht. Tipp es, oder tipp zweimal aufs Mikrofon.',
  voiceNone: 'Hier macht niemand aus Sprache Wörter. Bitte tipp es.',
  voicePrivacy: 'Dein Browser schreibt mit: Chrome schickt den Ton dafür an Google.',
  language: 'Deine Sprache',
  goesAlong: 'Du sendest mit',
  leaveOut: 'Bei dieser Nachricht weglassen',
  addPlace: 'Ort mitsenden',
  neverPlace: 'Nie mitsenden',
  sending: 'wird gesendet…',
  notSent: 'noch nicht gesendet · bleibt hier',
  tryNow: 'Jetzt versuchen',
  offlineKept: 'Nichts geht verloren. Es geht von selbst weiter, sobald die Verbindung zurück ist.',
  tooLong: (over) => `${over.toLocaleString('de')} Zeichen zu lang. Schick es als zwei Nachrichten.`,
  empty: 'Schreib zuerst ein paar Wörter.',
  rejected: (why) => `Nicht gesendet: ${why} Deine Nachricht ist noch da.`,
  state: {
    ruhig: 'Gerade wird nichts gebaut', wartet: 'Startet gleich', 'rechner-aus': 'Wartet auf den PC', freigabe: 'Wartet auf den Besitzer',
    arbeitet: 'Wird gebaut', frage: 'Eine Frage an dich', fertig: 'Fertig', fehler: 'Das hat nicht geklappt',
  },
  short: { ruhig: '', wartet: 'startet', 'rechner-aus': 'Rechner schläft', freigabe: 'beim Besitzer', arbeitet: 'wird gebaut', frage: 'fragt dich', fertig: 'fertig', fehler: 'Problem' },
  delivery: { wartet: 'wartet auf NoteTree', freigabe: 'wartet auf den Besitzer', angekommen: 'angekommen', abgelehnt: 'abgelehnt', fehler: 'nicht angekommen', angehalten: 'von dir angehalten' },
  kind: { schritt: 'Schritt fertig', angehalten: 'Angehalten', fehler: 'Problem', gesperrt: 'Gesperrt' },
  step: { fertig: 'fertig', laeuft: 'jetzt', offen: 'danach', weg: 'weggefallen' },
  stepsHead: (done, total, now, stopped) =>
    stopped ? `Angehalten · ${done} von ${total} fertig` : done === total ? (total === 1 ? 'Der Schritt ist fertig' : `Alle ${total} Schritte fertig`) : now >= 0 ? `Schritt ${now + 1} von ${total}` : `${done} von ${total} fertig`,
  stepsAll: (n) => `Alle ${n} zeigen`,
  stepsLess: 'Weniger zeigen',
  more: (n) => `und ${n} weitere`,
  estimate: (m) => (m < 60 ? `Etwa ${m} Minute${m === 1 ? '' : 'n'}` : m % 60 === 0 ? `Etwa ${m / 60} Stunde${m === 60 ? '' : 'n'}` : `Etwa ${Math.floor(m / 60)} h ${m % 60} min`),
  estimateNote: (at, over) => (over ? 'dauert länger als geschätzt – läuft noch' : `geschätzt um ${at.toLocaleTimeString('de', { hour: '2-digit', minute: '2-digit' })}`),
  stop: 'Anhalten',
  stopAll: 'Alles anhalten',
  stopTitle: 'Hält alle Arbeiten an diesem Wunsch an',
  keepGoing: 'Weitermachen',
  stopping: 'Wird angehalten…',
  stopFailed: 'Anhalten ging nicht. Versuch es noch einmal.',
  stopped: 'Angehalten',
  notices: 'Sag mir, wenn es fertig ist',
  noticesLine: 'Du hörst einen Klang und siehst eine Zeile im Spiel.',
  chromeAsk: 'Hinweise im Hintergrund erlauben',
  chromeOn: 'Hinweise sind erlaubt. Lass das Spiel geöffnet. Wenn der Browser pausiert, siehst du Antworten bei der Rückkehr.',
  chromeBlocked: 'Dein Browser blockiert Hinweise. Du siehst Antworten beim Zurückkommen. Du kannst Hinweise in den Website-Einstellungen erlauben.',
  chromeMissing: 'Dieser Browser zeigt Hinweise nur im Spiel. Ungelesene Antworten siehst du beim Zurückkommen.',
  listenOpen: 'Beim Öffnen gleich zuhören',
  listenOpenLine: 'Das Mikrofon läuft, sobald der Chat aufgeht.',
  shotOpen: 'Beim Öffnen Spielbild anhängen',
  shotOpenLine: 'Der Moment, in dem du den Chat öffnest, geht mit.',
  along: 'Ort im Spiel mitsenden',
  alongLine: 'Level, Gebiet und Bildrate gehen mit jeder Nachricht mit.',
  signOut: 'Abmelden',
  paused: 'Spiel pausiert',
  backHint: 'zurück ins Spiel',
  lineHint: 'neue Zeile',
  finder: 'Spiel bis zum Moment, den du zeigen willst.',
  finderKeys: 'F2 nimmt auf, Esc behält das alte Bild.',
  snap: 'Aufnehmen',
  newer: 'Eine neue Fassung ist online.',
  newerLine: 'Deine Entwürfe bleiben.',
  load: 'Laden',
  arrived: 'Du bist auf der neuen Fassung.',
  arrivedLine: 'Schließ den Chat und probier es aus.',
  away: (n) => `Fassung ${n} läuft auf der Testseite.`,
  awayLine: 'Hier spielst du die öffentliche Version, ohne die neuen Sachen.',
  openTest: 'Testseite öffnen',
  unread: (n) => `${n} neu`,
  ago: (iso) => {
    const s = seconds(iso);
    if (!(s >= 60)) return 'gerade eben';
    if (s < 3600) return `vor ${Math.floor(s / 60)} min`;
    if (s < 86400) return `vor ${Math.floor(s / 3600)} h`;
    return dateOf(iso, 'de');
  },
  trouble: (line) => TROUBLE_DE[line] ?? line,
};

const en: Words = {
  locale: 'en-GB',
  chat: 'AI chat', open: 'Open AI chat', close: 'Close', back: 'All talks', talks: 'Talks', settings: 'Settings', newTalk: 'New talk', yourTalks: 'Your talks',
  signedInAs: (name) => `Signed in as ${name}`, signedIn: 'Signed in', signIn: 'Sign in', tryAgain: 'Try again', oneMoment: 'One moment…',
  signInLine: 'Ask for changes to your game here. Sign in once and it stays that way.',
  signInNote: 'No password in the game: you confirm with your NoteTree account in the browser.', freshCode: 'A fresh one is one tap away.',
  code: 'Your code', openLink: 'Open sign-in page', waitingBrowser: 'Waiting for you in the browser', cancel: 'Cancel',
  expired: 'The code ran out.', refused: 'That sign-in was not accepted. Ask the owner for an invitation to this game.',
  nothingYet: 'Nothing yet. Start a new talk and say what you wish for.', looking: 'Looking for your talks…', olderTalks: 'Older talks follow…',
  fromStart: 'Read from the start', sayHere: 'Say or show what you wish for. I’ll answer here.', newMark: 'New', newBelow: 'New answer below',
  lead: 'Game guide', you: 'You', picture: 'picture', draft: 'Draft', write: 'Your wish …', writeListening: 'Speak. Your words appear here.',
  send: 'Send', sent: 'Sent!', shot: 'Game picture', addPicture: 'Picture', retake: 'Retake in the game', removeShot: 'Leave the game picture out',
  removePicture: 'Leave this picture out', enlarge: 'Enlarge the picture', closePicture: 'Tap or Esc to close', tooMany: 'At most four pictures go with one note.',
  notAPicture: 'That file is not a picture I can read.', needWords: 'Add a few words about the picture.', mic: 'Speak', micStop: 'Done speaking',
  voice: {
    off: 'Tap the microphone and speak.', asking: 'Your browser is asking for the microphone. Typing works meanwhile.', listening: 'Listening.',
    finishing: 'Writing down your last words…', blocked: 'The microphone is blocked. Allow it left of the address, then tap again. Typing works.',
    missing: 'No microphone found. Typing works.', busy: 'The microphone would not open; another app may hold it. Typing works.',
    unsupported: 'This browser cannot record. Typing works.',
  },
  voiceSilent: 'I hear nothing yet. Is the right microphone chosen?', voiceHearing: 'Listening. Your words appear as you speak.',
  voiceDown: 'The browser’s speech service does not answer. Type it, or tap the microphone twice.', voiceNone: 'Nothing here turns speech into words. Please type it.',
  voicePrivacy: 'Your browser writes the words: Chrome sends the sound to Google for that.', language: 'Your language',
  goesAlong: 'Goes along', leaveOut: 'Leave out of this note', addPlace: 'Add location', neverPlace: 'Never send it',
  sending: 'sending…', notSent: 'not sent yet · kept here', tryNow: 'Try now', offlineKept: 'Nothing is lost. It goes on by itself when the line is back.',
  tooLong: (over) => `Too long by ${over.toLocaleString('en')} characters. Send it as two notes.`, empty: 'Type a few words first.',
  rejected: (why) => `Not sent: ${why} Your note is still here.`,
  state: { ruhig: 'Nothing being built right now', wartet: 'Starting soon', 'rechner-aus': 'Waiting for the PC', freigabe: 'Waiting for the owner', arbeitet: 'Being built', frage: 'A question for you', fertig: 'Done', fehler: 'That did not work' },
  short: { ruhig: '', wartet: 'starting', 'rechner-aus': 'machine asleep', freigabe: 'with the owner', arbeitet: 'being built', frage: 'asks you', fertig: 'done', fehler: 'problem' },
  delivery: { wartet: 'waiting on NoteTree', freigabe: 'waiting for the owner', angekommen: 'received', abgelehnt: 'declined', fehler: 'failed', angehalten: 'stopped by you' },
  kind: { schritt: 'Step done', angehalten: 'Stopped', fehler: 'Problem', gesperrt: 'Blocked' },
  step: { fertig: 'done', laeuft: 'now', offen: 'next', weg: 'dropped' },
  stepsHead: (done, total, now, stopped) =>
    stopped ? `Stopped · ${done} of ${total} done` : done === total ? (total === 1 ? 'The step is done' : `All ${total} steps done`) : now >= 0 ? `Step ${now + 1} of ${total}` : `${done} of ${total} done`,
  stepsAll: (n) => `Show all ${n}`, stepsLess: 'Show less', more: (n) => `and ${n} more`,
  estimate: (m) => (m < 60 ? `About ${m} minute${m === 1 ? '' : 's'}` : m % 60 === 0 ? `About ${m / 60} hour${m === 60 ? '' : 's'}` : `About ${Math.floor(m / 60)} h ${m % 60} min`),
  estimateNote: (at, over) => (over ? 'taking longer than estimated – still going' : `estimated at ${at.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' })}`),
  stop: 'Stop', stopAll: 'Stop everything', stopTitle: 'Stops all work on this wish', keepGoing: 'Keep going', stopping: 'Stopping…', stopFailed: 'Could not stop. Try again.', stopped: 'Stopped',
  notices: 'Tell me when it is done', noticesLine: 'You hear a sound and see a line in the game.', chromeAsk: 'Allow background notifications',
  chromeOn: 'Notifications allowed. Keep the game open. If the browser pauses it, replies appear when you return.',
  chromeBlocked: 'Your browser blocks notifications. You can enable them in site settings or check replies when you return.',
  chromeMissing: 'This browser only shows alerts in the game. Unread replies appear when you return.',
  listenOpen: 'Listen on open', listenOpenLine: 'The microphone starts as soon as the chat opens.', shotOpen: 'Game picture on open', shotOpenLine: 'The moment you open the chat goes along.',
  along: 'Send where I am', alongLine: 'Level, area and frame rate go with every note.', signOut: 'Sign out',
  paused: 'Game paused', backHint: 'back to the game', lineHint: 'new line', finder: 'Play to the moment you want to show.', finderKeys: 'F2 takes it, Esc keeps the old picture.', snap: 'Take it',
  newer: 'A new version is online.', newerLine: 'Your drafts stay.', load: 'Load it', arrived: 'You are on the new version.', arrivedLine: 'Close the chat and try it.',
  away: (n) => `Version ${n} is on the test page.`, awayLine: 'This is the public version, without the new things.', openTest: 'Open test page',
  unread: (n) => `${n} new`,
  ago: (iso) => {
    const s = seconds(iso);
    if (!(s >= 60)) return 'just now';
    if (s < 3600) return `${Math.floor(s / 60)} min ago`;
    if (s < 86400) return `${Math.floor(s / 3600)} h ago`;
    return dateOf(iso, 'en-GB');
  },
  trouble: (line) => line,
};

export const german = de;
export const english = en;
