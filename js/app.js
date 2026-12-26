// Loup-Garou de Thiercelieux — Assistant du Narrateur
// Dépend de js/roles.js (chargé avant ce script).

const STORAGE_KEY = 'loupgarou_state_v1';
const ROSTER_KEY = 'loupgarou_roster_v1';   // noms des joueurs déjà vus
const LAST_KEY = 'loupgarou_last_v1';       // dernière table (joueurs + composition)
const HISTORY_KEY = 'loupgarou_history_v1'; // parties archivées (stats & récits)
const $app = document.getElementById('app');

// ——— PWA : app installable, utilisable hors ligne ———
if ('serviceWorker' in navigator && location.protocol.startsWith('http') && window === window.top) {
  navigator.serviceWorker.register('sw.js').catch(() => { /* hébergement sans SW */ });
}

// ——— Écran toujours allumé pendant la partie (Wake Lock) ———
let wakeLock = null;
async function updateWakeLock() {
  const want = S.screen === 'game';
  try {
    if (want && !wakeLock && 'wakeLock' in navigator) {
      wakeLock = await navigator.wakeLock.request('screen');
      wakeLock.addEventListener('release', () => { wakeLock = null; });
    } else if (!want && wakeLock) {
      await wakeLock.release(); wakeLock = null;
    }
  } catch (e) { /* refusé ou non supporté */ }
}
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'visible') { wakeLock = null; updateWakeLock(); }
});

// ——— Mémoire des joueurs (persiste d'une partie à l'autre) ———
function loadRoster() {
  try { return JSON.parse(localStorage.getItem(ROSTER_KEY)) || []; } catch (e) { return []; }
}
function rememberPlayers(names) {
  try {
    const roster = loadRoster().filter(n => !names.includes(n));
    localStorage.setItem(ROSTER_KEY, JSON.stringify([...names, ...roster].slice(0, 40)));
  } catch (e) { /* stockage indisponible */ }
}
function loadLastSetup() {
  try { return JSON.parse(localStorage.getItem(LAST_KEY)); } catch (e) { return null; }
}
function rememberLastSetup() {
  try {
    localStorage.setItem(LAST_KEY, JSON.stringify({
      players: S.players.map(p => p.name),
      roleCounts: S.roleCounts, styleId: S.styleId, buildingsEnabled: S.buildingsEnabled,
    }));
  } catch (e) { /* stockage indisponible */ }
}
function makePlayer(name) {
  return { id: Date.now() + Math.floor(Math.random() * 100000), name, roleId: null, alive: true };
}
// ——— Historique des parties (stats & récits) ———
function loadHistory() {
  try { return JSON.parse(localStorage.getItem(HISTORY_KEY)) || []; } catch (e) { return []; }
}
function gameWinnerPredicate(winner) {
  switch (winner) {
    case 'village': return p => !isWolfSide(p) && roleById[p.roleId].camp !== 'solo';
    case 'loups': return p => isWolfSide(p) && p.roleId !== 'loup_blanc';
    case 'amoureux': return p => p.lover;
    case 'flute': return p => p.roleId === 'joueur_flute';
    case 'loup_blanc': return p => p.roleId === 'loup_blanc';
    case 'ange': return p => p.roleId === 'ange';
    default: return () => false;
  }
}
function archiveGame() {
  if (!S.winner || S.historySaved || S.winner === 'personne' && !S.players.length) return;
  const won = gameWinnerPredicate(S.winner);
  const entry = {
    date: Date.now(), winner: S.winner, styleId: S.styleId,
    days: S.dayCount, nights: S.nightNumber,
    players: S.players.map(p => ({
      name: p.name, roleId: p.roleId, wolf: isWolfSide(p), alive: p.alive, won: !!won(p),
    })),
    log: S.log.map(l => `${l.when} — ${l.msg}`),
  };
  try {
    const h = loadHistory(); h.unshift(entry);
    localStorage.setItem(HISTORY_KEY, JSON.stringify(h.slice(0, 50)));
  } catch (e) { /* stockage indisponible */ }
  S.historySaved = true;
}

// ——— Récit de la partie à partager ———
function recapText(entry) {
  const w = WINNER_INFO[entry.winner] || { icon: '🏁', title: 'Fin de partie' };
  const d = new Date(entry.date);
  const wolves = entry.players.filter(p => p.wolf).map(p => p.name);
  const lines = [
    `🐺 LOUP-GAROU — Partie du ${d.toLocaleDateString('fr-FR')} (${entry.players.length} joueurs)`,
    `${w.icon} ${w.title}`,
    `⏳ ${entry.nights} nuit${entry.nights > 1 ? 's' : ''}, ${entry.days} jour${entry.days > 1 ? 's' : ''}`,
    '',
    `Les loups étaient : ${wolves.join(', ') || '—'}`,
    '',
    '🎴 Les rôles :',
    ...entry.players.map(p => `  ${p.won ? '🏆' : p.alive ? '🙂' : '💀'} ${p.name} — ${roleById[p.roleId]?.icon || ''} ${roleById[p.roleId]?.name || p.roleId}`),
    '',
    '📜 Chronique :',
    ...entry.log.map(l => `  ${l}`),
  ];
  return lines.join('\n');
}
async function shareText(text) {
  try {
    if (navigator.share) { await navigator.share({ text }); return; }
  } catch (e) { if (e && e.name === 'AbortError') return; }
  try {
    await navigator.clipboard.writeText(text);
    toast('📋 Récit copié ! Collez-le dans votre discussion de groupe.');
  } catch (e) {
    const ta = document.createElement('textarea');
    ta.value = text; document.body.appendChild(ta); ta.select();
    try { document.execCommand('copy'); toast('📋 Récit copié !'); } catch (e2) { toast('Impossible de copier automatiquement.'); }
    ta.remove();
  }
}

// Remet les joueurs à neuf (mêmes noms, tout état de partie effacé).
function resetPlayersForNewGame() {
  S.players.forEach(p => {
    p.alive = true; p.roleId = null;
    p.capitaine = false; p.lover = false; p.charmed = false; p.noVote = false; p.infected = false;
    delete p.camp; delete p.building;
  });
}

// ————————————————————————————— État —————————————————————————————
const defaultState = () => ({
  screen: 'home',            // home | players | roles | deal | game
  tab: 'flow',               // flow | players | log | help
  settings: { debateSec: 240, voteSec: 60 },
  players: [],               // {id, name, roleId, alive, capitaine, lover, charmed, noVote, camp?, infected}
  roleCounts: {},
  styleId: null,             // style de partie appliqué (repère visuel)
  seatingDone: false,        // ordre de table confirmé (ou ignoré)
  seatTemp: [],              // ids touchés dans l'ordre, sur l'écran de placement
  afterSeating: false,       // enchaîner vers la distribution après le placement
  buildingsEnabled: false,   // extension « Le Village » (bâtiments)
  eventsEnabled: false,      // cartes Événements (inspirées Nouvelle Lune)
  historySaved: false,       // partie déjà archivée dans l'historique
  villageScreen: false,      // affichage public « écran du village »
  dealMode: null,            // 'phone' | 'list'
  dealDone: [],              // ids ayant vu leur carte
  dealShow: null,            // id en cours de révélation (mode téléphone)
  dealRevealed: false,
  phase: 'night',            // night | morning | day
  nightNumber: 0,
  dayCount: 0,
  night: null,               // {steps, idx, actions, temp}
  day: null,                 // {stage, voteRound, pendingElimId}
  announce: { deaths: [], queue: [] },
  flags: {},
  log: [],
  winner: null,
  winnerDismissed: false,
  victoryShown: false,       // le narrateur a lu les dernières morts, place à la victoire
});

let S = defaultState();

function save() { try { localStorage.setItem(STORAGE_KEY, JSON.stringify(S)); } catch (e) { /* stockage indisponible */ } }
function update() { save(); render(); }
function byId(id) { return S.players.find(p => p.id === id); }
function alivePlayers() { return S.players.filter(p => p.alive); }
function campOf(p) { return p.camp || roleById[p.roleId]?.camp || 'village'; }
function isWolfSide(p) { return campOf(p) === 'loups' || p.roleId === 'loup_blanc'; }
function isWolfRole(id) { return roleById[id].camp === 'loups' || id === 'loup_blanc'; }
function roleInPlay(id) { return S.players.some(p => p.roleId === id); }
function roleAlive(id) { return S.players.some(p => p.roleId === id && p.alive); }
// Rôles villageois : plus aucun pouvoir une fois l'Ancien tué par le village.
function villagePower(id) { return S.flags.ancienPowersLost ? undefined : playerWithRole(id); }
function playerWithRole(id) { return S.players.find(p => p.roleId === id && p.alive); }
function esc(s) { return String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c])); }
function gameStarted() { return !!S.night && S.nightNumber > 0 && S.players.length > 0; }
function contextLabel() {
  if (S.phase === 'night') return `Nuit ${S.nightNumber}`;
  return `Jour ${S.dayCount}`;
}
function addLog(msg) { S.log.push({ when: contextLabel(), msg }); }

// Confirmation et notifications intégrées (les popups natives sont bloquées
// dans certains contextes : PWA, iframes sandboxées…)
let confirmBox = null; // {text, action, arg}
let toastMsg = null, toastHandle = null;
function askConfirm(text, action, arg) { confirmBox = { text, action, arg }; render(); }
function toast(msg) {
  toastMsg = msg;
  clearTimeout(toastHandle);
  toastHandle = setTimeout(() => { toastMsg = null; const el = document.getElementById('toast'); if (el) el.remove(); }, 2600);
  render();
}

const CAUSE_LABEL = {
  loups: 'dévoré(e) par les Loups-Garous',
  gml: 'dévoré(e) par le Grand Méchant Loup',
  loup_blanc: 'tué(e) par le Loup Blanc',
  sorciere: 'empoisonné(e) par la Sorcière',
  vote: 'éliminé(e) par le vote du village',
  bouc: 'éliminé(e) à la place des autres (égalité au vote)',
  chasseur: 'abattu(e) par le Chasseur',
  chagrin: 'mort(e) de chagrin (amoureux)',
  rouille: 'mort de l’épée rouillée du Chevalier',
  manuel: 'éliminé(e) (décision du narrateur)',
};

// ——————————————————————— Sons / vibrations ———————————————————————
let _audioCtx = null;
function audioCtx() {
  if (!_audioCtx) _audioCtx = new (window.AudioContext || window.webkitAudioContext)();
  if (_audioCtx.state === 'suspended') _audioCtx.resume();
  return _audioCtx;
}
function soundOn() { return S.settings.sound !== false; }

function beep(times = 3) {
  if (!soundOn()) return;
  try {
    const ctx = audioCtx();
    for (let i = 0; i < times; i++) {
      const o = ctx.createOscillator(), g = ctx.createGain();
      o.connect(g); g.connect(ctx.destination);
      o.frequency.value = 880; g.gain.value = 0.15;
      o.start(ctx.currentTime + i * 0.35);
      o.stop(ctx.currentTime + i * 0.35 + 0.2);
    }
  } catch (e) { /* audio indisponible */ }
  if (navigator.vibrate) navigator.vibrate([200, 100, 200]);
}

// Ambiances synthétisées (aucun fichier externe) :
// hurlement à la tombée de la nuit, aube au réveil, cloche au vote.
function playAmbience(kind) {
  if (!soundOn()) return;
  try {
    const ctx = audioCtx();
    const t0 = ctx.currentTime;
    if (kind === 'howl') {
      // Hurlement de loup : glissando avec vibrato, deux voix légèrement désaccordées
      [0, 6].forEach(detune => {
        const o = ctx.createOscillator(), g = ctx.createGain(), v = ctx.createOscillator(), vg = ctx.createGain();
        o.type = 'sine'; o.detune.value = detune;
        v.frequency.value = 5.5; vg.gain.value = 9;
        v.connect(vg); vg.connect(o.frequency);
        o.frequency.setValueAtTime(240, t0);
        o.frequency.linearRampToValueAtTime(540, t0 + 0.55);
        o.frequency.setValueAtTime(540, t0 + 0.9);
        o.frequency.linearRampToValueAtTime(360, t0 + 1.8);
        g.gain.setValueAtTime(0.0001, t0);
        g.gain.exponentialRampToValueAtTime(0.14, t0 + 0.35);
        g.gain.setValueAtTime(0.14, t0 + 1.1);
        g.gain.exponentialRampToValueAtTime(0.0001, t0 + 2);
        o.connect(g); g.connect(ctx.destination);
        o.start(t0); v.start(t0); o.stop(t0 + 2.05); v.stop(t0 + 2.05);
      });
    } else if (kind === 'dawn') {
      // Aube : trois notes ascendantes claires
      [523.25, 659.25, 783.99].forEach((f, i) => {
        const o = ctx.createOscillator(), g = ctx.createGain();
        o.type = 'triangle'; o.frequency.value = f;
        const t = t0 + i * 0.22;
        g.gain.setValueAtTime(0.0001, t);
        g.gain.exponentialRampToValueAtTime(0.16, t + 0.03);
        g.gain.exponentialRampToValueAtTime(0.0001, t + 0.45);
        o.connect(g); g.connect(ctx.destination);
        o.start(t); o.stop(t + 0.5);
      });
    } else if (kind === 'bell') {
      // Cloche du vote : fondamentale + partiel, longue résonance
      [[440, 0.18], [880, 0.1], [1318, 0.05]].forEach(([f, vol]) => {
        const o = ctx.createOscillator(), g = ctx.createGain();
        o.type = 'sine'; o.frequency.value = f;
        g.gain.setValueAtTime(vol, t0);
        g.gain.exponentialRampToValueAtTime(0.0001, t0 + 1.6);
        o.connect(g); g.connect(ctx.destination);
        o.start(t0); o.stop(t0 + 1.65);
      });
    }
  } catch (e) { /* audio indisponible */ }
}

// ——————————————————————— Minuteurs (hors état sauvegardé) ———————————————————————
const timers = {}; // key -> {remaining, running, handle, total}
function timerEnsure(key, secs) {
  if (!timers[key]) timers[key] = { remaining: secs, total: secs, running: false, handle: null };
  return timers[key];
}
function timerToggle(key) {
  const t = timers[key]; if (!t) return;
  if (t.running) { clearInterval(t.handle); t.running = false; }
  else {
    t.running = true;
    t.handle = setInterval(() => {
      t.remaining--;
      if (t.remaining <= 0) { t.remaining = 0; clearInterval(t.handle); t.running = false; beep(); }
      timerPaint(key);
    }, 1000);
  }
  timerPaint(key);
}
function timerReset(key, secs) {
  const t = timers[key]; if (!t) return;
  clearInterval(t.handle); t.running = false; t.remaining = secs ?? t.total; t.total = secs ?? t.total;
  timerPaint(key);
}
// Met tous les minuteurs en pause (changement de phase : rien ne doit sonner la nuit).
function stopTimers() {
  Object.values(timers).forEach(t => { clearInterval(t.handle); t.running = false; });
}
function timerAdd(key, secs) { const t = timers[key]; if (!t) return; t.remaining += secs; t.total = Math.max(t.total, t.remaining); timerPaint(key); }
function timerPaint(key) {
  const t = timers[key]; if (!t) return;
  const low = t.remaining <= 10 && t.remaining > 0;
  // Le grand affichage de l'écran du village suit le même minuteur
  [`timer-${key}`, `timerbig-${key}`].forEach(id => {
    const el = document.getElementById(id); if (!el) return;
    el.textContent = fmtTime(t.remaining); el.classList.toggle('warning', low);
  });
  const btn = document.getElementById(`timerbtn-${key}`); if (btn) btn.innerHTML = timerLabel(t);
  const bar = document.getElementById(`timerbar-${key}`);
  if (bar) { bar.style.width = `${timerPct(t)}%`; bar.classList.toggle('warning', low); }
}
function fmtTime(s) { return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`; }
// ————————————————————————— Nuit : construction des étapes —————————————————————————
function buildNight() {
  const n = S.nightNumber;
  const steps = [];
  const add = s => steps.push(s);

  add({ key: 'intro', icon: '🌙', title: `Nuit ${n} — Le village s'endort`, ui: 'info',
    say: 'Le village s’endort… Tous les joueurs ferment les yeux.',
    help: n === 1 ? 'Vérifiez que tout le monde a bien vu sa carte avant de commencer.' : null });

  if (n === 1 && roleAlive('voleur')) add({ key: 'voleur', roleId: 'voleur', ui: 'voleur',
    say: 'Voleur, réveille-toi. Je te présente les deux cartes du milieu. Tu peux échanger ta carte contre l’une d’elles.',
    help: 'Si les deux cartes du milieu sont des Loups-Garous, il DOIT échanger. Si son rôle change, mettez-le à jour ci-dessous.' });

  if (villagePower('comedien') && (S.flags.comedienNights || 0) < 3) add({ key: 'comedien', roleId: 'comedien', ui: 'comedien',
    say: 'Comédien, réveille-toi. Choisis l’un des pouvoirs mis de côté.',
    help: 'Le Comédien utilise ce pouvoir jusqu’à la prochaine nuit, puis la carte est défaussée. Appelez-le au moment adéquat si son pouvoir choisi agit la nuit.' });

  if (n === 1 && roleAlive('cupidon')) add({ key: 'cupidon', roleId: 'cupidon', ui: 'pickMulti', need: 2,
    say: 'Cupidon, réveille-toi. Désigne les deux amoureux.',
    help: 'Touchez ensuite la tête des deux amoureux : ils se réveillent et se reconnaissent (sans montrer leur carte).' });

  if (n === 1 && roleAlive('enfant_sauvage')) add({ key: 'enfant_sauvage', roleId: 'enfant_sauvage', ui: 'pick',
    say: 'Enfant Sauvage, réveille-toi. Choisis ton modèle.',
    help: 'Si ce modèle meurt, l’Enfant Sauvage deviendra Loup-Garou (l’app vous préviendra).' });

  if (n === 1 && roleAlive('chien_loup')) add({ key: 'chien_loup', roleId: 'chien_loup', ui: 'chienloup',
    say: 'Chien-Loup, réveille-toi. Choisis ton camp : Villageois ou Loup-Garou ?',
    help: 'S’il choisit les loups, il se réveillera chaque nuit avec eux.' });

  if (n === 1 && roleInPlay('trois_freres')) add({ key: 'freres', icon: '👨‍👨‍👦', title: 'Les Trois Frères', ui: 'info', briefRoleId: 'trois_freres',
    say: 'Les Trois Frères, réveillez-vous et reconnaissez-vous.',
    help: 'Vous pourrez les réveiller de temps en temps (nuits suivantes) pour qu’ils se concertent en silence.' });

  if (n === 1 && roleInPlay('deux_soeurs')) add({ key: 'soeurs', icon: '👭', title: 'Les Deux Sœurs', ui: 'info', briefRoleId: 'deux_soeurs',
    say: 'Les Deux Sœurs, réveillez-vous et reconnaissez-vous.',
    help: 'Vous pourrez les réveiller de temps en temps (nuits suivantes) pour qu’elles se concertent en silence.' });

  if (villagePower('salvateur')) add({ key: 'salvateur', roleId: 'salvateur', ui: 'pick', allowSelf: true,
    say: 'Salvateur, réveille-toi. Qui veux-tu protéger cette nuit ?',
    help: 'Il ne peut pas protéger la même personne deux nuits de suite. La protection ne vaut que contre l’attaque des loups.' });

  if (villagePower('voyante')) add({ key: 'voyante', roleId: 'voyante', ui: 'voyante',
    say: 'Voyante, réveille-toi. Désigne le joueur dont tu veux connaître la véritable identité.',
    help: null });

  if (villagePower('renard') && !S.flags.renardLost) add({ key: 'renard', roleId: 'renard', ui: 'renard',
    say: 'Renard, réveille-toi. Veux-tu flairer un groupe de trois joueurs ?',
    help: 'Il désigne un joueur : vous répondez OUI si ce joueur ou l’un de ses deux voisins vivants est un Loup-Garou. Si la réponse est NON, il perd son pouvoir.' });

  const wolves = alivePlayers().filter(isWolfSide);
  if (wolves.length) add({ key: 'loups', icon: '🐺', title: 'Les Loups-Garous', ui: 'pick', optional: true, briefRoleId: 'loup',
    say: 'Loups-Garous, réveillez-vous et désignez votre victime.',
    help: `Loups à appeler : ${wolves.map(p => p.name).join(', ')}.` +
      (villagePower('petite_fille') ? ' 👧 La Petite Fille peut espionner discrètement.' : '') });

  if (roleAlive('infect_pere') && !S.flags.infectUsed && wolves.length) add({ key: 'infect', roleId: 'infect_pere', ui: 'infect',
    say: 'Infect Père des Loups, veux-tu infecter la victime ?',
    help: 'Une seule fois par partie : la victime ne meurt pas et devient Loup-Garou (elle garde sa carte et se réveillera avec les loups).' });

  if (roleAlive('grand_mechant_loup') && !S.flags.wolfDied) add({ key: 'gml', roleId: 'grand_mechant_loup', ui: 'pick', optional: true,
    say: 'Grand Méchant Loup, réveille-toi seul. Désigne une seconde victime.',
    help: 'Il perd ce pouvoir dès qu’un loup est éliminé.' });

  if (roleAlive('loup_blanc') && n % 2 === 0) add({ key: 'loup_blanc', roleId: 'loup_blanc', ui: 'pick', optional: true, onlyWolves: true,
    say: 'Loup Blanc, réveille-toi seul. Veux-tu dévorer un Loup-Garou ?',
    help: 'Une nuit sur deux, il peut éliminer un loup.' });

  if (villagePower('sorciere')) add({ key: 'sorciere', roleId: 'sorciere', ui: 'sorciere',
    say: 'Sorcière, réveille-toi. Voici la victime des loups. Veux-tu utiliser une potion ?',
    help: null });

  if (roleAlive('joueur_flute')) add({ key: 'flute', roleId: 'joueur_flute', ui: 'flute',
    say: 'Joueur de Flûte, réveille-toi. Charme deux nouveaux joueurs.',
    help: 'Touchez ensuite les joueurs charmés : ils se réveillent et se reconnaissent entre charmés.' });

  if (villagePower('corbeau')) add({ key: 'corbeau', roleId: 'corbeau', ui: 'pick', optional: true,
    say: 'Corbeau, réveille-toi. Désigne le joueur qui aura deux voix de plus contre lui au réveil.',
    help: null });

  add({ key: 'fin', icon: '🌅', title: 'Fin de la nuit', ui: 'fin',
    say: 'Le village se réveille !',
    help: 'Vérifiez le récapitulatif ci-dessous avant d’annoncer les morts.' });

  S.night = { steps, idx: 0, actions: {}, temp: [] };
}

// ————————————————————————— Résolution de la nuit —————————————————————————
// Le joueur est-il sous la protection du Salvateur cette nuit ?
// Elle bloque toute attaque de loup (meute, Grand Méchant Loup, Loup Blanc,
// infection), mais ni la potion de mort, ni le chagrin d'amour.
function isProtected(id) { return id != null && S.night?.actions.salvateur === id; }

// Le Renard flaire le joueur désigné et ses deux voisins vivants.
function renardGroup(id) {
  const alive = alivePlayers();
  const i = alive.findIndex(p => p.id === id);
  return i < 0 ? [] : [alive[(i - 1 + alive.length) % alive.length], alive[i], alive[(i + 1) % alive.length]];
}

// Journal des choix de la nuit, écrit une seule fois quand ils sont définitifs.
function logNightChoices() {
  const A = S.night.actions;
  const name = id => byId(id)?.name;
  if (A.cupidon?.length) addLog(`💘 Amoureux : ${A.cupidon.map(name).join(' ❤️ ')}`);
  if (A.enfant_sauvage != null) addLog(`🐒 Modèle de l'Enfant Sauvage : ${name(A.enfant_sauvage)}`);
  if (A.chien_loup === 'loups') addLog(`🐕 Le Chien-Loup (${S.players.find(p => p.roleId === 'chien_loup')?.name}) rejoint les Loups-Garous.`);
  if (A.chien_loup === 'village') addLog('🐕 Le Chien-Loup reste dans le camp du Village.');
  if (A.salvateur != null) addLog(`🛡️ Protégé cette nuit : ${name(A.salvateur)}`);
  if (A.loups != null) addLog(`🐺 Les loups attaquent ${name(A.loups)}`);
}

function resolveNight() {
  const A = S.night.actions;
  S.announce = { deaths: [], queue: [] };

  // Si le narrateur est revenu en arrière et a changé la cible ou la protection,
  // un pouvoir dépensé pour rien est rendu.
  if (A.infectTarget != null && (A.infectTarget !== A.loups || isProtected(A.infectTarget))) {
    A.infectTarget = null; S.flags.infectUsed = false;
  }
  if (A.sorciereSave != null && (![A.loups, A.gml].includes(A.sorciereSave) || isProtected(A.sorciereSave) || A.sorciereSave === A.infectTarget)) {
    A.sorciereSave = null; S.flags.sorciereVieUsed = false;
  }
  if (A.renard != null && !renardGroup(A.renard).some(isWolfSide)) S.flags.renardLost = true;
  logNightChoices();

  if (A.salvateur != null) S.flags.lastProtected = A.salvateur; else S.flags.lastProtected = null;
  if (roleAlive('comedien')) S.flags.comedienNights = (S.flags.comedienNights || 0) + 1;

  // Charmés
  (A.flute || []).forEach(id => { const p = byId(id); if (p) p.charmed = true; });
  if ((A.flute || []).length) addLog(`🪈 Charmés cette nuit : ${(A.flute).map(id => byId(id)?.name).join(', ')}`);

  S.flags.corbeauTarget = A.corbeau ?? null;
  if (A.corbeau != null) addLog(`🐦‍⬛ Le Corbeau vise ${byId(A.corbeau)?.name} (+2 voix au prochain vote)`);

  // Victimes des loups
  const victims = [];
  if (A.loups != null) victims.push({ id: A.loups, cause: 'loups' });
  if (A.gml != null && A.gml !== A.loups) victims.push({ id: A.gml, cause: 'gml' });

  for (const v of victims) {
    const p = byId(v.id); if (!p || !p.alive) continue;
    if (isProtected(v.id)) {
      addLog(`🛡️ ${p.name} attaqué(e) mais protégé(e) par le Salvateur.`);
      S.announce.queue.push({ type: 'info', text: `🛡️ ${p.name} a été protégé(e) par le Salvateur : aucune mort à annoncer pour cette attaque.` });
      continue;
    }
    if (A.infectTarget === v.id) {
      p.camp = 'loups'; p.infected = true;
      addLog(`🧟 ${p.name} a été infecté(e) : il/elle rejoint les Loups-Garous (secret).`);
      S.announce.queue.push({ type: 'info', text: `🧟 ${p.name} a été infecté(e) par l'Infect Père des Loups : PAS de mort à annoncer pour lui/elle. Il/elle se réveillera désormais avec les loups.` });
      continue;
    }
    if (A.sorciereSave === v.id) {
      addLog(`🧪 ${p.name} sauvé(e) par la potion de vie de la Sorcière.`);
      S.announce.queue.push({ type: 'info', text: `🧪 ${p.name} a été sauvé(e) par la Sorcière : aucune mort à annoncer pour cette attaque.` });
      continue;
    }
    if (p.roleId === 'ancien' && !S.flags.ancienExtraUsed) {
      S.flags.ancienExtraUsed = true;
      addLog(`👴 L'Ancien (${p.name}) a résisté à l'attaque des loups.`);
      S.announce.queue.push({ type: 'info', text: `👴 L'Ancien (${p.name}) a survécu à sa première attaque : n'annoncez AUCUNE mort pour cette attaque. Ne le révélez pas !` });
      continue;
    }
    killPlayer(v.id, v.cause);
  }

  if (isProtected(A.loup_blanc)) {
    const p = byId(A.loup_blanc);
    addLog(`🛡️ ${p.name} attaqué(e) par le Loup Blanc mais protégé(e) par le Salvateur.`);
    S.announce.queue.push({ type: 'info', text: `🛡️ ${p.name} a été protégé(e) par le Salvateur : aucune mort à annoncer pour l'attaque du Loup Blanc.` });
  } else if (A.loup_blanc != null) killPlayer(A.loup_blanc, 'loup_blanc');
  if (A.sorciereKill != null) killPlayer(A.sorciereKill, 'sorciere');

  // Épée rouillée du Chevalier (contamination la nuit suivante)
  if (S.flags.chevalierRustId != null) {
    const rp = byId(S.flags.chevalierRustId);
    if (rp && rp.alive) killPlayer(rp.id, 'rouille');
    S.flags.chevalierRustId = null;
  }

  S.phase = 'morning';
  checkVictory();
}

// ————————————————————————— Morts & cascades —————————————————————————
function killPlayer(id, cause) {
  const p = byId(id);
  if (!p || !p.alive) return;
  p.alive = false;
  const role = roleById[p.roleId];
  addLog(`💀 ${p.name} (${role.icon} ${role.name}) ${CAUSE_LABEL[cause] || cause}`);
  S.announce.deaths.push({ id, cause });
  if (isWolfSide(p)) S.flags.wolfDied = true;

  // Ange : gagne s'il meurt au tout premier tour
  if (p.roleId === 'ange' && !S.winner) {
    const firstNight = S.phase === 'night' && S.nightNumber === 1 && (cause === 'loups' || cause === 'gml');
    const firstVote = cause === 'vote' && S.dayCount === 1;
    if (firstNight || firstVote) S.winner = 'ange';
  }

  const Q = S.announce.queue;
  if (p.capitaine) {
    p.capitaine = false;
    Q.push({ type: 'capitaine', playerId: id, text: `👑 ${p.name} était Capitaine : il désigne son successeur avant de partir.` });
  }
  if (p.lover) {
    const partner = S.players.find(x => x.lover && x.id !== id && x.alive);
    if (partner) {
      Q.push({ type: 'info', text: `💔 ${partner.name} était en couple avec ${p.name} : il/elle meurt de chagrin !${S.phase === 'night' && isProtected(partner.id) ? ' (La protection du Salvateur ne vaut que contre les loups, pas contre le chagrin.)' : ''}` });
      killPlayer(partner.id, 'chagrin');
    }
  }
  if (p.roleId === 'chasseur') {
    if (S.flags.ancienPowersLost) Q.push({ type: 'info', text: `🏹 ${p.name} était Chasseur, mais les pouvoirs des villageois sont perdus (mort de l'Ancien) : pas de tir.` });
    else Q.push({ type: 'chasseur', playerId: id, text: `🏹 ${p.name} était Chasseur : il tire une dernière balle ! Qui abat-il ?` });
  }
  if (p.roleId === 'chevalier' && !S.flags.ancienPowersLost && (cause === 'loups' || cause === 'gml')) {
    Q.push({ type: 'chevalier', playerId: id, text: `⚔️ ${p.name} était le Chevalier à l'Épée Rouillée : le premier Loup-Garou à sa gauche est contaminé et mourra la nuit prochaine. Choisissez ce loup (ne rien annoncer au village).` });
  }
  if (p.roleId === 'ancien' && ['vote', 'sorciere', 'chasseur'].includes(cause) && !S.flags.ancienPowersLost) {
    S.flags.ancienPowersLost = true;
    Q.push({ type: 'info', text: `⚠️ L'Ancien a été tué par le village : TOUS les villageois perdent leurs pouvoirs pour le reste de la partie !` });
  }
  if (S.flags.modelId === id) {
    const enfant = S.players.find(x => x.roleId === 'enfant_sauvage' && x.alive && campOf(x) !== 'loups');
    if (enfant) {
      enfant.camp = 'loups';
      Q.push({ type: 'info', text: `🐒 Le modèle de l'Enfant Sauvage est mort : ${enfant.name} devient Loup-Garou (ne rien annoncer). Appelez-le désormais avec les loups.` });
      addLog(`🐒 ${enfant.name} (Enfant Sauvage) rejoint les Loups-Garous.`);
    }
  }
}

// ————————————————————————— Victoire —————————————————————————
function checkVictory() {
  if (!S.winner) {
    const w = findWinner();
    if (w && !(S.flags.ignoredWinners || []).includes(w)) S.winner = w;
  }
  // Partie finie : plus besoin de successeur ni de contamination, on ne garde que les infos
  if (S.winner && !S.winnerDismissed) S.announce.queue = S.announce.queue.filter(q => q.type === 'info');
}

function findWinner() {
  const alive = alivePlayers();
  if (!alive.length) return 'personne';
  // Le Chasseur n'a pas encore tiré : sa balle peut changer l'issue
  if (S.announce.queue.some(q => q.type === 'chasseur')) return null;
  const wolves = alive.filter(isWolfSide);
  const flute = alive.find(p => p.roleId === 'joueur_flute');

  const lovers = S.players.filter(p => p.lover);
  if (lovers.length === 2 && alive.length === 2 && alive.every(p => p.lover)) return 'amoureux';
  if (alive.length === 1 && alive[0].roleId === 'loup_blanc') return 'loup_blanc';
  if (flute && alive.filter(p => p.id !== flute.id).every(p => p.charmed)) return 'flute';
  const soloAlive = alive.some(p => roleById[p.roleId].camp === 'solo' && p.roleId !== 'ange');
  if (!wolves.length && !soloAlive) return 'village';
  // Le Loup Blanc doit finir seul : tant qu'il vit parmi les loups, la partie continue
  if (wolves.length && alive.every(isWolfSide) && !alive.some(p => p.roleId === 'loup_blanc')) return 'loups';
  return null;
}

// Écran où le narrateur annonce les morts (aube ou résultat du vote).
function onAnnounceScreen() { return S.phase === 'morning' || (S.phase === 'day' && S.day?.stage === 'result'); }

const WINNER_INFO = {
  village: { icon: '🏆', title: 'Victoire du Village !', text: 'Tous les Loups-Garous ont été éliminés.' },
  loups: { icon: '🐺', title: 'Victoire des Loups-Garous !', text: 'Les loups ont dévoré tout le village.' },
  amoureux: { icon: '💘', title: 'Victoire des Amoureux !', text: 'Seuls les deux amoureux ont survécu.' },
  flute: { icon: '🪈', title: 'Victoire du Joueur de Flûte !', text: 'Tous les survivants sont charmés.' },
  loup_blanc: { icon: '🌕', title: 'Victoire du Loup Blanc !', text: 'Il est le dernier survivant.' },
  ange: { icon: '👼', title: 'Victoire de l’Ange !', text: 'Il a été éliminé dès le premier tour.' },
  personne: { icon: '💀', title: 'Personne ne survit…', text: 'Le village est entièrement décimé.' },
};

// ————————————————————————— Actions (dispatch) —————————————————————————
const actions = {
  // ——— Navigation générale ———
  newGame() {
    if (gameStarted()) askConfirm('Une partie est en cours. L’abandonner et en commencer une nouvelle ?', 'doNewGame');
    else actions.doNewGame();
  },
  doNewGame() {
    stopTimers();
    const keep = S.settings;
    S = defaultState(); S.settings = keep; S.screen = 'players'; update();
  },
  resumeGame() { S.screen = gameStarted() ? 'game' : 'players'; update(); },
  goHome() { S.screen = 'home'; update(); },
  resetAll() { S.showSettings = false; askConfirm('Abandonner la partie en cours et tout effacer ?', 'doResetAll'); },
  doResetAll() { stopTimers(); const keep = S.settings; S = defaultState(); S.settings = keep; update(); },
  confirmYes() { const c = confirmBox; confirmBox = null; if (c && actions[c.action]) actions[c.action](c.arg); else render(); },
  confirmNo() { confirmBox = null; render(); },
  setTab(tab) { S.tab = tab; update(); },

  // ——— Joueurs ———
  addPlayer() {
    const input = document.getElementById('newPlayerName');
    const name = (input?.value || '').trim();
    if (!name) return;
    S.players.push(makePlayer(name));
    input.value = '';
    S.seatingDone = false;
    update();
    document.getElementById('newPlayerName')?.focus();
  },
  addFromRoster(name) {
    if (S.players.some(p => p.name === name)) return;
    S.players.push(makePlayer(name));
    S.seatingDone = false;
    update();
  },
  addAllRoster() {
    loadRoster().forEach(n => { if (!S.players.some(p => p.name === n)) S.players.push(makePlayer(n)); });
    S.seatingDone = false;
    update();
  },
  clearRoster() { askConfirm('Oublier tous les joueurs enregistrés ?', 'doClearRoster'); },
  doClearRoster() { try { localStorage.removeItem(ROSTER_KEY); } catch (e) { } update(); },
  removeFromRoster(name) {
    try { localStorage.setItem(ROSTER_KEY, JSON.stringify(loadRoster().filter(n => n !== name))); } catch (e) { }
    update();
  },
  // Nouvelle partie avec la même table (depuis l'écran de victoire ou l'accueil)
  nextGame() {
    stopTimers();
    archiveGame();
    resetPlayersForNewGame();
    S.phase = 'night'; S.nightNumber = 0; S.dayCount = 0;
    S.night = null; S.day = null; S.announce = { deaths: [], queue: [] };
    S.flags = {}; S.log = []; S.winner = null; S.winnerDismissed = false; S.victoryShown = false; S.historySaved = false;
    S.screen = 'players';
    toast('🔁 Même table ! Ajoutez ou retirez des joueurs, puis continuez.');
    update();
  },
  replayLast() {
    const last = loadLastSetup();
    if (!last?.players?.length) return;
    const keep = S.settings;
    S = defaultState(); S.settings = keep;
    S.players = last.players.map(makePlayer);
    S.roleCounts = last.roleCounts || {}; S.styleId = last.styleId || null;
    S.buildingsEnabled = !!last.buildingsEnabled;
    S.screen = 'players';
    toast('🔁 Dernière table rechargée — ajustez si besoin.');
    update();
  },
  removePlayer(id) { S.players = S.players.filter(p => p.id !== +id); S.seatingDone = false; update(); },

  // ——— Ordre de table (placement en un tap par joueur) ———
  toSeating(fromDeal) { S.screen = 'seating'; S.seatTemp = []; S.afterSeating = fromDeal === 'deal'; update(); },
  seatTap(id) {
    const i = S.seatTemp.indexOf(+id);
    if (i >= 0) S.seatTemp.splice(i, 1); else S.seatTemp.push(+id);
    update();
  },
  seatReset() { S.seatTemp = []; update(); },
  seatValidate() {
    if (S.seatTemp.length !== S.players.length) return;
    S.players = S.seatTemp.map(id => byId(id));
    S.seatingDone = true;
    finishSeating();
  },
  seatSkip() { S.seatingDone = true; finishSeating(); },
  toRoles() {
    if (S.players.length < 4) { toast('Il faut au moins 4 joueurs.'); return; }
    if (!Object.keys(S.roleCounts).length) { S.roleCounts = suggestComposition(S.players.length); S.styleId = 'classique'; }
    S.screen = 'roles'; update();
  },

  // ——— Rôles ———
  roleInc(id) {
    const r = roleById[id];
    const cur = S.roleCounts[id] || 0;
    if (cur >= r.max) return;
    S.roleCounts[id] = r.pair ? r.pair : cur + 1;
    update();
  },
  roleDec(id) {
    const r = roleById[id];
    const cur = S.roleCounts[id] || 0;
    if (!cur) return;
    const next = r.pair ? 0 : cur - 1;
    if (next) S.roleCounts[id] = next; else delete S.roleCounts[id];
    update();
  },
  roleSuggest() { S.roleCounts = suggestComposition(S.players.length); S.styleId = 'classique'; update(); },
  applyStyle(id) {
    S.roleCounts = composeStyle(id, S.players.length);
    S.styleId = id;
    const s = styleById[id];
    toast(`${s.icon} Style « ${s.name} » appliqué — ajustez librement ensuite.`);
    update();
  },
  toggleBuildings() {
    S.buildingsEnabled = !S.buildingsEnabled;
    if (!S.buildingsEnabled) S.players.forEach(p => delete p.building);
    update();
  },
  toggleEvents() { S.eventsEnabled = !S.eventsEnabled; update(); },
  drawEvent() {
    let drawn = S.flags.eventsDrawn || [];
    let pool = EVENTS.filter(e => !drawn.includes(e.id));
    if (!pool.length) { drawn = []; pool = EVENTS; } // paquet épuisé : on rebats tout
    const ev = pool[Math.floor(Math.random() * pool.length)];
    S.flags.eventsDrawn = [...drawn, ev.id];
    S.flags.currentEvent = ev.id;
    addLog(`🎴 Événement : ${ev.icon} ${ev.name}`);
    update();
  },
  dismissEvent() { S.flags.currentEvent = null; update(); },
  shareRecap() {
    archiveGame();
    const h = loadHistory();
    if (h.length) shareText(recapText(h[0]));
  },
  shareHistoryRecap(idx) {
    const h = loadHistory();
    if (h[+idx]) shareText(recapText(h[+idx]));
  },
  toStats() { S.screen = 'stats'; update(); },
  statsBack() { S.screen = 'home'; update(); },
  clearHistory() { askConfirm('Effacer tout l’historique des parties ?', 'doClearHistory'); },
  doClearHistory() { try { localStorage.removeItem(HISTORY_KEY); } catch (e) { } update(); },
  showVillageScreen() { S.villageScreen = true; update(); },
  hideVillageScreen() { S.villageScreen = false; update(); },
  toggleSound() {
    S.settings.sound = !soundOn();
    update();
  },
  dealBuildings() { assignBuildings(); update(); },
  roleClear() { S.roleCounts = {}; update(); },
  backToPlayers() { S.screen = 'players'; update(); },
  toDeal() {
    const total = Object.values(S.roleCounts).reduce((a, b) => a + b, 0);
    if (total !== S.players.length) { toast(`Il faut exactement ${S.players.length} cartes (actuellement ${total}).`); return; }
    if (!Object.keys(S.roleCounts).some(isWolfRole)) { toast('Ajoutez au moins un Loup-Garou.'); return; }
    // L'ordre de table n'est demandé que si un rôle utilise les voisins
    const needsSeating = ['renard', 'montreur_ours', 'chevalier'].some(id => S.roleCounts[id]);
    if (needsSeating && !S.seatingDone) { S.screen = 'seating'; S.seatTemp = []; S.afterSeating = true; update(); return; }
    proceedToDeal();
  },

  // ——— Distribution ———
  dealModeBack() { S.dealMode = null; update(); },
  setDealMode(m) { S.dealMode = m; update(); },
  redeal() { dealCards(); S.dealDone = []; S.dealShow = null; S.dealRevealed = false; update(); },
  dealShowPlayer(id) { S.dealShow = +id; S.dealRevealed = false; update(); },
  dealReveal() { S.dealRevealed = true; update(); },
  dealHide() {
    if (S.dealShow != null && !S.dealDone.includes(S.dealShow)) S.dealDone.push(S.dealShow);
    S.dealShow = null; S.dealRevealed = false; update();
  },
  dealSetRole(arg) {
    const [pid, roleId] = arg.split(':');
    const p = byId(+pid); if (p) p.roleId = roleId;
    update();
  },
  backToRoles() { S.screen = 'roles'; update(); },
  startGame() {
    if (S.players.some(p => !p.roleId)) { toast('Tous les joueurs doivent avoir une carte.'); return; }
    // (avec le Voleur, les loups peuvent être parmi les deux cartes du milieu)
    if (!S.players.some(p => isWolfRole(p.roleId) || p.roleId === 'voleur')) { toast('Aucun Loup-Garou distribué : vérifiez les cartes.'); return; }
    rememberPlayers(S.players.map(p => p.name));
    rememberLastSetup();
    // Groupes du Sectaire : info au lancement
    S.players.forEach(p => { p.alive = true; });
    S.phase = 'night'; S.nightNumber = 1; S.dayCount = 0;
    S.flags = {}; S.log = []; S.winner = null; S.winnerDismissed = false; S.victoryShown = false; S.historySaved = false;
    addLog(`🎲 Début de partie : ${S.players.length} joueurs — ${Object.entries(S.roleCounts).map(([id, n]) => `${roleById[id].name}${n > 1 ? ' ×' + n : ''}`).join(', ')}`);
    buildNight();
    S.screen = 'game'; S.tab = 'flow';
    update();
  },

  // ——— Étapes de nuit ———
  nightPick(arg) {
    const step = curStep(); if (!step) return;
    const id = +arg;
    if (step.ui === 'pickMulti' || step.ui === 'flute') {
      const need = step.ui === 'flute' ? 2 : step.need;
      const i = S.night.temp.indexOf(id);
      if (i >= 0) S.night.temp.splice(i, 1);
      else if (S.night.temp.length < need) S.night.temp.push(id);
    } else {
      S.night.actions[step.key] = (S.night.actions[step.key] === id) ? null : id;
    }
    update();
  },
  nightSkip() {
    const step = curStep(); if (!step) return;
    S.night.actions[step.key] = null;
    actions.nightNext();
  },
  nightNext() {
    const step = curStep(); if (!step) return;
    // Validation / effets de l'étape courante
    if (step.key === 'cupidon') {
      if (S.night.temp.length !== 2) { toast('Sélectionnez 2 amoureux.'); return; }
      // Repart de zéro : si Cupidon corrige son choix via ←, l'ancien couple est oublié
      S.players.forEach(p => { p.lover = S.night.temp.includes(p.id); });
    }
    if (step.key === 'enfant_sauvage') S.flags.modelId = S.night.actions.enfant_sauvage ?? null;
    goToStep(S.night.idx + 1);
  },
  nightPrev() { goToStep(S.night.idx - 1); },
  voleurSwap(roleId) {
    const p = playerWithRole('voleur'); if (!p) return;
    p.roleId = roleId;
    addLog(`🃏 Le Voleur devient ${roleById[roleId].icon} ${roleById[roleId].name}`);
    // Reconstruit la nuit : son nouveau rôle peut devoir être appelé plus loin
    buildNight();
    const vi = S.night.steps.findIndex(s => s.key === 'voleur');
    S.night.idx = vi >= 0 ? vi + 1 : 1; // reprend juste après l'étape du Voleur
    update();
  },
  chienLoupChoice(choice) {
    const p = playerWithRole('chien_loup');
    if (!p) { actions.nightNext(); return; } // éliminé à la main entre-temps
    if (choice === 'loups') p.camp = 'loups'; else delete p.camp;
    // Reconstruit la suite de la nuit : il fait désormais partie (ou non) des loups à appeler
    const done = { ...S.night.actions, chien_loup: choice };
    buildNight();
    S.night.actions = done;
    S.night.idx = S.night.steps.findIndex(s => s.key === 'chien_loup');
    actions.nightNext();
  },
  infectChoice(arg) {
    if (arg === 'yes') {
      const victim = S.night.actions.loups;
      if (victim == null) { toast('Aucune victime des loups à infecter.'); return; }
      S.flags.infectUsed = true;
      S.night.actions.infectTarget = victim;
    } else if (S.night.actions.infectTarget != null) { // revient sur sa décision via ←
      S.night.actions.infectTarget = null;
      S.flags.infectUsed = false;
    }
    actions.nightNext();
  },
  sorciereSave(arg) {
    S.night.actions.sorciereSave = S.night.actions.sorciereSave === +arg ? null : +arg;
    if (S.night.actions.sorciereSave != null) S.flags.sorciereVieUsed = true; else S.flags.sorciereVieUsed = false;
    update();
  },
  sorciereKillPick(arg) {
    S.night.actions.sorciereKill = S.night.actions.sorciereKill === +arg ? null : +arg;
    S.flags.sorciereMortUsed = S.night.actions.sorciereKill != null;
    update();
  },
  finishNight() { resolveNight(); playAmbience('dawn'); update(); },

  // ——— Matin (annonces & cascades) ———
  promptPick(arg) {
    // Résout l'invite courante (capitaine / chasseur / chevalier) avec le joueur choisi
    const q = S.announce.queue[0]; if (!q) return;
    const id = +arg;
    if (q.type === 'capitaine') {
      const p = byId(id); if (p) { p.capitaine = true; addLog(`👑 Nouveau Capitaine : ${p.name}`); }
      S.announce.queue.shift();
    } else if (q.type === 'chasseur') {
      S.announce.queue.shift();
      killPlayer(id, 'chasseur');
    } else if (q.type === 'chevalier') {
      S.flags.chevalierRustId = id;
      addLog(`⚔️ ${byId(id)?.name} est contaminé par l'épée rouillée (mourra la nuit prochaine).`);
      S.announce.queue.shift();
    }
    checkVictory();
    update();
  },
  promptDismiss() { S.announce.queue.shift(); checkVictory(); update(); },
  promptSkip() { S.announce.queue.shift(); checkVictory(); update(); },
  toDay() {
    S.dayCount++;
    S.phase = 'day';
    S.day = { stage: (S.dayCount === 1 && !S.players.some(p => p.capitaine)) ? 'capitaine' : 'debat', voteRound: 1, pendingElimId: null };
    timerReset('debat', S.settings.debateSec);
    timerReset('vote', S.settings.voteSec);
    S.announce = { deaths: [], queue: [] };
    update();
  },

  // ——— Jour ———
  electCaptain(arg) {
    const p = byId(+arg); if (!p) return;
    S.players.forEach(x => x.capitaine = false);
    p.capitaine = true;
    addLog(`👑 ${p.name} est élu(e) Capitaine (sa voix compte double).`);
    S.day.stage = 'debat';
    update();
  },
  skipCaptain() { addLog('👑 Pas de Capitaine élu.'); S.day.stage = 'debat'; update(); },
  toVote() { stopTimers(); clearVotes(); S.day.stage = 'vote'; timerReset('vote', S.settings.voteSec); playAmbience('bell'); update(); },
  backToDebate() { stopTimers(); S.day.stage = 'debat'; update(); },
  // Compteur de voix
  voteAdd(id) { const v = S.day.votes ||= {}; v[id] = (v[id] || 0) + 1; update(); },
  voteSub(id) { const v = S.day.votes ||= {}; v[id] = Math.max(0, (v[id] || 0) - 1); update(); },
  voteCaptain(id) { S.day.captainVote = S.day.captainVote === +id ? null : +id; update(); },
  voteValidate() {
    const t = voteTally();
    const counted = t.rows.filter(r => r.total);
    if (t.hands && counted.length) addLog(`🗳️ Voix : ${counted.sort((a, b) => b.total - a.total).map(r => `${r.p.name} ${r.total}`).join(', ')}`);
    S.day.tied = t.hands && t.leaders.length > 1 ? t.leaders.map(p => p.id) : [];
    actions.voteResult(!t.hands ? 'none' : t.leaders.length > 1 ? 'tie' : t.leaders[0].id);
  },
  voteResult(arg) {
    stopTimers();
    S.announce = { deaths: [], queue: [] };
    if (arg === 'tie') {
      const bouc = villagePower('bouc');
      if (bouc) {
        S.announce.queue.push({ type: 'info', text: `🐐 Égalité ! C'est le Bouc Émissaire (${bouc.name}) qui est éliminé. Avant de partir, il désigne qui aura le droit de voter demain.` });
        finalizeVoteKill(bouc.id, 'bouc');
        S.day.stage = 'result';
      } else if (S.players.some(p => p.capitaine && p.alive)) {
        S.day.stage = 'captainDecides';
      } else {
        addLog('🤝 Égalité au vote : personne n’est éliminé.');
        S.day.stage = 'result';
      }
      update();
      return;
    }
    if (arg === 'none') {
      addLog('🕊️ Le village n’élimine personne.');
      S.day.stage = 'result';
      update();
      return;
    }
    const id = +arg;
    if (!byId(id)) return;
    eliminateByVote(id);
    update();
  },
  captainDecide(arg) {
    S.announce = { deaths: [], queue: [] };
    eliminateByVote(+arg);
    update();
  },
  captainNoDecide() { addLog('🤝 Le Capitaine ne tranche pas : personne n’est éliminé.'); S.day.stage = 'result'; update(); },
  servanteChoice(arg) {
    const id = S.day.pendingElimId;
    S.day.pendingElimId = null;
    S.announce = { deaths: [], queue: [] };
    if (arg === 'yes') {
      const servante = playerWithRole('servante');
      const dead = byId(id);
      if (servante && dead) {
        const newRole = dead.roleId;
        dead.roleId = 'servante';
        servante.roleId = newRole;
        addLog(`🫖 La Servante Dévouée (${servante.name}) prend la carte de ${dead.name} : elle devient ${roleById[newRole].icon} ${roleById[newRole].name} (pouvoirs réinitialisés).`);
        S.announce.queue.push({ type: 'info', text: `🫖 ${servante.name} se dévoile comme Servante Dévouée : elle prend la carte de ${dead.name} sans la montrer. Elle est désormais ${roleById[newRole].name} (ne pas l'annoncer). Ses pouvoirs repartent de zéro.` });
        // Réinitialise les pouvoirs liés au rôle récupéré
        if (newRole === 'sorciere') { S.flags.sorciereVieUsed = false; S.flags.sorciereMortUsed = false; }
        if (newRole === 'ancien') S.flags.ancienExtraUsed = false;
        if (newRole === 'infect_pere') S.flags.infectUsed = false;
        if (newRole === 'renard') S.flags.renardLost = false;
        if (newRole === 'juge') S.flags.jugeUsed = false;
      }
    }
    finalizeVoteKill(id);
    S.day.stage = 'result';
    update();
  },
  jugeSecondVote() {
    S.flags.jugeUsed = true;
    addLog('⚖️ Le Juge Bègue déclenche un second vote immédiat (sans débat) !');
    S.day.voteRound++;
    clearVotes();
    S.day.stage = 'vote';
    S.announce = { deaths: [], queue: [] };
    timerReset('vote', S.settings.voteSec);
    update();
  },
  toNight() {
    stopTimers();
    S.nightNumber++;
    S.phase = 'night';
    S.announce = { deaths: [], queue: [] };
    S.flags.currentEvent = null;
    S.villageScreen = false;
    buildNight();
    playAmbience('howl');
    update();
  },

  // ——— Victoire ———
  showVictory() { S.victoryShown = true; S.tab = 'flow'; stopTimers(); update(); },
  continueAnyway() {
    S.flags.ignoredWinners = [...(S.flags.ignoredWinners || []), S.winner];
    S.winner = null; S.victoryShown = false; update();
  },
  endGame() { stopTimers(); archiveGame(); const keep = S.settings; S = defaultState(); S.settings = keep; update(); },

  // ——— Tableau des joueurs (admin) ———
  adminKill(id) { askConfirm(`Éliminer ${byId(+id)?.name} manuellement ?`, 'doAdminKill', id); },
  doAdminKill(id) {
    S.announce.queue = S.announce.queue || [];
    killPlayer(+id, 'manuel');
    checkVictory();
    if (S.announce.queue.length) S.tab = 'flow'; // une suite est à régler (tir, succession…)
    update();
  },
  adminRevive(id) {
    const p = byId(+id); if (!p) return;
    p.alive = true;
    addLog(`✨ ${p.name} est ressuscité(e) par le narrateur.`);
    S.winner = null; S.winnerDismissed = false; S.victoryShown = false; S.flags.ignoredWinners = [];
    update();
  },
  adminToggleCaptain(id) {
    const p = byId(+id); if (!p) return;
    if (!p.capitaine) S.players.forEach(x => x.capitaine = false);
    p.capitaine = !p.capitaine;
    update();
  },
  adminToggleCharm(id) { const p = byId(+id); if (p) p.charmed = !p.charmed; update(); },
  adminToggleLover(id) { const p = byId(+id); if (p) p.lover = !p.lover; update(); },

  undo() {
    const prev = undoStack.pop(); if (!prev) return;
    stopTimers(); saveUndo();
    S = { ...JSON.parse(prev), settings: S.settings, tab: S.tab, showSettings: false };
    toastMsg = null; update();
  },

  // ——— Réglages / minuteurs ———
  openSettings() { S.showSettings = true; update(); },
  closeSettings() { S.showSettings = false; update(); },
  setDebate(d) { changeDuration('debat', 'debateSec', +d, 30, 1800); },
  setVote(d) { changeDuration('vote', 'voteSec', +d, 15, 600); },
  timerToggle(key) { timerToggle(key); },
  timerAdd(key) { timerAdd(key, 30); },
  timerReset(key) { timerReset(key, key === 'debat' ? S.settings.debateSec : S.settings.voteSec); },
};

// Dépouillement : mains levées + double voix du Capitaine + 2 voix du Corbeau.
function voteTally() {
  const votes = S.day.votes || {}, captain = S.players.find(p => p.capitaine && p.alive && !p.noVote);
  const rows = alivePlayers().map(p => {
    const n = votes[p.id] || 0, cap = !!captain && S.day.captainVote === p.id, crow = S.flags.corbeauTarget === p.id;
    return { p, n, captain: cap, crow, total: n + (cap ? 2 : 0) + (crow ? 2 : 0) };
  });
  const top = Math.max(0, ...rows.map(r => r.total));
  return {
    rows, voters: alivePlayers().filter(p => !p.noVote).length,
    hands: rows.reduce((s, r) => s + r.n + (r.captain ? 1 : 0), 0), // nombre de joueurs dont le vote est noté
    leaders: top ? rows.filter(r => r.total === top).map(r => r.p) : [],
  };
}
function clearVotes() { S.day.votes = {}; S.day.captainVote = null; S.day.tied = []; }

function changeDuration(key, field, delta, min, max) {
  const t = timers[key], fresh = t && !t.running && t.remaining === t.total;
  S.settings[field] = Math.min(max, Math.max(min, S.settings[field] + delta));
  if (fresh) timerReset(key, S.settings[field]);
  update();
}

// ————————————————————————— Annuler —————————————————————————
// Avant chaque action de jeu, on garde une copie complète de la partie.
const UNDO_KEY = 'loupgarou_undo_v1', UNDO_MAX = 30;
let undoStack = [];
try { undoStack = JSON.parse(localStorage.getItem(UNDO_KEY)) || []; } catch (e) { /* rien à restaurer */ }
const NO_UNDO = ['voteAdd', 'voteSub', 'voteCaptain', 'undo']; // le compteur a déjà son bouton « − »
function saveUndo() { try { localStorage.setItem(UNDO_KEY, JSON.stringify(undoStack)); } catch (e) { /* stockage plein : l'annulation reste en mémoire */ } }
// Ce qui compte comme un changement de la partie (ni l'onglet affiché, ni les réglages)
function gameSnapshot() { return JSON.stringify({ ...S, tab: 0, showSettings: 0, villageScreen: 0, settings: 0 }); }

// Point d'entrée de tous les boutons.
function dispatch(name, arg) {
  const fn = actions[name]; if (!fn) return;
  if (S.screen !== 'game' || NO_UNDO.includes(name)) { const s = S; fn(arg); if (name === 'startGame' || (S !== s && !gameStarted())) resetUndo(); return; }
  const before = JSON.stringify(S), key = gameSnapshot();
  fn(arg);
  if (!gameStarted()) resetUndo();
  else if (gameSnapshot() !== key) { undoStack.push(before); undoStack = undoStack.slice(-UNDO_MAX); saveUndo(); render(); }
}
function resetUndo() { if (!undoStack.length) return; undoStack = []; saveUndo(); render(); }

// Le village (ou le Capitaine qui départage) a désigné ce joueur.
function eliminateByVote(id) {
  const p = byId(id);
  // Idiot du Village : gracié
  if (p.roleId === 'idiot' && !S.flags.idiotRevealed && !S.flags.ancienPowersLost) {
    S.flags.idiotRevealed = true; p.noVote = true;
    addLog(`🤡 ${p.name} était l'Idiot du Village : il est gracié mais perd son droit de vote.`);
    S.announce.queue.push({ type: 'info', text: `🤡 ${p.name} est l'Idiot du Village ! Le village le gracie : il reste en vie mais ne pourra plus voter.` });
    S.day.stage = 'result';
    return;
  }
  // Servante Dévouée : avant de révéler la carte
  const servante = villagePower('servante');
  if (servante && servante.id !== id) {
    S.day.pendingElimId = id;
    S.day.stage = 'servante';
    return;
  }
  finalizeVoteKill(id);
  S.day.stage = 'result';
}

function finalizeVoteKill(id, cause = 'vote') {
  killPlayer(id, cause);
  checkVictory();
}

function proceedToDeal() {
  dealCards();
  if (S.buildingsEnabled) assignBuildings();
  S.screen = 'deal'; S.dealMode = null; S.dealDone = []; S.dealShow = null; S.dealRevealed = false;
  update();
}

function finishSeating() {
  if (S.afterSeating) { S.afterSeating = false; proceedToDeal(); }
  else { S.screen = 'players'; update(); }
}

function dealCards() {
  const deck = [];
  Object.entries(S.roleCounts).forEach(([id, n]) => { for (let i = 0; i < n; i++) deck.push(id); });
  for (let i = deck.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [deck[i], deck[j]] = [deck[j], deck[i]];
  }
  S.players.forEach((p, i) => { p.roleId = deck[i]; });
}

// Attribue les bâtiments du Village : les 8 bâtiments uniques d'abord,
// puis tout le monde restant est Fermier.
function assignBuildings() {
  const uniques = BUILDINGS.filter(b => !b.multi).map(b => b.id);
  for (let i = uniques.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [uniques[i], uniques[j]] = [uniques[j], uniques[i]];
  }
  const order = [...S.players];
  for (let i = order.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [order[i], order[j]] = [order[j], order[i]];
  }
  order.forEach((p, i) => { p.building = i < uniques.length ? uniques[i] : 'fermier'; });
}

// Change d'étape en gardant les sélections multiples (Cupidon, Flûte), pour que ← n'efface rien.
function goToStep(idx) {
  const N = S.night;
  if (!N.steps[idx]) return;
  const isMulti = s => s.ui === 'pickMulti' || s.ui === 'flute';
  if (isMulti(curStep())) N.actions[curStep().key] = [...N.temp];
  N.idx = idx;
  N.temp = isMulti(curStep()) ? [...(N.actions[curStep().key] || [])] : [];
  update();
}

function curStep() { return S.night?.steps[S.night.idx]; }

// ————————————————————————— Écouteur des <select> de distribution —————————————————————————
document.addEventListener('change', e => {
  if (e.target.classList?.contains('deal-select')) {
    const p = byId(+e.target.dataset.pid);
    if (p) { p.roleId = e.target.value; update(); }
  }
  if (e.target.classList?.contains('building-select')) {
    const p = byId(+e.target.dataset.pid);
    if (p) { p.building = e.target.value; save(); }
  }
});

// ————————————————————————— Démarrage —————————————————————————
// Toucher le fond ferme la fenêtre du bas
document.addEventListener('click', e => {
  if (e.target.classList?.contains('backdrop')) dispatch(confirmBox ? 'confirmNo' : 'closeSettings');
});
(function init() {
  try {
    const saved = localStorage.getItem(STORAGE_KEY);
    if (saved) {
      const parsed = JSON.parse(saved);
      S = Object.assign(defaultState(), parsed);
      S.screen = parsed.screen === 'game' ? 'home' : (parsed.screen || 'home');
      if (parsed.screen === 'game') S.screen = 'home'; // repasse par l'accueil pour proposer la reprise
    }
  } catch (e) { S = defaultState(); }
  render();
})();
