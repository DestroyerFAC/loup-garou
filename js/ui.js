// Interface : tout ce qui s'affiche. Le moteur du jeu est dans app.js.
// Trois règles d'écran :
//   1. ce que le narrateur dit à voix haute est toujours dans une bulle (.say) ;
//   2. l'action principale est toujours dans la barre du bas (dock) ;
//   3. la couleur du ciel donne la phase : nuit, aube ou jour.

// ————————————————————————— Icônes —————————————————————————
function ic(key, cls = '') {
  const src = ICONS[key]; if (!src) return '';
  return `<svg class="ic ${cls}" viewBox="${src[0] === 'g' ? '0 0 512 512' : '0 0 24 24'}" aria-hidden="true">${src.slice(1)}</svg>`;
}
// Remplace les emojis des textes par les icônes dessinées (jamais dans une balise ni une liste <option>).
const DECO_RE = new RegExp('<option[\\s\\S]*?</option>|<[^>]*>|(?:' +
  Object.keys(EMOJI_ICON).sort((a, b) => b.length - a.length).join('|') + ')\\ufe0f?', 'gu');
function deco(html) {
  return html.replace(DECO_RE, m => m[0] === '<' ? m : ic(EMOJI_ICON[m] || EMOJI_ICON[m.replace(/\ufe0f$/, '')]) || m);
}
const ROLE_ICON = { villageois_villageois: 'deux', abominable_sectaire: 'secte', grand_mechant_loup: 'gml', infect_pere: 'infect' };
function roleIcon(r) { return ROLE_ICON[r.id] || EMOJI_ICON[r.icon]; }
// Médaillon rond, teinté selon le camp.
function medal(key, camp = '', cls = '') { return `<span class="medal ${camp ? `is-${camp}` : ''} ${cls}">${ic(key)}</span>`; }
function roleMedal(r, camp, cls) { return medal(roleIcon(r), camp || r.camp, cls); }

// ————————————————————————— Décor : le village —————————————————————————
function scene() {
  const win = (x, y) => `<path class="win" d="M${x} ${y}h5v7h-5z"/>`;
  const house = (x, y, w, h, r, wins) => `
    <path class="wall" d="M${x} ${y}v-${h}h${w}v${h}z"/><path class="shade" d="M${x + w * .62} ${y}v-${h}h${w * .38}v${h}z"/>
    <path class="roof" d="M${x - 4} ${y - h}L${x + w * .3} ${y - h - r}H${x + w * .8}L${x + w + 4} ${y - h}z"/>${wins.map(([a, b]) => win(x + a, y - h + b)).join('')}`;
  const pine = (x, y, s) => `<path d="M${x} ${y - 34 * s}l${10 * s} ${16 * s}h-${5 * s}l${8 * s} ${18 * s}h-${26 * s}l${8 * s} -${18 * s}h-${5 * s}z"/>`;
  return `
  <svg class="scene" viewBox="0 0 400 150" preserveAspectRatio="xMaxYMax slice" aria-hidden="true">
    <g class="stars">${[[18, 20, 1.1], [62, 9, .8], [104, 30, 1], [150, 14, 1.2], [182, 44, .8], [262, 12, 1], [296, 40, .8], [338, 18, 1.2], [376, 48, 1], [40, 52, .8], [128, 58, .7]].map(([x, y, r]) => `<circle cx="${x}" cy="${y}" r="${r}"/>`).join('')}</g>
    <g class="astre"><circle class="halo" cx="178" cy="46" r="26"/><circle class="disc" cx="178" cy="46" r="16"/><path class="mer" d="M172 37a5 4 0 1 0 1 0zM184 48a4 3.4 0 1 0 1 0zM174 53a2.4 2 0 1 0 1 0z"/></g>
    <path class="far" d="M0 104C40 78 78 84 118 98S190 70 240 84s80-18 160 8v60H0z"/>
    <g class="mid"><path d="M0 122C50 100 96 112 150 114s90-22 150-14 70 6 100 0v52H0z"/>
      ${pine(16, 122, .9)}${pine(38, 118, .7)}${pine(150, 122, .75)}${pine(170, 120, .95)}${pine(386, 116, 1)}</g>
    ${house(196, 128, 34, 18, 15, [[6, 6], [18, 6]])}${house(350, 126, 34, 16, 14, [[7, 5], [19, 5]])}
    <path class="wall" d="M287 126V98h18v28z"/><path class="shade" d="M298 126V98h7v28z"/><path class="roof" d="M283 99l13-31 13 31z"/><path class="roof" d="M295 69v-8h2v8z"/>${win(293.5, 103)}
    ${house(300, 128, 42, 24, 14, [[14, 9], [26, 9]])}${house(240, 131, 42, 25, 18, [[7, 8], [18, 8], [30, 8]])}
    <path class="near" d="M0 136C60 122 120 132 190 128s130-10 210 0v24H0z"/>
  </svg>`;
}

// ————————————————————————— Rendu —————————————————————————
let dockHTML = ''; // boutons d'action de l'écran courant, toujours visibles en bas
function dock(html) { dockHTML = html; }

let lastView = null;
function render() {
  document.body.className = bodyMood();
  updateWakeLock();
  dockHTML = '';
  const publicScreen = S.villageScreen && S.screen === 'game';
  const screens = { home: renderHome, players: renderPlayersSetup, roles: renderRolesSetup, deal: renderDeal, game: renderGame, stats: renderStats, seating: renderSeating };
  let html = publicScreen ? renderVillageScreen() : screens[S.screen]();
  if (!publicScreen) {
    const tabs = S.screen === 'game' ? renderTabs() : '';
    if (dockHTML || tabs) html += `<div class="dock">${dockHTML ? `<div class="dock-row">${dockHTML}</div>` : ''}${tabs}</div>`;
  }
  if (S.showSettings) html += renderSettings();
  if (confirmBox) html += `
    <div class="backdrop" role="dialog" aria-modal="true"><div class="sheet">
      <p class="sheet-text">${esc(confirmBox.text)}</p>
      <div class="dock-row">
        <button class="btn grow" data-action="confirmNo">Annuler</button>
        <button class="btn btn-danger grow" data-action="confirmYes">Confirmer</button>
      </div>
    </div></div>`;
  if (toastMsg) html += `<div class="toast" id="toast" role="status">${esc(toastMsg)}</div>`;

  // Simple mise à jour du même écran : on garde les volets ouverts, la position et le focus.
  const view = [S.screen, S.tab, S.phase, S.night?.idx, S.day?.stage, S.announce.queue.length, S.victoryShown, S.villageScreen, S.dealMode, S.dealShow, S.dealRevealed].join('|');
  const same = view === lastView;
  const open = same ? [...$app.querySelectorAll('details')].map(d => d.open) : [];
  const f = same && document.activeElement?.dataset?.action ? document.activeElement.dataset : null;
  lastView = view;
  $app.classList.toggle('still', same);
  $app.innerHTML = deco(html);
  if (same) {
    $app.querySelectorAll('details').forEach((d, i) => { if (i in open) d.open = open[i]; });
    if (f) [...$app.querySelectorAll(`[data-action="${f.action}"]`)].find(e => e.dataset.arg === f.arg)?.focus({ preventScroll: true });
  } else window.scrollTo(0, 0);
  const theme = document.querySelector('meta[name=theme-color]');
  if (theme) theme.content = getComputedStyle(document.body).getPropertyValue('--sky1').trim();
  bindActions();
}

// Ambiance : nuit pendant la préparation, puis la phase en cours ; la victoire a son propre ciel.
function victoryOnScreen() {
  return S.screen === 'game' && S.winner && !S.winnerDismissed && !S.announce.queue.length && (S.victoryShown || !onAnnounceScreen());
}
function bodyMood() {
  if (S.screen !== 'game') return 'phase-night';
  if (victoryOnScreen()) return `win win-${S.winner} phase-${['village', 'ange'].includes(S.winner) ? 'day' : 'night'}`;
  return `phase-${S.phase}`;
}

function bindActions() {
  $app.querySelectorAll('[data-action]').forEach(el => {
    el.addEventListener('click', e => { e.preventDefault(); dispatch(el.dataset.action, el.dataset.arg); });
  });
  const input = document.getElementById('newPlayerName');
  if (input) input.addEventListener('keydown', e => { if (e.key === 'Enter') { actions.addPlayer(); document.getElementById('newPlayerName')?.focus(); } });
}

// ————————————————————————— Briques communes —————————————————————————
// En-tête des écrans de préparation : décor, retour, titre, progression.
function setupHead(title, back, step) {
  return `<header class="head head-setup">${scene()}
    <div class="head-row">
      ${back ? `<button class="icon-btn" data-action="${back}" aria-label="Retour">${ic('gauche')}</button>` : ''}
      <h1>${title}</h1>
      ${step ? `<span class="dots" role="img" aria-label="Étape ${step} sur 3">${[1, 2, 3].map(i => `<i class="${i <= step ? 'on' : ''}"></i>`).join('')}</span>` : ''}
    </div></header>`;
}
// Bulle : à lire à voix haute.
function say(...lines) { return `<div class="say">${lines.map(l => `<p>« ${l} »</p>`).join('')}</div>`; }
function note(html, cls = '') { return `<div class="note ${cls}">${html}</div>`; }
function pickBtn(p, action, picked, extra = '') {
  return `<button class="pick-btn ${picked ? 'picked' : ''}" data-action="${action}" data-arg="${p.id}" aria-pressed="${!!picked}">${extra}<span>${esc(p.name)}</span></button>`;
}
function promptPickButtons(actionName, list = alivePlayers()) {
  return `<div class="pick-list">${list.map(p => pickBtn(p, actionName)).join('')}</div>`;
}
function stepper(dec, inc, value, arg, { min = false, max = false } = {}) {
  const a = arg != null ? `data-arg="${arg}"` : '';
  return `<span class="stepper">
    <button class="icon-btn" data-action="${dec}" ${a} ${min ? 'disabled' : ''} aria-label="Moins">${ic('moins')}</button>
    <b>${value}</b>
    <button class="icon-btn" data-action="${inc}" ${a} ${max ? 'disabled' : ''} aria-label="Plus">${ic('plus')}</button></span>`;
}
function timerHTML(key, secs, compact) {
  const t = timerEnsure(key, secs);
  const low = t.remaining <= 10 && t.remaining > 0 ? 'warning' : '';
  return `
    <div class="timer ${compact ? 'timer-compact' : ''}">
      <div class="timer-display ${low}" id="timer-${key}">${fmtTime(t.remaining)}</div>
      <div class="timer-bar"><i id="timerbar-${key}" class="${low}" style="width:${timerPct(t)}%"></i></div>
      <div class="timer-row">
        <button class="btn" id="timerbtn-${key}" data-action="timerToggle" data-arg="${key}">${timerLabel(t)}</button>
        <button class="btn btn-line" data-action="timerAdd" data-arg="${key}">+30 s</button>
        <button class="icon-btn" data-action="timerReset" data-arg="${key}" aria-label="Remettre à zéro">${ic('refaire')}</button>
      </div>
    </div>`;
}
function timerLabel(t) { return t.running ? `${ic('pause')}Pause` : t.remaining === 0 ? `${ic('refaire')}Terminé` : `${ic('lecture')}Lancer`; }
function timerPct(t) { return t.total ? Math.min(100, Math.round((t.remaining / t.total) * 100)) : 0; }

// ————————————————————————— Accueil —————————————————————————
function renderHome() {
  const hasGame = gameStarted() || S.players.length > 0; // partie lancée ou en préparation
  const last = loadLastSetup();
  const replay = !hasGame && last?.players?.length;
  return `
    <div class="home">
      <div class="home-art">
        ${ic('loup_blanc', 'home-moon')}
        <h1>Loup-Garou</h1>
        <p>Le carnet du narrateur de Thiercelieux</p>
        ${scene()}
      </div>
      <div class="home-cta">
        ${hasGame ? `<button class="btn btn-primary btn-big" data-action="resumeGame">Reprendre la ${gameStarted() ? 'partie' : 'préparation'}</button>` : ''}
        ${replay ? `<button class="btn btn-primary btn-big" data-action="replayLast">Rejouer avec la même table (${last.players.length})</button>` : ''}
        <button class="btn ${hasGame || replay ? '' : 'btn-primary'} btn-big" data-action="newGame">Nouvelle partie</button>
        ${loadHistory().length ? `<button class="btn btn-text btn-big" data-action="toStats">Historique et statistiques</button>` : ''}
        ${hasGame || replay ? '' : '<p class="muted center">Qui appeler, quoi dire, qui est mort : l’app s’occupe du déroulé, vous racontez l’histoire.</p>'}
      </div>
    </div>`;
}

// ————————————————————————— 1. Joueurs —————————————————————————
function renderPlayersSetup() {
  const n = S.players.length;
  const known = loadRoster().filter(name => !S.players.some(p => p.name === name));
  dock(`<button class="btn btn-primary grow" data-action="toRoles" ${n ? '' : 'disabled'}>${n ? 'Choisir les personnages' : 'Ajoutez des joueurs'}${n ? ' →' : ''}</button>`);
  return `${setupHead(n ? `${n} joueur${n > 1 ? 's' : ''}` : 'Joueurs', 'goHome', 1)}
    <main>
      <div class="add-row">
        <input type="text" id="newPlayerName" placeholder="Prénom" aria-label="Prénom du joueur" autocomplete="off" autocapitalize="words" enterkeyhint="done">
        <button class="btn btn-square" data-action="addPlayer" aria-label="Ajouter">${ic('plus')}</button>
      </div>
      ${n ? `<div class="tiles">${S.players.map(p => `
        <div class="tile"><span>${esc(p.name)}</span>
          <button class="icon-btn" data-action="removePlayer" data-arg="${p.id}" aria-label="Retirer ${esc(p.name)}">${ic('croix')}</button></div>`).join('')}</div>`
        : '<p class="muted empty">Ajoutez les joueurs dans n’importe quel ordre, sans vous compter : le narrateur ne joue pas.</p>'}
      ${known.length ? `
        <div class="line"><h2>Déjà venus</h2><button class="btn btn-text" data-action="addAllRoster">Tout ajouter</button></div>
        <div class="chips">${known.map(name => `<span class="chip"><button data-action="addFromRoster" data-arg="${esc(name)}">${ic('plus')}${esc(name)}</button><button data-action="removeFromRoster" data-arg="${esc(name)}" aria-label="Oublier ${esc(name)}">${ic('croix')}</button></span>`).join('')}</div>
        <button class="btn btn-text btn-quiet" data-action="clearRoster">Oublier tous ces joueurs</button>` : ''}
      ${n >= 3 ? `<button class="btn btn-text btn-quiet" data-action="toSeating">🪑 ${S.seatingDone ? 'Modifier l’ordre de table' : 'Indiquer l’ordre de table (facultatif)'}</button>` : ''}
    </main>`;
}

// Placement autour de la table : un toucher par joueur, dans l'ordre des places
function renderSeating() {
  const n = S.players.length, done = S.seatTemp.length;
  dock(`<button class="icon-btn" data-action="seatReset" aria-label="Recommencer" ${done ? '' : 'disabled'}>${ic('refaire')}</button>
    ${done ? `<button class="btn btn-primary grow" data-action="seatValidate" ${done === n ? '' : 'disabled'}>${done === n ? 'Valider l’ordre' : `${done} sur ${n} placés`}</button>`
      : `<button class="btn grow" data-action="seatSkip">Garder l’ordre actuel →</button>`}`);
  return `${setupHead('Ordre de table')}
    <main>
      <p class="lead">Touchez les prénoms <b>dans l’ordre des places</b>, dans le sens des aiguilles d’une montre. Commencez par qui vous voulez.</p>
      <div class="pick-list">${S.players.map(p => {
        const i = S.seatTemp.indexOf(p.id);
        return pickBtn(p, 'seatTap', i >= 0, i >= 0 ? `<b class="snum">${i + 1}</b>` : '');
      }).join('')}</div>
      <p class="muted">Sert au Renard, au Montreur d’Ours et au Chevalier, dont le pouvoir dépend des voisins.</p>
    </main>`;
}

// ————————————————————————— 2. Personnages —————————————————————————
function renderRolesSetup() {
  const total = Object.values(S.roleCounts).reduce((a, b) => a + b, 0);
  const n = S.players.length, ok = total === n;
  const chosen = Object.entries(S.roleCounts).filter(([, c]) => c > 0);
  const camp = c => chosen.reduce((s, [id, k]) => s + (roleById[id].camp === c ? k : 0), 0);
  const camps = [['loups', 'Loups'], ['village', 'Village'], ['solo', 'Solitaires']].map(([c, l]) => [c, l, camp(c)]).filter(x => x[2]);
  const style = GAME_STYLES.find(g => g.id === S.styleId);
  const row = r => {
    const c = S.roleCounts[r.id] || 0;
    return `<div class="role-row ${c ? 'selected' : ''}">${roleMedal(r)}
      <div class="info"><b>${r.name}</b><small>${r.short}${r.pair ? ` Se joue par ${r.pair}.` : ''}</small></div>
      ${stepper('roleDec', 'roleInc', c, r.id, { min: !c, max: c >= r.max })}</div>`;
  };
  dock(`<button class="btn btn-primary grow" data-action="toDeal" ${ok ? '' : 'disabled'}>${ok ? `Distribuer les ${n} cartes →` : total < n ? `Il manque ${n - total} carte${n - total > 1 ? 's' : ''}` : `${total - n} carte${total - n > 1 ? 's' : ''} en trop`}</button>`);
  return `${setupHead('Personnages', 'backToPlayers', 2)}
    <main>
      <div class="styles">${GAME_STYLES.map(g => `<button class="style-btn ${S.styleId === g.id ? 'active' : ''}" data-action="applyStyle" data-arg="${g.id}" aria-pressed="${S.styleId === g.id}">${ic(EMOJI_ICON[g.icon])}${g.name}</button>`).join('')}</div>
      <p class="muted">${style ? style.desc : 'Choisissez une ambiance : l’app compose le jeu pour vous. Vous pouvez ensuite tout ajuster.'}</p>
      ${chosen.length ? `
        <div class="balance">${camps.map(([c, , k]) => `<i class="is-${c}" style="flex:${k}"></i>`).join('')}</div>
        <div class="line small">${camps.map(([c, l, k]) => `<span class="is-${c} tint"><b>${k}</b> ${l}</span>`).join('')}<button class="btn btn-text" data-action="roleClear">Vider</button></div>
        <div class="list">${chosen.map(([id]) => row(roleById[id])).join('')}</div>` : ''}
      <details class="fold"><summary>Ajouter d’autres personnages</summary>
        ${[['Loups-Garous', 'loups'], ['Village', 'village'], ['Solitaires', 'solo']].map(([t, c]) => `<h2>${t}</h2><div class="list">${ROLES.filter(r => r.camp === c).map(row).join('')}</div>`).join('')}
      </details>
      <details class="fold"><summary>Extensions${S.buildingsEnabled || S.eventsEnabled ? ' <span class="tag">active</span>' : ''}</summary>
        ${switchRow('toggleBuildings', S.buildingsEnabled, 'Le Village', 'Chaque joueur reçoit aussi un bâtiment, visible de tous : Châtelain, Bailli, Tavernier…')}
        ${switchRow('toggleEvents', S.eventsEnabled, 'Cartes Événements', 'Certains matins, une carte bouscule le village : vote à l’aveugle, couvre-feu…')}
      </details>
    </main>`;
}
function switchRow(action, on, title, text) {
  return `<button class="switch-row" role="switch" aria-checked="${!!on}" data-action="${action}"><span class="info"><b>${title}</b><small>${text}</small></span><i class="switch"></i></button>`;
}

// ————————————————————————— 3. Distribution —————————————————————————
function renderDeal() {
  if (S.dealMode === 'phone' && S.dealShow != null) return renderDealCard();
  let body;
  if (!S.dealMode) {
    body = `
      <p class="lead">Les cartes sont mélangées. Comment les donner aux joueurs ?</p>
      <button class="choice" data-action="setDealMode" data-arg="phone">${medal('tel')}<span class="info"><b>Faire passer le téléphone</b><small>Chacun regarde sa carte en secret</small></span>${ic('droite')}</button>
      <button class="choice" data-action="setDealMode" data-arg="list">${medal('cartes')}<span class="info"><b>J’ai les cartes du jeu</b><small>Je note qui a reçu quelle carte</small></span>${ic('droite')}</button>`;
  } else if (S.dealMode === 'phone') {
    const seen = p => S.dealDone.includes(p.id);
    const left = S.players.filter(p => !seen(p)).length;
    dock(`<button class="icon-btn" data-action="redeal" aria-label="Mélanger à nouveau">${ic('melanger')}</button>
      <button class="btn ${left ? '' : 'btn-primary'} grow" data-action="startGame">${left ? `Commencer (${left} sans carte vue)` : 'La nuit tombe →'}</button>`);
    body = `<p class="lead">Chacun touche son prénom, regarde sa carte, puis rend le téléphone.</p>
      <div class="pick-list">${S.players.map(p => `<button class="pick-btn ${seen(p) ? 'seen' : ''}" data-action="dealShowPlayer" data-arg="${p.id}">${seen(p) ? ic('ok') : ''}<span>${esc(p.name)}</span></button>`).join('')}</div>`;
  } else {
    const opts = Object.keys(S.roleCounts);
    const diff = opts.filter(id => S.players.filter(p => p.roleId === id).length !== S.roleCounts[id]);
    dock(`<button class="icon-btn" data-action="redeal" aria-label="Mélanger à nouveau">${ic('melanger')}</button>
      <button class="btn btn-primary grow" data-action="startGame">La nuit tombe →</button>`);
    body = `<p class="lead">Donnez les cartes, puis notez qui a reçu quoi.</p>
      ${diff.length ? note(`⚠️ <span>Les cartes notées ne correspondent pas à votre choix : ${diff.map(id => `${roleById[id].name} ${S.players.filter(p => p.roleId === id).length}/${S.roleCounts[id]}`).join(', ')}.</span>`, 'note-warn') : ''}
      <div class="list">${S.players.map(p => `<label class="select-row"><b>${esc(p.name)}</b>
        <select data-pid="${p.id}" class="deal-select">${opts.map(id => `<option value="${id}" ${p.roleId === id ? 'selected' : ''}>${roleById[id].name}</option>`).join('')}</select></label>`).join('')}</div>`;
  }
  return `${setupHead('Distribution', S.dealMode ? 'dealModeBack' : 'backToRoles', 3)}
    <main>${body}
      ${roleInPlay('voleur') ? note('🃏 <span><b>Voleur</b> : posez 2 cartes en plus, face cachée, au centre de la table.</span>') : ''}
      ${roleInPlay('comedien') ? note('🎭 <span><b>Comédien</b> : posez 3 cartes à pouvoir non distribuées, face visible.</span>') : ''}
      ${roleInPlay('abominable_sectaire') ? note(`${ic('secte')}<span><b>Abominable Sectaire</b> : annoncez les 2 groupes du village, par exemple la gauche et la droite de la table.</span>`) : ''}
      ${S.buildingsEnabled ? `
        <div class="line"><h2>Bâtiments</h2><button class="btn btn-text" data-action="dealBuildings">Rebattre</button></div>
        <div class="list">${S.players.map(p => `<label class="select-row"><b>${esc(p.name)}</b>
          <select data-pid="${p.id}" class="building-select">${BUILDINGS.map(b => `<option value="${b.id}" ${p.building === b.id ? 'selected' : ''}>${b.name}</option>`).join('')}</select></label>`).join('')}</div>` : ''}
    </main>`;
}
function renderDealCard() {
  const p = byId(S.dealShow), r = roleById[p.roleId];
  if (!S.dealRevealed) {
    dock(`<button class="btn" data-action="dealHide">Annuler</button><button class="btn btn-primary grow" data-action="dealReveal">Voir ma carte</button>`);
    return `<main class="solo-screen">${ic('chut', 'huge')}<p class="muted">Passez le téléphone à</p><h1>${esc(p.name)}</h1><p class="muted">Personne d’autre ne doit regarder.</p></main>`;
  }
  dock('<button class="btn btn-primary grow" data-action="dealHide">C’est vu, cacher ma carte</button>');
  return `<main class="solo-screen"><div class="card is-${r.camp}">${ic(roleIcon(r))}<h1>${r.name}</h1><p>${r.desc}</p><p class="card-goal">${roleGoal(r)}</p></div></main>`;
}

// ————————————————————————— Partie : cadre —————————————————————————
function renderGame() {
  const q = S.announce.queue[0];
  const victory = victoryOnScreen();
  const title = victory ? 'Fin de partie' : S.phase === 'night' ? `Nuit ${S.nightNumber}` : S.phase === 'morning' ? 'Aube' : `Jour ${S.dayCount}`;
  let body;
  if (S.tab === 'players') body = renderBoard();
  else if (S.tab === 'log') body = renderLog();
  else if (S.tab === 'help') body = renderHelp();
  else if (victory) body = renderVictory();
  // Mort déclarée à la main en pleine nuit ou pendant le débat : on règle d'abord ses conséquences
  else if (q && !onAnnounceScreen()) body = renderPrompt(q);
  else body = S.phase === 'night' ? renderNight() : S.phase === 'morning' ? renderMorning() : renderDay();
  return `<header class="head">${scene()}
    <div class="head-row"><h1>${title}</h1>
      <button class="undo" data-action="undo" ${undoStack.length ? '' : 'disabled'}>${ic('annuler')}Annuler</button>
      <button class="icon-btn" data-action="openSettings" aria-label="Réglages">${ic('reglages')}</button>
    </div></header><main>${body}</main>`;
}
function renderTabs() {
  return `<nav class="tabs">${[['flow', 'deroule', 'Déroulé'], ['players', 'joueurs', 'Joueurs'], ['log', 'journal', 'Journal'], ['help', 'aide', 'Aide']]
    .map(([id, icon, label]) => `<button class="tab-btn ${S.tab === id ? 'active' : ''}" data-action="setTab" data-arg="${id}" ${S.tab === id ? 'aria-current="page"' : ''}>${ic(icon)}${label}</button>`).join('')}</nav>`;
}

// ————————————————————————— Nuit —————————————————————————
// Étapes de nuit où un loup attaque (bloquées par le Salvateur)
const WOLF_ATTACKS = ['loups', 'gml', 'loup_blanc'];
// Bouton du bas quand personne n'est désigné
const NOBODY = { loups: 'Aucune victime', gml: 'Aucune victime', loup_blanc: 'Il épargne les loups', voyante: 'Elle ne regarde pas', renard: 'Il ne flaire pas', salvateur: 'Il ne protège personne', corbeau: 'Il ne vise personne', enfant_sauvage: 'Sans modèle' };

function pickButtons(step) {
  const multi = step.ui === 'pickMulti' || step.ui === 'flute';
  let list = alivePlayers();
  if (step.onlyWolves) list = list.filter(p => isWolfSide(p) && p.roleId !== 'loup_blanc');
  // Règle officielle : les loups ne peuvent pas dévorer un des leurs
  // (seul le Loup Blanc en a le pouvoir, lors de son réveil solitaire).
  if (step.key === 'loups' || step.key === 'gml') list = list.filter(p => !isWolfSide(p));
  if (step.key === 'salvateur' && S.flags.lastProtected != null) list = list.filter(p => p.id !== S.flags.lastProtected);
  if (step.key === 'enfant_sauvage') list = list.filter(p => p.roleId !== 'enfant_sauvage');
  if (step.ui === 'flute') list = list.filter(p => !p.charmed && p.roleId !== 'joueur_flute');
  if (!list.length) return '<p class="muted">Personne à désigner.</p>';
  return `<div class="pick-list">${list.map(p => pickBtn(p, 'nightPick', multi ? S.night.temp.includes(p.id) : S.night.actions[step.key] === p.id)).join('')}</div>`;
}

// Qui se réveille à cette étape ?
function stepHolders(step) {
  if (step.key === 'loups') return alivePlayers().filter(isWolfSide);
  const id = step.roleId || step.briefRoleId;
  return id ? alivePlayers().filter(p => p.roleId === id) : [];
}

function renderNight() {
  const step = curStep();
  if (!step) return '<p>Erreur : aucune étape.</p>';
  const N = S.night, A = N.actions;
  const role = roleById[step.roleId || step.briefRoleId];
  const holders = stepHolders(step);
  const names = holders.map(p => esc(p.name)).join(', ');
  const sel = A[step.key];
  let body = '';
  let next = '<button class="btn btn-primary grow" data-action="nightNext">Suivant →</button>';
  if (['pick', 'voyante', 'renard'].includes(step.ui) && sel == null) next = `<button class="btn grow" data-action="nightSkip">${NOBODY[step.key] || 'Personne'} →</button>`;

  switch (step.ui) {
    case 'pick':
      body = pickButtons(step);
      if (WOLF_ATTACKS.includes(step.key) && isProtected(sel)) body += note(`🛡️ <span><b>${esc(byId(sel).name)}</b> est protégé(e) par le Salvateur : l’attaque échouera. N’en dites rien.</span>`);
      if (step.key === 'salvateur' && byId(S.flags.lastProtected)?.alive) body += `<p class="muted">${esc(byId(S.flags.lastProtected).name)} était protégé(e) la nuit dernière : pas deux fois de suite.</p>`;
      break;
    case 'pickMulti':
      body = pickButtons(step);
      if (N.temp.length < step.need) next = `<button class="btn btn-primary grow" data-action="nightNext" disabled>${N.temp.length} amoureux sur ${step.need}</button>`;
      break;
    case 'flute': {
      const charmed = alivePlayers().filter(p => p.charmed);
      body = pickButtons(step) + (charmed.length ? `<p class="muted">Déjà charmés : ${charmed.map(p => esc(p.name)).join(', ')}</p>` : '');
      break;
    }
    case 'voleur':
      body = `<p class="muted">S’il échange, touchez son nouveau rôle :</p>
        <div class="pick-list pick-roles">${ROLES.map(r => `<button class="pick-btn" data-action="voleurSwap" data-arg="${r.id}">${ic(roleIcon(r))}<span>${r.name}</span></button>`).join('')}</div>`;
      next = '<button class="btn btn-primary grow" data-action="nightNext">Il garde sa carte →</button>';
      break;
    case 'comedien':
      body = `<p class="muted">Nuit ${(S.flags.comedienNights || 0) + 1} sur 3. Le pouvoir choisi vaut jusqu’à la nuit prochaine.</p>`;
      break;
    case 'chienloup':
      next = `<button class="btn grow" data-action="chienLoupChoice" data-arg="village">${ic('maison')}Villageois</button>
        <button class="btn btn-danger grow" data-action="chienLoupChoice" data-arg="loups">${ic('loup')}Loup-Garou</button>`;
      break;
    case 'renard':
      body = pickButtons(step);
      if (sel != null) {
        const group = renardGroup(sel), wolf = group.some(isWolfSide);
        body += `<div class="answer ${wolf ? 'is-loups' : ''}">${medal(wolf ? 'oui' : 'non', wolf ? 'loups' : '')}<div><b>${wolf ? 'Faites oui de la tête' : 'Faites non de la tête'}</b>
          <small>${group.map(p => esc(p.name)).join(', ')} : ${wolf ? 'il y a un loup.' : 'aucun loup, le Renard perd son flair.'}</small></div></div>`;
      }
      break;
    case 'voyante': {
      const t = sel != null ? byId(sel) : null;
      body = pickButtons(step);
      if (t) { const r = roleById[t.roleId]; body += `<div class="answer is-${r.camp}">${roleMedal(r)}<div><b>${r.name}</b><small>Montrez la carte de ${esc(t.name)} à la Voyante.</small></div></div>`; }
      break;
    }
    case 'infect': {
      const v = A.loups != null ? byId(A.loups) : null;
      if (v && isProtected(v.id)) body = note(`🛡️ <span><b>${esc(v.name)}</b> est protégé(e) par le Salvateur : infection impossible cette nuit. Faites non de la tête, il garde son pouvoir.</span>`);
      else if (v) {
        body = `<div class="answer">${medal('crane', 'loups')}<div><b>${esc(v.name)}</b><small>Victime des loups cette nuit</small></div></div>`;
        next = `<button class="btn grow" data-action="infectChoice" data-arg="no">Non</button><button class="btn btn-danger grow" data-action="infectChoice" data-arg="yes">Oui, infecter</button>`;
      } else body = '<p class="muted">Les loups n’ont désigné personne : rien à infecter.</p>';
      break;
    }
    case 'sorciere': body = renderWitch(); break;
    case 'fin':
      body = renderNightRecap();
      next = '<button class="btn btn-primary grow" data-action="finishNight">Annoncer l’aube →</button>';
      break;
  }

  dock(`<button class="icon-btn" data-action="nightPrev" aria-label="Étape précédente" ${N.idx === 0 ? 'disabled' : ''}>${ic('gauche')}</button>${next}`);
  // L'ordre à l'écran suit les gestes réels : phrase à dire → action → phrase de clôture.
  return `
    <div class="frise" role="img" aria-label="Étape ${N.idx + 1} sur ${N.steps.length}">${N.steps.map((s, i) => {
      const r = s.roleId ? roleById[s.roleId] : null;
      return `<i class="${i < N.idx ? 'done' : i === N.idx ? 'now' : ''}">${ic(r ? roleIcon(r) : EMOJI_ICON[s.icon])}</i>`;
    }).join('')}</div>
    <div class="who"><h2>${step.key === 'intro' ? 'Le village s’endort' : step.title || role?.name}</h2>${names ? `<p class="holder">${names}</p>` : ''}</div>
    ${say(step.say)}
    ${body}
    ${nightCloseLine(step)}
    ${role ? `<details class="fold brief"><summary><span><b>But :</b> ${roleGoal(role)}</span></summary><p>${role.desc}</p>${step.help ? `<p>${esc(step.help)}</p>` : ''}</details>`
      : step.help ? `<p class="muted">${esc(step.help)}</p>` : ''}`;
}

function renderWitch() {
  const A = S.night.actions;
  const attacked = [...new Set([A.loups, A.gml])].filter(v => v != null);
  const blocked = attacked.filter(isProtected).map(byId).filter(Boolean);
  const victims = attacked.filter(v => v !== A.infectTarget && !isProtected(v)).map(byId).filter(Boolean);
  const lifeUsed = S.flags.sorciereVieUsed && A.sorciereSave == null;
  const deathUsed = S.flags.sorciereMortUsed && A.sorciereKill == null;
  return `
    ${victims.map(v => `<div class="answer">${medal('crane', 'loups')}<div><b>${esc(v.name)}</b><small>${A.sorciereSave === v.id ? 'Sauvé(e) par la potion de vie' : 'Victime de cette nuit, montrez-la'}</small></div>
      ${lifeUsed ? '' : `<button class="btn ${A.sorciereSave === v.id ? 'btn-ok' : ''}" data-action="sorciereSave" data-arg="${v.id}" aria-pressed="${A.sorciereSave === v.id}">${ic(A.sorciereSave === v.id ? 'ok' : 'coeur')}${A.sorciereSave === v.id ? 'Sauvé(e)' : 'Sauver'}</button>`}</div>`).join('')
      || '<p class="muted">Aucune victime cette nuit : secouez la tête, comme si de rien n’était.</p>'}
    ${blocked.length ? note(`🛡️ <span>${blocked.map(p => esc(p.name)).join(' et ')} : attaque bloquée par le Salvateur. Ne montrez rien.</span>`) : ''}
    ${lifeUsed && victims.length ? '<p class="muted">Potion de vie déjà utilisée.</p>' : ''}
    ${deathUsed ? '<p class="muted">Potion de mort déjà utilisée.</p>' : `<h3>${ic('poison')}Potion de mort</h3>
      <div class="pick-list pick-danger">${alivePlayers().filter(p => p.roleId !== 'sorciere').map(p => pickBtn(p, 'sorciereKillPick', A.sorciereKill === p.id)).join('')}</div>`}`;
}

// Formule de fin de tour à prononcer avant d'appeler le rôle suivant.
function nightCloseLine(step) {
  if (['intro', 'fin'].includes(step.key)) return '';
  const lines = {
    loups: 'Loups-Garous, rendormez-vous.', freres: 'Les Trois Frères, rendormez-vous.', soeurs: 'Les Deux Sœurs, rendormez-vous.',
    cupidon: 'Cupidon, rendors-toi. Amoureux, ouvrez les yeux, reconnaissez-vous… et rendormez-vous.',
    flute: 'Joueur de Flûte, rendors-toi. Joueurs charmés, réveillez-vous, reconnaissez-vous… et rendormez-vous.',
  };
  const role = roleById[step.roleId];
  const line = lines[step.key] || (role && `${role.name}, rendors-toi.`);
  return line ? `<div class="say say-then"><p>« ${line} »</p></div>` : '';
}

function renderNightRecap() {
  const A = S.night.actions, out = [];
  const add = (icon, camp, label, id, extra = '') => { if (id != null) out.push(`<div class="recap">${medal(icon, camp)}<div><b>${esc(byId(id)?.name)}</b><small>${label}${extra}</small></div></div>`); };
  const shield = id => isProtected(id) ? ', mais protégé(e) : ne meurt pas' : '';
  add('loup', 'loups', 'Attaqué(e) par les loups', A.loups, shield(A.loups));
  add('gml', 'loups', 'Attaqué(e) par le Grand Méchant Loup', A.gml, shield(A.gml));
  add('loup_blanc', 'solo', 'Attaqué(e) par le Loup Blanc', A.loup_blanc, shield(A.loup_blanc));
  if (!isProtected(A.infectTarget)) add('infect', 'loups', 'Infecté(e) : ne meurt pas et devient loup', A.infectTarget);
  add('bouclier', 'village', 'Protégé(e) par le Salvateur', A.salvateur);
  if (!isProtected(A.sorciereSave)) add('coeur', 'village', 'Sauvé(e) par la Sorcière', A.sorciereSave);
  add('poison', 'loups', 'Empoisonné(e) par la Sorcière', A.sorciereKill);
  add('chevalier', 'village', 'Mort par l’épée rouillée', S.flags.chevalierRustId);
  (A.flute || []).forEach(id => add('flute', 'solo', 'Charmé(e) par la flûte', id));
  add('corbeau', 'village', 'Visé(e) par le Corbeau : 2 voix de plus', A.corbeau);
  return out.length ? `<div class="list">${out.join('')}</div>` : '<p class="muted">Il ne s’est rien passé cette nuit.</p>';
}

// ————————————————————————— Annonces —————————————————————————
// Annonce d'une mort, selon sa cause.
function deathPhrase(name, cause) {
  switch (cause) {
    case 'vote': return `Le village a désigné ${name}.`;
    case 'bouc': return `Égalité ! C'est ${name} qui paie pour tout le monde.`;
    case 'chagrin': return `Le cœur brisé, ${name} meurt de chagrin.`;
    case 'chasseur': return `Le Chasseur a tiré : ${name} s'effondre.`;
    case 'rouille': return `Cette nuit, ${name} a succombé à une blessure d'épée rouillée.`;
    case 'manuel': return `${name} quitte la partie.`;
    default: return `Cette nuit, ${name} a été ${CAUSE_LABEL[cause]}.`;
  }
}

// Ce que le narrateur doit dire à voix haute (morts de la nuit ou résultat du vote), rédigé mot à mot.
function announceScript(context) {
  const lines = [], deaths = S.announce.deaths;
  if (context === 'morning') lines.push(deaths.length ? 'Il fait jour, tout Thiercelieux se réveille… sauf peut-être certains.' : 'Il fait jour, tout Thiercelieux se réveille. Cette nuit, personne n’est mort !');
  deaths.forEach(d => { const p = byId(d.id); lines.push(`${deathPhrase(esc(p.name), d.cause)} Sa carte est révélée : ${esc(p.name)} était ${roleById[p.roleId].name} !`); });
  if (context === 'vote' && !deaths.length) lines.push('Personne n’est éliminé ce tour-ci. La méfiance grandit…');
  return say(...lines);
}
function deathCards() {
  return S.announce.deaths.map(d => { const p = byId(d.id), r = roleById[p.roleId];
    return `<div class="answer death">${roleMedal(r)}<div><b>${esc(p.name)}</b><small>Révélez sa carte : ${r.name}</small></div>${ic('crane')}</div>`; }).join('');
}

const VICTORY_BTN = '<button class="btn btn-primary grow" data-action="showVictory">Annoncer la victoire →</button>';

// Suite d'une mort à régler par le narrateur (Chasseur, Capitaine, Chevalier) ou information secrète.
function renderPrompt(q) {
  const name = q.playerId != null ? esc(byId(q.playerId)?.name) : '';
  const skip = label => dock(`<button class="btn grow" data-action="promptSkip">${label} →</button>`);
  if (q.type === 'info') { dock('<button class="btn btn-primary grow" data-action="promptDismiss">Compris →</button>'); return note(`<span>${esc(q.text)}</span>`, 'note-big'); }
  if (q.type === 'chevalier') {
    skip('Aucun loup à contaminer');
    return `<h2>${ic('chevalier')}Épée rouillée</h2><p>${esc(q.text)}</p>${suggestLeftWolf(q.playerId)}${promptPickButtons('promptPick', alivePlayers().filter(isWolfSide))}`;
  }
  if (q.type === 'chasseur') {
    skip('Il ne tire pas');
    return `<h2>${ic('arc')}Dernière balle du Chasseur</h2>${say(`${name} était le Chasseur ! Dans un dernier souffle, il arme son fusil… ${name}, qui abats-tu ?`)}<div class="pick-danger">${promptPickButtons('promptPick')}</div>`;
  }
  skip('Pas de successeur');
  return `<h2>${ic('couronne')}Succession du Capitaine</h2>${say(`${name} était notre Capitaine. Avant de nous quitter, il désigne son successeur.`)}${promptPickButtons('promptPick')}`;
}

function renderMorning() {
  const q = S.announce.queue[0];
  const target = byId(S.flags.corbeauTarget);
  const prompt = q ? renderPrompt(q) : '';
  if (!q) dock(S.winner && !S.winnerDismissed ? VICTORY_BTN : '<button class="btn btn-primary grow" data-action="toDay">Passer au jour →</button>');
  return `${announceScript('morning')}${deathCards()}${prompt}
    ${!q ? `${renderOursNote()}
      ${target?.alive ? note(`🐦‍⬛ <span>Annoncez que <b>${esc(target.name)}</b> a été visé(e) par le Corbeau : 2 voix contre lui/elle dès le départ.</span>`) : ''}
      ${renderEventPanel()}` : ''}`;
}

function suggestLeftWolf(chevalierId) {
  const idx = S.players.findIndex(p => p.id === chevalierId), n = S.players.length;
  for (let k = 1; idx >= 0 && k < n; k++) {
    const p = S.players[(idx + k) % n];
    if (p.alive && isWolfSide(p)) return `<p class="muted">Premier loup à sa gauche, d’après l’ordre de table : <b>${esc(p.name)}</b></p>`;
  }
  return '';
}

function renderOursNote() {
  const ours = villagePower('montreur_ours'); if (!ours) return '';
  const alive = alivePlayers(), i = alive.findIndex(p => p.id === ours.id);
  const near = [alive[(i - 1 + alive.length) % alive.length], alive[(i + 1) % alive.length]].filter(p => p && p.id !== ours.id);
  const growl = near.some(isWolfSide);
  return note(`🐻 <span><b>${growl ? 'Grognez !' : 'L’ours reste silencieux.'}</b> ${growl ? 'Un loup est assis à côté du Montreur d’Ours' : 'Pas de loup à côté du Montreur d’Ours'} (${near.map(p => esc(p.name)).join(', ')}).</span>`, growl ? 'note-warn' : '');
}

// ————————————————————————— Jour —————————————————————————
function renderDay() {
  const stage = S.day?.stage || 'debat', q = S.announce.queue[0];
  const captain = S.players.find(p => p.capitaine && p.alive);
  if (stage === 'capitaine') {
    dock('<button class="btn grow" data-action="skipCaptain">Jouer sans Capitaine →</button>');
    return `<h2>Élection du Capitaine</h2>${say('Élisez votre Capitaine : sa voix compte double et il tranche les égalités. Faites campagne, puis votez à main levée !')}
      <p class="muted">Touchez l’élu(e) :</p>${promptPickButtons('electCaptain')}`;
  }
  if (stage === 'debat') {
    const target = byId(S.flags.corbeauTarget), mute = alivePlayers().filter(p => p.noVote);
    dock('<button class="btn btn-primary grow" data-action="toVote">Passer au vote →</button>');
    return `<h2>Débat du village</h2>${say('Le débat est ouvert ! Qui accusez-vous ?')}
      ${timerHTML('debat', S.settings.debateSec)}
      <button class="btn btn-text btn-quiet" data-action="showVillageScreen">📺 Montrer l’écran du village</button>
      ${captain ? note(`👑 <span><b>${esc(captain.name)}</b> est Capitaine et distribue la parole.</span>`) : ''}
      ${target?.alive ? note(`🐦‍⬛ <span><b>${esc(target.name)}</b> part avec 2 voix contre lui/elle.</span>`) : ''}
      ${mute.length ? note(`🤐 <span>Sans droit de vote : ${mute.map(p => esc(p.name)).join(', ')}</span>`) : ''}
      ${renderEventPanel()}${renderBuildingsReminder()}`;
  }
  if (stage === 'vote') return renderVote(captain);
  if (stage === 'captainDecides') {
    const tied = (S.day.tied || []).map(byId).filter(p => p?.alive);
    dock('<button class="btn grow" data-action="captainNoDecide">Personne n’est éliminé →</button>');
    return `<h2>Égalité</h2>${say(`${captain ? `${esc(captain.name)}, en` : 'En'} tant que Capitaine, tu dois trancher. Qui est éliminé ?`)}${promptPickButtons('captainDecide', tied.length ? tied : alivePlayers())}`;
  }
  if (stage === 'servante') {
    const maid = playerWithRole('servante');
    dock(`<button class="btn grow" data-action="servanteChoice" data-arg="no">Non, révéler</button><button class="btn btn-primary grow" data-action="servanteChoice" data-arg="yes">Oui, elle échange</button>`);
    return `<h2>${ic('servante')}Servante Dévouée</h2>${say(`${esc(byId(S.day.pendingElimId)?.name)} est désigné(e). Avant de révéler sa carte : quelqu’un souhaite-t-il se dévoiler ?`)}
      <p class="muted">${esc(maid?.name)} est la Servante : elle peut prendre cette carte, sans la montrer, et jouer ce rôle.</p>`;
  }
  // Résultat du vote
  const prompt = q ? renderPrompt(q) : '';
  const judge = !q && !S.winner && villagePower('juge') && !S.flags.jugeUsed;
  if (!q) dock(S.winner && !S.winnerDismissed ? VICTORY_BTN : '<button class="btn btn-primary grow" data-action="toNight">La nuit tombe →</button>');
  return `<h2>Résultat du vote</h2>${announceScript('vote')}${deathCards()}${prompt}
    ${judge ? `<button class="choice" data-action="jugeSecondVote">${medal('juge', 'village')}<span class="info"><b>Second vote</b><small>Seulement si le Juge Bègue vous a fait son signe</small></span>${ic('droite')}</button>` : ''}`;
}

// Compteur de voix : l'app ajoute la double voix du Capitaine et les 2 voix du Corbeau.
function renderVote(captain) {
  const t = voteTally(), max = Math.max(1, ...t.rows.map(r => r.total));
  const names = t.leaders.map(p => esc(p.name)).join(' et ');
  dock(`<button class="icon-btn" data-action="backToDebate" aria-label="Revenir au débat">${ic('gauche')}</button>
    <button class="btn ${t.hands ? 'btn-primary' : ''} grow" data-action="voteValidate">${!t.hands ? 'Personne n’est éliminé' : t.leaders.length > 1 ? `Égalité : ${t.leaders.length > 2 ? `${t.leaders.length} joueurs` : names}` : `Éliminer ${names}`} →</button>`);
  return `<div class="line"><h2>Vote du village</h2>${S.day.voteRound > 1 ? '<span class="tag">2e vote</span>' : ''}</div>
    ${say('À mon signal, désignez tous du doigt le joueur que vous accusez… 3, 2, 1, votez !')}
    ${timerHTML('vote', S.settings.voteSec, true)}
    <div class="line small"><span class="muted">Touchez un prénom pour chaque voix</span><b class="${t.hands > t.voters ? 'bad' : ''}">${t.hands} / ${t.voters}</b></div>
    <div class="votes">${t.rows.map(({ p, n, total, captain: cap, crow }) => `
      <div class="vote-row ${t.hands && t.leaders.includes(p) ? 'lead' : ''}">
        <i style="width:${total / max * 100}%"></i>
        <button class="vote-name" data-action="voteAdd" data-arg="${p.id}"><b>${esc(p.name)}</b>${crow || cap ? `<small>${crow ? '🐦‍⬛ +2 ' : ''}${cap ? '👑 +2' : ''}</small>` : ''}</button>
        ${captain && !captain.noVote ? `<button class="icon-btn cap ${cap ? 'on' : ''}" data-action="voteCaptain" data-arg="${p.id}" aria-pressed="${cap}" aria-label="Voix du Capitaine contre ${esc(p.name)}">${ic('couronne')}</button>` : ''}
        <button class="icon-btn" data-action="voteSub" data-arg="${p.id}" ${n ? '' : 'disabled'} aria-label="Retirer une voix">${ic('moins')}</button>
        <b class="n">${total}</b>
      </div>`).join('')}</div>
    ${captain && !captain.noVote ? `<p class="muted">La couronne marque le vote du Capitaine, <b>${esc(captain.name)}</b> : ne comptez pas sa main en plus.</p>` : ''}`;
}

// Rappel des bâtiments (extension Le Village)
function renderBuildingsReminder() {
  const holders = S.buildingsEnabled ? alivePlayers().filter(p => p.building && p.building !== 'fermier') : [];
  if (!holders.length) return '';
  return `<details class="fold"><summary>Bâtiments en jeu</summary><div class="list">${holders.map(p => { const b = buildingById[p.building];
    return `<div class="recap">${medal(EMOJI_ICON[b.icon])}<div><b>${b.name}, ${esc(p.name)}</b><small>${b.short}</small></div></div>`; }).join('')}</div></details>`;
}

function renderEventPanel() {
  if (!S.eventsEnabled) return '';
  const ev = S.flags.currentEvent ? eventById[S.flags.currentEvent] : null;
  if (!ev) return `<button class="choice" data-action="drawEvent">${medal('evenement')}<span class="info"><b>Tirer un Événement</b><small>Pour bousculer cette journée</small></span>${ic('droite')}</button>`;
  return `<div class="answer">${medal(EMOJI_ICON[ev.icon])}<div><b>${ev.name}</b><small>${ev.text}</small></div><button class="icon-btn" data-action="dismissEvent" aria-label="Retirer">${ic('croix')}</button></div>`;
}

// ————————————————————————— Victoire —————————————————————————
const WIN_ICON = { village: 'maison', loups: 'loup', amoureux: 'coeur', flute: 'flute', loup_blanc: 'loup_blanc', ange: 'ange', personne: 'crane' };
function renderVictory() {
  const w = WINNER_INFO[S.winner];
  dock('<button class="btn grow" data-action="endGame">Terminer</button><button class="btn btn-primary grow" data-action="nextGame">Rejouer →</button>');
  return `
    <div class="victory">${ic(WIN_ICON[S.winner], 'huge')}<h2>${w.title}</h2><p>${w.text}</p></div>
    <div class="list">${S.players.map(p => { const r = roleById[p.roleId];
      return `<div class="recap ${p.alive ? '' : 'dead'}">${roleMedal(r, campOf(p))}<div><b>${esc(p.name)}</b><small>${r.name}${p.infected ? ', infecté(e)' : ''}</small></div>${p.alive ? '<span class="tag">en vie</span>' : ic('crane')}</div>`; }).join('')}</div>
    <button class="btn btn-big" data-action="shareRecap">📤 Partager le récit de la partie</button>
    <button class="btn btn-text btn-quiet" data-action="continueAnyway">La partie n’est pas finie, continuer</button>`;
}

// ————————————————————————— Onglet Joueurs —————————————————————————
function renderBoard() {
  const alive = alivePlayers(), wolves = alive.filter(isWolfSide).length;
  const F = S.flags;
  const powers = [
    ['sorciere', 'Potion de vie', F.sorciereVieUsed], ['sorciere', 'Potion de mort', F.sorciereMortUsed], ['infect_pere', 'Infection', F.infectUsed],
    ['ancien', 'Résistance de l’Ancien', F.ancienExtraUsed], ['juge', 'Second vote du Juge', F.jugeUsed], ['renard', 'Flair du Renard', F.renardLost],
  ].filter(([id]) => roleInPlay(id));
  return `
    <div class="line"><h2>${alive.length} en vie</h2><span class="is-loups tint">${wolves} loup${wolves > 1 ? 's' : ''}</span></div>
    <div class="list">${S.players.map(p => {
      const r = roleById[p.roleId] || { id: '', icon: '❔', name: 'Sans carte', camp: 'village' };
      const st = [
        p.capitaine && ['couronne', 'Capitaine'], p.lover && ['coeur', 'Amoureux'], p.charmed && ['flute', 'Charmé(e)'], p.infected && ['infect', 'Infecté(e)'],
        p.noVote && ['muet', 'Ne vote plus'], F.modelId === p.id && ['sauvage', 'Modèle de l’Enfant Sauvage'], F.chevalierRustId === p.id && ['chevalier', 'Blessé(e) par l’épée rouillée'],
      ].filter(Boolean);
      const b = p.building && buildingById[p.building];
      return `<details class="prow ${p.alive ? '' : 'dead'}"><summary>${roleMedal(r, campOf(p))}
          <span class="info"><b>${esc(p.name)}</b><small>${r.name}${b ? `, ${b.name}` : ''}</small></span><span class="st">${st.map(([k]) => ic(k)).join('')}</span></summary>
        <div class="prow-more">${st.length ? `<p class="muted">${st.map(([, l]) => l).join(', ')}</p>` : ''}
          ${p.alive ? `<button class="btn" data-action="adminToggleCaptain" data-arg="${p.id}">${p.capitaine ? 'Retirer le titre' : 'Nommer Capitaine'}</button>
            <button class="btn btn-danger" data-action="adminKill" data-arg="${p.id}">Éliminer</button>`
          : `<button class="btn" data-action="adminRevive" data-arg="${p.id}">Ressusciter</button>`}</div></details>`;
    }).join('')}</div>
    ${F.ancienPowersLost ? note('⚠️ <span>L’Ancien a été tué par le village : les villageois ont perdu leurs pouvoirs.</span>', 'note-warn') : ''}
    ${powers.length ? `<h2>Pouvoirs uniques</h2><div class="list">${powers.map(([, l, used]) => `<div class="kv ${used ? 'used' : ''}"><span>${l}</span><b>${used ? 'utilisé' : 'disponible'}</b></div>`).join('')}</div>` : ''}`;
}

// ————————————————————————— Onglet Journal —————————————————————————
function renderLog() {
  if (!S.log.length) return '<p class="muted empty">Le récit de la partie s’écrira ici.</p>';
  const groups = [];
  S.log.forEach(l => { if (groups.at(-1)?.when !== l.when) groups.push({ when: l.when, items: [] }); groups.at(-1).items.push(l.msg); });
  return groups.reverse().map(g => `<h2>${g.when}</h2><div class="list">${g.items.map(m => `<div class="log-item">${esc(m)}</div>`).join('')}</div>`).join('');
}

// ————————————————————————— Onglet Aide —————————————————————————
function renderHelp() {
  const order = [
    ['voleur', '1re nuit'], ['comedien', 'nuits 1 à 3'], ['cupidon', '1re nuit, puis les Amoureux'], ['enfant_sauvage', '1re nuit'], ['chien_loup', '1re nuit'],
    ['trois_freres', '1re nuit, puis parfois'], ['deux_soeurs', '1re nuit, puis parfois'], ['salvateur', 'chaque nuit'], ['voyante', 'chaque nuit'], ['renard', 'tant qu’il a son flair'],
    ['loup', 'chaque nuit, la Petite Fille espionne'], ['infect_pere', 'une seule fois'], ['grand_mechant_loup', 'tant qu’aucun loup n’est mort'], ['loup_blanc', 'une nuit sur deux'],
    ['sorciere', 'chaque nuit'], ['joueur_flute', 'chaque nuit'], ['corbeau', 'chaque nuit'],
  ];
  const wins = [['maison', 'village', 'Village', 'Tous les loups et solitaires sont éliminés'], ['loup', 'loups', 'Loups-Garous', 'Plus aucun villageois vivant'], ['coeur', 'loups', 'Amoureux', 'Ils sont les deux derniers survivants'],
    ['flute', 'solo', 'Joueur de Flûte', 'Tous les survivants sont charmés'], ['loup_blanc', 'solo', 'Loup Blanc', 'Il est le dernier survivant'], ['ange', 'solo', 'Ange', 'Éliminé au tout premier tour'], ['secte', 'solo', 'Abominable Sectaire', 'Seul son groupe survit : à vérifier vous-même']];
  const line = (m, t, s) => `<div class="recap">${m}<div><b>${t}</b><small>${s}</small></div></div>`;
  return `
    <details class="fold" open><summary>Ordre d’appel de la nuit</summary><div class="list">${order.map(([id, w]) => line(roleMedal(roleById[id]), id === 'loup' ? 'Loups-Garous' : roleById[id].name, w)).join('')}</div></details>
    <details class="fold"><summary>Déroulé du jour</summary><ol>
      <li>Annoncez les morts et révélez leurs cartes.</li><li>Grognez si un loup est assis à côté du Montreur d’Ours.</li><li>Le premier jour, faites élire le Capitaine.</li>
      <li>Laissez débattre 3 à 5 minutes.</li><li>Faites voter tout le monde en même temps, à votre signal.</li><li>En cas d’égalité, le Bouc Émissaire meurt ; sans lui, le Capitaine tranche.</li><li>La nuit retombe.</li></ol></details>
    <details class="fold"><summary>Conditions de victoire</summary><div class="list">${wins.map(([k, c, t, s]) => line(medal(k, c), t, s)).join('')}</div></details>
    <details class="fold"><summary>Les ${ROLES.length} personnages</summary><div class="list">${ROLES.map(r => line(roleMedal(r), r.name, r.desc)).join('')}</div></details>
    <details class="fold"><summary>Extension Le Village</summary><p class="muted">Posez un bâtiment devant chaque joueur, face visible. Appliquez les effets selon votre livret.</p>
      <div class="list">${BUILDINGS.map(b => line(medal(EMOJI_ICON[b.icon]), b.name, b.short)).join('')}</div></details>
    <p class="muted credits">Icônes : game-icons.net (Lorc, Delapouite et contributeurs), CC BY 3.0, et Tabler Icons, MIT.</p>`;
}

// ————————————————————————— Historique —————————————————————————
function renderStats() {
  const h = loadHistory(), agg = {};
  h.forEach(g => g.players.forEach(p => {
    const a = agg[p.name] || (agg[p.name] = { games: 0, wolf: 0, wins: 0 });
    a.games++; if (p.wolf) a.wolf++; if (p.won) a.wins++;
  }));
  const rows = Object.entries(agg).sort((a, b) => b[1].wins - a[1].wins || b[1].games - a[1].games);
  return `${setupHead('Historique', 'statsBack')}
    <main>
      <h2>Joueurs</h2>
      <table><thead><tr><th>Prénom</th><th>Parties</th><th>Loup</th><th>Victoires</th></tr></thead>
        <tbody>${rows.map(([name, a]) => `<tr><td>${esc(name)}</td><td>${a.games}</td><td>${a.wolf}</td><td>${a.wins}</td></tr>`).join('')}</tbody></table>
      <h2>Parties</h2>
      ${h.map((g, i) => `
        <details class="fold"><summary><span><b>${(WINNER_INFO[g.winner] || { title: 'Partie arrêtée' }).title}</b><small>${new Date(g.date).toLocaleDateString('fr-FR', { day: 'numeric', month: 'long' })}, ${g.players.length} joueurs, ${g.nights} nuit${g.nights > 1 ? 's' : ''}</small></span></summary>
          <div class="list">${g.players.map(p => { const r = roleById[p.roleId]; return `<div class="recap ${p.alive ? '' : 'dead'}">${r ? roleMedal(r) : ''}<div><b>${esc(p.name)}</b><small>${r?.name || ''}</small></div>${p.won ? '<span class="tag">gagne</span>' : ''}</div>`; }).join('')}</div>
          <button class="btn btn-big" data-action="shareHistoryRecap" data-arg="${i}">📤 Partager le récit</button></details>`).join('')}
      <button class="btn btn-text btn-quiet" data-action="clearHistory">Effacer l’historique</button>
    </main>`;
}

// ————————————————————————— Écran du village (public, sans secret) —————————————————————————
function renderVillageScreen() {
  const captain = S.players.find(p => p.capitaine && p.alive);
  const key = S.phase === 'day' && S.day?.stage === 'vote' ? 'vote' : 'debat', t = timers[key];
  const day = S.phase === 'day';
  return `<div class="public">${scene()}
    <h1>${S.phase === 'night' ? `Nuit ${S.nightNumber}` : S.phase === 'morning' ? 'L’aube' : `Jour ${S.dayCount}`}</h1>
    ${day ? `<div class="timer-display" id="timerbig-${key}">${t ? fmtTime(t.remaining) : ''}</div>
      <button class="btn" id="timerbtn-${key}" data-action="timerToggle" data-arg="${key}">${t ? timerLabel(t) : ''}</button>` : '<p>Le village dort…</p>'}
    ${captain ? `<p>👑 ${esc(captain.name)} est Capitaine</p>` : ''}
    <div class="public-list">${S.players.map(p => `<span class="${p.alive ? '' : 'dead'}">${esc(p.name)}</span>`).join('')}</div>
    <button class="btn btn-text" data-action="hideVillageScreen">Retour au narrateur</button></div>`;
}

// ————————————————————————— Réglages —————————————————————————
function renderSettings() {
  const s = S.settings;
  return `<div class="backdrop" role="dialog" aria-modal="true" aria-label="Réglages"><div class="sheet">
    <div class="line"><h2>Réglages</h2><button class="icon-btn" data-action="closeSettings" aria-label="Fermer">${ic('croix')}</button></div>
    ${[['Durée du débat', 'setDebate', s.debateSec, 30], ['Durée du vote', 'setVote', s.voteSec, 15]].map(([l, a, v, d]) => `
      <div class="kv"><span>${l}</span><span class="stepper">
        <button class="icon-btn" data-action="${a}" data-arg="-${d}" ${v <= d ? 'disabled' : ''} aria-label="Moins">${ic('moins')}</button><b>${fmtTime(v)}</b>
        <button class="icon-btn" data-action="${a}" data-arg="${d}" aria-label="Plus">${ic('plus')}</button></span></div>`).join('')}
    ${switchRow('toggleSound', soundOn(), 'Ambiances sonores', 'Hurlement la nuit, chant de l’aube, cloche du vote')}
    <button class="btn btn-text btn-bad btn-big" data-action="resetAll">Abandonner la partie</button>
  </div></div>`;
}
