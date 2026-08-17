const socket = io();

const $ = (id) => document.getElementById(id);
const qsa = (sel) => [...document.querySelectorAll(sel)];

const LABELS = {
  modules: {
    kerosene: 'Carburante', leak: 'Perdita', intern: 'Tirocinante', wind: 'Vento', realtime: 'Tempo reale', ice: 'Ghiaccio'
  },
  abilities: {
    workingTogether: 'Lavoro di squadra', synchronisation: 'Sincronizzazione', mastery: 'Padronanza', control: 'Controllo', anticipation: 'Anticipazione', adaptation: 'Adattamento'
  },
  abilityHelp: {
    workingTogether: 'Una volta per round scambiate il valore di un vostro dado con quello dell’altro.',
    synchronisation: 'Dopo aver usato almeno un carrello e un flap, il Copilota piazza un dado traffico bonus.',
    mastery: 'Se i dadi Motori sono uguali, ottenete un gettone rilancio se ce n’è uno disponibile.',
    control: 'Se i dadi Asse sono uguali, ottenete 1 caffè se c’è spazio.',
    anticipation: 'Il primo giocatore può rilanciare un proprio dado prima del primo piazzamento del round.',
    adaptation: 'Una volta per partita, ciascun giocatore può capovolgere un dado: 1↔6, 2↔5, 3↔4.'
  },
  difficulty: { routine:'Routine', exceptional:'Eccezionale', elite:'Élite', heroic:'Eroico' }
};

let catalog = {scenarios:[], abilities:[]};
let room = null;
let priv = {role:null, token:null, dice:[], special:null, internNext:null, swapStarter:false};
let selectedDieId = null;
let rerollSelection = new Set();
let coffeeDelta = 0;
let toastTimer = null;
let timerLoop = null;

const savedName = localStorage.getItem('cockpitDuoName');
if (savedName) $('nameInput').value = savedName;

function toast(message) {
  clearTimeout(toastTimer);
  $('toast').textContent = message;
  $('toast').classList.remove('hidden');
  toastTimer = setTimeout(() => $('toast').classList.add('hidden'), 3000);
}

function emit(event, payload={}) {
  return new Promise(resolve => socket.emit(event, payload, (res={}) => {
    if (!res.ok && res.error) toast(res.error);
    resolve(res);
  }));
}

function roleLabel(role) { return role === 'pilot' ? 'Pilota' : 'Copilota'; }
function myName() { return $('nameInput').value.trim() || roleLabel(priv.role || 'pilot'); }
function currentScenario() { return catalog.scenarios.find(s => s.id === $('scenarioSelect').value) || catalog.scenarios[0]; }
function hasModule(name) { return !!room?.state?.scenario?.modules?.includes(name); }
function hasAbility(name) { return !!room?.state?.abilities?.includes(name); }
function selectedDie() { return priv.dice.find(d => d.id === selectedDieId); }

async function loadCatalog() {
  const data = await fetch('/api/scenarios').then(r => r.json());
  catalog = data;
  const groups = [
    ['routine','Routine'], ['exceptional','Eccezionale'], ['elite','Élite'], ['heroic','Eroico']
  ];
  $('scenarioSelect').innerHTML = groups.map(([key,label]) => {
    const options = catalog.scenarios.filter(s => s.difficulty === key).map(s => `<option value="${s.id}">${s.code} · ${escapeHtml(s.name)}</option>`).join('');
    return options ? `<optgroup label="${label}">${options}</optgroup>` : '';
  }).join('');
  renderScenarioPreview();
}

function renderScenarioPreview() {
  const s = currentScenario(); if (!s) return;
  const modules = s.modules.length ? s.modules.map(m => `<span class="mini-badge">${LABELS.modules[m] || m}</span>`).join('') : '<span class="mini-badge muted">Nessun modulo</span>';
  $('scenarioPreview').innerHTML = `
    <div><b>${s.code}</b><span>${LABELS.difficulty[s.difficulty] || s.difficulty}</span></div>
    <small>${escapeHtml(s.name)} · ${s.airport} settori di rotta</small>
    <div class="mini-badges">${modules}</div>`;
  const n = s.abilityCount || 0;
  $('abilityChooser').classList.toggle('hidden', n === 0);
  $('abilityRequirement').textContent = n ? `scegline esattamente ${n}` : '';
  $('abilityOptions').innerHTML = catalog.abilities.map(a => `
    <label class="ability-option">
      <input type="checkbox" value="${a}" ${n === 0 ? 'disabled' : ''} />
      <span><b>${LABELS.abilities[a] || a}</b><small>${LABELS.abilityHelp[a] || ''}</small></span>
    </label>`).join('');
  qsa('#abilityOptions input').forEach(input => input.addEventListener('change', enforceAbilityLimit));
}

function enforceAbilityLimit(e) {
  const s = currentScenario(), required = s?.abilityCount || 0;
  const checked = qsa('#abilityOptions input:checked');
  if (checked.length > required) e.target.checked = false;
}

function chosenAbilities() { return qsa('#abilityOptions input:checked').map(x => x.value); }

$('scenarioSelect').addEventListener('change', renderScenarioPreview);
$('createBtn').addEventListener('click', async () => {
  const scenario = currentScenario();
  const abilities = chosenAbilities();
  if ((scenario?.abilityCount || 0) !== abilities.length) return toast(`Questo scenario richiede ${scenario.abilityCount} abilità speciali.`);
  localStorage.setItem('cockpitDuoName', myName());
  const res = await emit('create-room', {name:myName(), scenarioId:scenario.id, abilities});
  if (res.ok) enterRoom(res);
});

$('joinBtn').addEventListener('click', joinFromInput);
$('roomInput').addEventListener('keydown', e => { if (e.key === 'Enter') joinFromInput(); });
async function joinFromInput() {
  const code = $('roomInput').value.trim().toUpperCase();
  if (code.length !== 5) return toast('Inserisci il codice stanza di 5 caratteri.');
  localStorage.setItem('cockpitDuoName', myName());
  const savedToken = localStorage.getItem(`cockpitDuoToken:${code}`);
  const res = await emit('join-room', {code, name:myName(), playerToken:savedToken});
  if (res.ok) enterRoom(res);
}

function enterRoom(res) {
  priv.role = res.role; priv.token = res.token;
  localStorage.setItem(`cockpitDuoToken:${res.code}`, res.token);
  $('homeView').classList.add('hidden');
  $('gameView').classList.remove('hidden');
  $('roomCodeBtn').textContent = res.code;
}

$('roomCodeBtn').addEventListener('click', async () => {
  const code = room?.code || $('roomCodeBtn').textContent;
  try { await navigator.clipboard.writeText(code); toast(`Codice ${code} copiato.`); } catch { toast(`Codice stanza: ${code}`); }
});

$('readyBtn').addEventListener('click', async () => {
  if (!room) return;
  const res = await emit('set-ready', {code:room.code});
  if (res.ok) $('readyBtn').disabled = true;
});

$('rerollBtn').addEventListener('click', async () => {
  if (!room) return;
  await emit('start-reroll', {code:room.code});
});
$('confirmRerollBtn').addEventListener('click', async () => {
  if (!room) return;
  const res = await emit('confirm-reroll', {code:room.code, dieIds:[...rerollSelection]});
  if (res.ok) rerollSelection.clear();
});

$('coffeeMinus').addEventListener('click', () => adjustCoffee(-1));
$('coffeePlus').addEventListener('click', () => adjustCoffee(1));
$('coffeeReset').addEventListener('click', () => { coffeeDelta = 0; renderDice(); });
function adjustCoffee(delta) {
  const base = priv.special ? priv.special.value : selectedDie()?.value;
  if (!base) return;
  const next = coffeeDelta + delta;
  if (Math.abs(next) > (room?.state?.coffee || 0) || base + next < 1 || base + next > 6) return;
  coffeeDelta = next; renderDice();
}

$('restartBtn').addEventListener('click', () => room && emit('restart-game', {code:room.code}));

qsa('.slot').forEach(btn => btn.addEventListener('click', () => placeOn(btn.dataset.slot)));
async function placeOn(slotId) {
  if (!room || room.state.phase !== 'placement') return;
  if (room.state.specialPending) {
    if (priv.special) {
      const res = await emit('place-special', {code:room.code, slotId, coffeeDelta});
      if (res.ok) { coffeeDelta=0; selectedDieId=null; }
    } else toast('L’altro giocatore deve completare l’azione speciale.');
    return;
  }
  if (!selectedDieId) return toast('Prima seleziona uno dei tuoi dadi.');
  if (room.state.reroll) return toast('Prima completate il rilancio condiviso.');
  if (room.state.swapPending) return toast('Prima completate lo scambio di dadi.');
  const res = await emit('place-die', {code:room.code, dieId:selectedDieId, slotId, coffeeDelta});
  if (res.ok) { selectedDieId=null; coffeeDelta=0; }
}

socket.on('room-state', data => {
  room = data;
  if (!$('gameView').classList.contains('hidden')) renderAll();
});
socket.on('private-state', data => {
  priv = data;
  if (!priv.dice.some(d => d.id === selectedDieId)) selectedDieId = null;
  if (!room?.state?.reroll) rerollSelection.clear();
  renderAll();
});

function renderAll() {
  if (!room || !priv.role) return;
  const s = room.state;
  $('roomCodeBtn').textContent = room.code;
  $('roleBadge').textContent = roleLabel(priv.role);
  $('roleBadge').className = `role-badge ${priv.role}`;
  renderCrew(); renderMission(); renderApproach(); renderModules(); renderAbilities(); renderCockpit(); renderDice();

  $('messageBar').textContent = s.message || '';
  $('briefingPanel').classList.toggle('hidden', s.phase !== 'briefing');
  $('dicePanel').classList.toggle('hidden', s.phase !== 'placement' || s.ended);
  $('endPanel').classList.toggle('hidden', !s.ended);
  if (s.phase === 'briefing') {
    const ready = s.ready?.[priv.role];
    $('readyBtn').disabled = !!ready;
    $('readyBtn').textContent = ready ? 'Pronto ✓' : 'Sono pronto';
  }
  if (s.ended) {
    $('endIcon').textContent = s.won ? '🛬' : '⚠';
    $('endTitle').textContent = s.won ? 'Atterraggio riuscito' : 'Volo fallito';
    $('endReason').textContent = s.won ? 'Equipaggio coordinato. Aereo fermo in sicurezza.' : (s.reason || 'La missione non è riuscita.');
  }
  updateTimer();
}

function renderCrew() {
  $('crewStatus').innerHTML = ['pilot','copilot'].map(role => {
    const p = room.players[role];
    return `<div class="crew-person ${role}"><span class="dot ${p?.connected?'online':''}"></span><div><b>${roleLabel(role)}</b><small>${p ? escapeHtml(p.name) : 'in attesa'}</small></div></div>`;
  }).join('');
}

function renderMission() {
  const s = room.state, sc = s.scenario;
  $('scenarioName').textContent = `${sc.code} · ${sc.name}`;
  $('airportCode').textContent = sc.code;
  $('difficultyBadge').textContent = LABELS.difficulty[sc.difficulty] || sc.difficulty;
  $('difficultyBadge').className = `difficulty ${sc.difficulty}`;
  $('moduleBadges').innerHTML = sc.modules.length ? sc.modules.map(m => `<span class="badge">${LABELS.modules[m] || m}</span>`).join('') : '<span class="badge quiet">Configurazione base</span>';
  $('roundValue').textContent = s.finalRound ? `${s.round} · FINAL` : `${s.round} / 7`;
  $('altitudeValue').textContent = `${s.altitude} ft`;
  $('axisMetric').textContent = s.axis > 0 ? `+${s.axis}` : s.axis;
  $('speedMetric').textContent = s.lastSpeed ?? '—';
  $('brakeMetric').textContent = s.brakeStrength;
  $('coffeeMetric').textContent = `${s.coffee} / 3`;
  $('rerollMetric').textContent = s.rerollSupply;
  $('blueAero').textContent = s.blueAero;
  $('orangeAero').textContent = s.orangeAero;
  $('turnIndicator').textContent = s.phase === 'placement' ? `Turno: ${roleLabel(s.turn)}` : (s.phase === 'briefing' ? 'Briefing' : '');
  $('timerMetric').classList.toggle('hidden', !hasModule('realtime') || !s.timerEndsAt);
}

function renderApproach() {
  const a = room.state.approach;
  const cells = [];
  for (let i=a.airport; i>=0; i--) {
    const traffic = a.traffic[i] || 0;
    const trafficDie = a.trafficDice[i] || 0;
    const turn = a.turns[i];
    const cls = [i===a.progress?'current':'', i<a.progress?'behind':'', i===a.airport?'airport':''].filter(Boolean).join(' ');
    const turnText = turn ? `↻ asse ${turn.map(x=>x>0?`+${x}`:x).join('/')}` : '';
    const tag = i===a.airport ? 'PISTA' : (i===a.progress ? 'AEREO' : `+${i-a.progress}`);
    cells.push(`<div class="track-space ${cls}">
      <div class="track-top"><b>${tag}</b><span>${turnText}</span></div>
      <div class="track-icons">
        ${traffic ? `<span title="Traffico">${'✈'.repeat(Math.min(traffic,5))}${traffic>5?`+${traffic-5}`:''}</span>` : '<span class="empty-dot">·</span>'}
        ${trafficDie ? `<span class="traffic-die" title="Dadi traffico">🎲×${trafficDie}</span>` : ''}
      </div>
    </div>`);
  }
  $('approachTrack').innerHTML = cells.join('');
}

function renderModules() {
  const s = room.state;
  const modules = s.scenario.modules || [];
  $('modulesPanel').classList.toggle('hidden', modules.length === 0);
  const cards = [];
  if (modules.includes('kerosene') || modules.includes('leak')) {
    cards.push(`<div class="module-card fuel"><div><b>⛽ Carburante</b><strong>${s.fuel}</strong></div><div class="fuel-bar"><span style="width:${Math.max(0,Math.min(100,(s.fuel/20)*100))}%"></span></div>${modules.includes('leak')?'<small>La differenza tra i Motori provoca una perdita aggiuntiva.</small>':'<small>Se non assegnate un dado al carburante, a fine round viene consumata la riserva fissa.</small>'}</div>`);
    if (modules.includes('kerosene')) cards.push(`<div class="module-card"><div class="module-card-head"><b>Pompa carburante</b><span>dado libero</span></div><button class="slot shared-slot module-slot" data-dynamic-slot="fuel_action"></button></div>`);
  }
  if (modules.includes('intern')) {
    cards.push(`<div class="module-card"><div class="module-card-head"><b>🧑‍✈️ Tirocinante</b><span>${s.internCount} gettoni</span></div><p>Prossimo gettone dal tuo lato: <strong>${priv.internNext ?? '—'}</strong></p><div class="dual-module-slots"><button class="slot pilot-slot module-slot" data-dynamic-slot="intern_pilot"></button><button class="slot copilot-slot module-slot" data-dynamic-slot="intern_copilot"></button></div></div>`);
  }
  if (modules.includes('wind')) {
    cards.push(`<div class="module-card wind"><div class="module-card-head"><b>🌬 Vento</b><strong>${signed(s.windSpeed)}</strong></div><div class="wind-gauge"><span style="transform:translateX(${Math.max(-42,Math.min(42,s.windIndex*8))}px)">▲</span></div><small>Il valore del vento si somma ai Motori.</small></div>`);
  }
  if (modules.includes('realtime')) {
    cards.push(`<div class="module-card"><div class="module-card-head"><b>⏱ Tempo reale</b><strong id="moduleTimer">${secondsLeft(s.timerEndsAt)}</strong></div><small>Dal lancio dei dadi avete 60 secondi per completare il round.</small></div>`);
  }
  if (modules.includes('ice')) cards.push(`<div class="module-card"><div class="module-card-head"><b>❄ Freni ghiacciati</b><strong>${s.iceProgress} / 5</strong></div><small>Completate coppie uguali di Pilota e Copilota, in ordine.</small></div>`);
  $('moduleControls').innerHTML = cards.join('');
  qsa('[data-dynamic-slot]').forEach(btn => btn.addEventListener('click', () => placeOn(btn.dataset.dynamicSlot)));
  renderDynamicSlots();
  $('windEngineHint').classList.toggle('hidden', !modules.includes('wind'));
  if (modules.includes('wind')) $('windEngineHint').textContent = `Vento attuale: ${signed(s.windSpeed)} alla somma Motori.`;
}

function renderAbilities() {
  const s = room.state;
  $('abilitiesPanel').classList.toggle('hidden', !s.abilities.length);
  $('abilityControls').innerHTML = s.abilities.map(a => {
    let button = '';
    if (a === 'anticipation') button = `<button data-ability="anticipation" ${abilityDisabled(a)?'disabled':''}>Rilancia selezionato</button>`;
    if (a === 'adaptation') button = `<button data-ability="adaptation" ${abilityDisabled(a)?'disabled':''}>Capovolgi selezionato</button>`;
    if (a === 'workingTogether') {
      const pendingOther = s.swapPending && s.swapPending.role !== priv.role;
      button = `<button data-ability="${pendingOther?'finishSwap':'workingTogether'}" ${abilityDisabled(pendingOther?'finishSwap':a)?'disabled':''}>${pendingOther?'Completa scambio':'Proponi scambio'}</button>`;
    }
    const passive = ['synchronisation','mastery','control'].includes(a) ? '<span class="passive">automatica</span>' : '';
    return `<div class="ability-card"><div><b>${LABELS.abilities[a]}</b>${passive}<small>${LABELS.abilityHelp[a]}</small></div>${button}</div>`;
  }).join('');
  qsa('[data-ability]').forEach(btn => btn.addEventListener('click', () => useAbility(btn.dataset.ability)));
}

function abilityDisabled(kind) {
  const s = room.state;
  if (s.phase !== 'placement') return true;
  if (kind === 'anticipation') return !selectedDieId || priv.role !== s.firstPlayer || s.abilityUsed.anticipation || s.placements[priv.role] > 0 || s.turn !== priv.role;
  if (kind === 'adaptation') return !selectedDieId || s.abilityUsed.adaptation?.[priv.role] || s.turn !== priv.role;
  if (kind === 'workingTogether') return !selectedDieId || s.abilityUsed.workingTogether || !!s.swapPending || !!s.reroll || !!s.specialPending;
  if (kind === 'finishSwap') return !selectedDieId || !s.swapPending || s.swapPending.role === priv.role;
  return false;
}

async function useAbility(kind) {
  if (!selectedDieId) return toast('Seleziona prima un dado.');
  const map = { anticipation:'use-anticipation', adaptation:'use-adaptation', workingTogether:'start-swap', finishSwap:'finish-swap' };
  const event = map[kind]; if (!event) return;
  const res = await emit(event, {code:room.code, dieId:selectedDieId});
  if (res.ok) { selectedDieId=null; coffeeDelta=0; }
}

function renderCockpit() {
  const s = room.state;
  $('axisPlane').style.transform = `rotate(${s.axis*12}deg)`;
  $('normalBrakeCard').classList.toggle('hidden', hasModule('ice'));
  $('iceBrakeCard').classList.toggle('hidden', !hasModule('ice'));
  qsa('.cockpit-panel .slot[data-slot]').forEach(btn => renderSlot(btn, btn.dataset.slot));
  qsa('.switch-unit').forEach((unit, i) => {
    const slot = unit.querySelector('[data-slot]')?.dataset.slot || '';
    let on = false;
    if (slot.startsWith('gear_')) on = s.gear[['gear_12','gear_34','gear_56'].indexOf(slot)];
    if (slot.startsWith('flap_')) on = s.flaps[['flap_12','flap_23','flap_45','flap_56'].indexOf(slot)];
    if (slot.startsWith('brake_')) on = s.brakes[['brake_2','brake_4','brake_6'].indexOf(slot)];
    unit.classList.toggle('on', !!on);
  });
  qsa('.ice-stage').forEach(stage => {
    const v = Number(stage.querySelector('b').textContent);
    stage.classList.toggle('done', s.iceProgress >= v);
  });
}

function renderDynamicSlots() {
  qsa('[data-dynamic-slot]').forEach(btn => renderSlot(btn, btn.dataset.dynamicSlot));
}

function renderSlot(btn, slotId) {
  const placed = room.state.slots?.[slotId];
  btn.classList.toggle('occupied', !!placed);
  btn.classList.toggle('selectable', canTarget(slotId));
  btn.disabled = !!placed;
  if (placed) {
    const role = placed.role === 'bonus' ? 'bonus' : placed.role;
    btn.innerHTML = `<span class="placed-die ${role}${placed.special?' special':''}">${placed.value}</span>`;
  } else {
    btn.innerHTML = '<span class="slot-hole"></span>';
  }
}

function canTarget(slotId) {
  const s = room.state;
  if (s.phase !== 'placement' || s.slots?.[slotId]) return false;
  if (s.specialPending) return !!priv.special;
  return s.turn === priv.role && !!selectedDieId && !s.reroll && !s.swapPending;
}

function renderDice() {
  if (!room || !priv.role) return;
  const s = room.state;
  if (s.reroll) {
    $('rerollPanel').classList.remove('hidden');
  } else $('rerollPanel').classList.add('hidden');

  $('diceTray').innerHTML = priv.dice.map(d => {
    const selected = d.id === selectedDieId;
    const rr = rerollSelection.has(d.id);
    const shown = selected ? d.value + coffeeDelta : d.value;
    return `<button class="die ${priv.role} ${selected?'selected':''} ${rr?'reroll-selected':''}" data-die="${d.id}" title="Dado ${d.value}"><span>${shown}</span>${selected&&coffeeDelta?`<small>${coffeeDelta>0?'+':''}${coffeeDelta}</small>`:''}</button>`;
  }).join('');
  qsa('[data-die]').forEach(btn => btn.addEventListener('click', () => selectDie(btn.dataset.die)));

  const special = priv.special;
  $('specialDieTray').classList.toggle('hidden', !special);
  if (special) $('specialDieTray').innerHTML = `<div><span>${special.kind==='intern'?'GETTONE TIROCINANTE':'DADO BONUS'}</span><button class="die bonus selected" disabled>${special.value + (special.kind==='sync'?coffeeDelta:0)}</button><small>Piazzalo ora su uno spazio consentito.</small></div>`;

  const canCoffee = s.phase==='placement' && (special?.kind === 'sync' || (!special && !!selectedDieId && !s.reroll && !s.swapPending));
  $('coffeeControls').classList.toggle('hidden', !canCoffee || s.coffee <= 0);
  $('coffeeDelta').textContent = coffeeDelta > 0 ? `+${coffeeDelta}` : coffeeDelta;

  const myTurn = s.turn === priv.role;
  let instruction = 'Seleziona un dado e poi uno spazio della plancia.';
  if (s.phase === 'placement' && !myTurn) instruction = `Attendi: sta giocando il ${roleLabel(s.turn)}.`;
  if (s.specialPending && !priv.special) instruction = 'L’altro giocatore sta completando un’azione speciale.';
  if (priv.special) instruction = 'Piazza il dado/gettone speciale prima di continuare.';
  if (s.swapPending && s.swapPending.role !== priv.role) instruction = 'Seleziona un tuo dado e completa lo scambio.';
  if (s.swapPending && s.swapPending.role === priv.role) instruction = 'Attendi che l’altro giocatore scelga il dado da scambiare.';
  if (s.reroll) instruction = 'Seleziona i dadi da rilanciare, poi conferma.';
  $('diceInstruction').textContent = instruction;
  $('rerollBtn').disabled = s.phase!=='placement' || s.rerollSupply<1 || !!s.reroll || !!s.specialPending || !!s.swapPending;
  $('rerollBtnCount').textContent = `(${s.rerollSupply})`;
  renderAbilities();
  renderCockpit();
  renderDynamicSlots();
}

function selectDie(id) {
  if (!room) return;
  if (room.state.reroll) {
    if (rerollSelection.has(id)) rerollSelection.delete(id); else rerollSelection.add(id);
    renderDice(); return;
  }
  if (priv.special) return;
  if (room.state.swapPending?.role === priv.role) return toast('Hai già scelto il dado da offrire. Attendi l’altro giocatore.');
  selectedDieId = selectedDieId === id ? null : id;
  coffeeDelta = 0;
  renderDice();
}

function updateTimer() {
  clearInterval(timerLoop); timerLoop = null;
  const update = () => {
    const v = secondsLeft(room?.state?.timerEndsAt);
    $('timerValue').textContent = v;
    const mod = $('moduleTimer'); if (mod) mod.textContent = `${v}s`;
  };
  update();
  if (room?.state?.timerEndsAt) timerLoop = setInterval(update, 250);
}
function secondsLeft(end) { return end ? `${Math.max(0, Math.ceil((end-Date.now())/1000))}s` : '—'; }
function signed(n) { return Number(n) > 0 ? `+${n}` : String(n); }
function escapeHtml(str='') { return String(str).replace(/[&<>'"]/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;',"'":'&#39;','"':'&quot;'}[c])); }

loadCatalog().catch(() => toast('Impossibile caricare gli scenari.'));
