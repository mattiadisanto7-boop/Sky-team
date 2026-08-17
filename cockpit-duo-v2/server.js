const express = require('express');
const http = require('http');
const path = require('path');
const crypto = require('crypto');
const { Server } = require('socket.io');

const app = express();
const server = http.createServer(app);
const io = new Server(server, { cors: { origin: '*' } });
app.use(express.static(path.join(__dirname, 'public')));

const PORT = process.env.PORT || 3000;
const rooms = new Map();
const ROOM_CHARS = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const TRAFFIC_DIE = [2, 3, 3, 4, 4, 5];
const ABILITIES = ['workingTogether','synchronisation','mastery','control','anticipation','adaptation'];

const SLOT_DEFS = {
  axis_pilot: { group: 'axis', owner: 'pilot' }, axis_copilot: { group: 'axis', owner: 'copilot' },
  engine_pilot: { group: 'engine', owner: 'pilot' }, engine_copilot: { group: 'engine', owner: 'copilot' },
  radio_pilot: { group: 'radio', owner: 'pilot' }, radio_copilot_1: { group: 'radio', owner: 'copilot' }, radio_copilot_2: { group: 'radio', owner: 'copilot' },
  gear_12: { group: 'gear', owner: 'pilot', allowed: [1,2], switchIndex: 0 },
  gear_34: { group: 'gear', owner: 'pilot', allowed: [3,4], switchIndex: 1 },
  gear_56: { group: 'gear', owner: 'pilot', allowed: [5,6], switchIndex: 2 },
  flap_12: { group: 'flap', owner: 'copilot', allowed: [1,2], switchIndex: 0 },
  flap_23: { group: 'flap', owner: 'copilot', allowed: [2,3], switchIndex: 1 },
  flap_45: { group: 'flap', owner: 'copilot', allowed: [4,5], switchIndex: 2 },
  flap_56: { group: 'flap', owner: 'copilot', allowed: [5,6], switchIndex: 3 },
  brake_2: { group: 'brake', owner: 'pilot', allowed: [2], switchIndex: 0 },
  brake_4: { group: 'brake', owner: 'pilot', allowed: [4], switchIndex: 1 },
  brake_6: { group: 'brake', owner: 'pilot', allowed: [6], switchIndex: 2 },
  coffee_1: { group: 'coffee', owner: 'both' }, coffee_2: { group: 'coffee', owner: 'both' }, coffee_3: { group: 'coffee', owner: 'both' },
  fuel_action: { group: 'fuel', owner: 'both' },
  intern_pilot: { group: 'intern', owner: 'pilot' }, intern_copilot: { group: 'intern', owner: 'copilot' },
  ice_pilot_2: { group: 'ice', owner: 'pilot', allowed:[2], iceValue:2 }, ice_copilot_2: { group: 'ice', owner: 'copilot', allowed:[2], iceValue:2 },
  ice_pilot_3: { group: 'ice', owner: 'pilot', allowed:[3], iceValue:3 }, ice_copilot_3: { group: 'ice', owner: 'copilot', allowed:[3], iceValue:3 },
  ice_pilot_4: { group: 'ice', owner: 'pilot', allowed:[4], iceValue:4 }, ice_copilot_4: { group: 'ice', owner: 'copilot', allowed:[4], iceValue:4 },
  ice_pilot_5: { group: 'ice', owner: 'pilot', allowed:[5], iceValue:5 }, ice_copilot_5: { group: 'ice', owner: 'copilot', allowed:[5], iceValue:5 },
};

// Track layouts are original digital recreations: they preserve the same kinds of pressure
// (length, traffic die, turns) without copying the printed approach-track artwork.
const SCENARIOS = {
  'yul-green': sc('YUL','Montréal-Trudeau','routine',6,{}, {}, {}, [],0),
  'lhr-green': sc('LHR','Heathrow','routine',6,{4:2,5:1}, {}, {}, [],0),
  'hnd-green': sc('HND','Haneda','routine',7,{2:1,5:1}, {}, {2:[-2,-1],4:[-1,0]}, [],0),
  'osl-green': sc('OSL','Gardermoen','routine',6,{3:1}, {}, {}, ['kerosene'],0),
  'atl-green': sc('ATL','Hartsfield-Jackson','routine',7,{3:1,5:1}, {0:2,3:1}, {}, ['intern'],0),
  'prg-green': sc('PRG','Václav Havel','routine',6,{2:1,4:1}, {}, {3:[-1,0,1]}, ['kerosene'],2),

  'lhr-yellow': sc('LHR','Heathrow','exceptional',6,{2:2,4:2,5:1}, {0:1,3:1}, {}, ['intern'],0),
  'tgu-yellow': sc('TGU','Toncontín','exceptional',5,{2:1,4:1}, {}, {1:[-2,-1],2:[-2,-1],3:[-1,0]}, ['kerosene'],2),
  'gig-yellow': sc('GIG','Galeão','exceptional',6,{2:1,4:1}, {}, {3:[-1,0,1]}, ['wind'],1),
  'kef-yellow': sc('KEF','Keflavík','exceptional',6,{3:1,5:1}, {1:1}, {}, ['ice'],1),
  'prg-yellow': sc('PRG','Václav Havel','exceptional',6,{2:1,4:2}, {}, {2:[0,1],4:[-1,0]}, ['leak'],2),
  'kul-yellow': sc('KUL','Kuala Lumpur','exceptional',7,{2:2,5:1}, {0:1,4:1}, {}, ['kerosene'],1),
  'atl-yellow': sc('ATL','Hartsfield-Jackson','exceptional',7,{1:1,3:2,5:1}, {0:2,3:2}, {}, ['leak'],1),

  'pbh-red': sc('PBH','Paro','elite',5,{2:1,4:1}, {}, {0:[-2,-1],1:[-2,-1],2:[-1,0],3:[0,1]}, ['kerosene','realtime'],2),
  'hnd-red': sc('HND','Haneda','elite',7,{1:2,3:2,5:1}, {0:2,2:1,4:2}, {3:[-1,0]}, ['intern'],1),
  'gig-red': sc('GIG','Galeão','elite',6,{2:1,4:2}, {}, {2:[-2,-1],4:[-1,0]}, ['wind','leak'],2),
  'osl-red': sc('OSL','Gardermoen','elite',6,{2:2,5:1}, {1:1}, {}, ['leak','ice'],2),
  'tgu-red': sc('TGU','Toncontín','elite',5,{1:1,3:1}, {}, {0:[-2,-1],1:[-2,-1],2:[-1,0],3:[0,1]}, ['kerosene','wind'],2),

  'kef-black': sc('KEF','Keflavík','heroic',6,{1:2,3:2,5:1}, {0:1,3:1}, {2:[-1,0],4:[0,1]}, ['wind','ice'],2),
  'kul-black': sc('KUL','Kuala Lumpur','heroic',7,{1:2,3:2,5:2}, {0:2,2:1,4:2}, {}, ['kerosene','realtime'],2),
  'pbh-black': sc('PBH','Paro','heroic',5,{1:1,3:1,4:1}, {0:1,2:1}, {0:[-2,-1],1:[-2,-1],2:[-1,0],3:[0,1],4:[0,1]}, ['kerosene','realtime'],2),
};

function sc(code,name,difficulty,airport,traffic,trafficDice,turns,modules,abilityCount){
  return { code,name,difficulty,airport,initialTraffic:traffic,trafficDice,turns,modules,abilityCount };
}

app.get('/api/scenarios', (_req,res) => {
  res.json({ scenarios: Object.entries(SCENARIOS).map(([id,s]) => ({ id, ...s })), abilities: ABILITIES });
});

function randomCode(){ let c; do { c=Array.from({length:5},()=>ROOM_CHARS[Math.floor(Math.random()*ROOM_CHARS.length)]).join(''); } while(rooms.has(c)); return c; }
function token(){ return crypto.randomBytes(16).toString('hex'); }
function rollDie(){ return Math.floor(Math.random()*6)+1; }
function rollTraffic(){ return TRAFFIC_DIE[Math.floor(Math.random()*TRAFFIC_DIE.length)]; }
function makeDice(role){ return Array.from({length:4},(_,i)=>({id:`${role}-${Date.now()}-${i}-${Math.random().toString(36).slice(2,7)}`,value:rollDie()})); }
function shuffle(a){ const b=[...a]; for(let i=b.length-1;i>0;i--){ const j=Math.floor(Math.random()*(i+1)); [b[i],b[j]]=[b[j],b[i]]; } return b; }

function initialState(scenarioId='yul-green', abilities=[]){
  const scenario=SCENARIOS[scenarioId] || SCENARIOS['yul-green'];
  const chosen = abilities.filter(a=>ABILITIES.includes(a)).slice(0,scenario.abilityCount);
  return {
    phase:'lobby', round:1, altitude:6000, finalRound:false,
    scenarioId, scenario,
    approach:{ progress:0, airport:scenario.airport, traffic:{...scenario.initialTraffic}, trafficDice:{...scenario.trafficDice}, turns:{...scenario.turns} },
    axis:0, blueAero:4.5, orangeAero:8.5, brakeStrength:1.5,
    gear:[false,false,false], flaps:[false,false,false,false], brakes:[false,false,false], iceProgress:1,
    coffee:0, rerollSupply:0, rerollSpentPool:chosen.includes('mastery')?1:0, rerollClaimedRounds:[],
    fuel: scenario.modules.includes('kerosene') || scenario.modules.includes('leak') ? 20 : null,
    windIndex:0, windSpeed:3,
    internTokens: scenario.modules.includes('intern') ? shuffle([1,2,3,4,5,6]) : [],
    slots:{}, ready:{pilot:false,copilot:false}, turn:'pilot', firstPlayer:'pilot', placements:{pilot:0,copilot:0},
    lastSpeed:null, message:'In attesa del secondo giocatore.', ended:false, won:false, reason:null,
    reroll:null, specialPending:null, swapPending:null, timerEndsAt:null, timerKey:null,
    abilities:chosen,
    abilityUsed:{ workingTogether:false, synchronisation:false, adaptation:{pilot:false,copilot:false}, anticipation:false },
    roundFlags:{ gear:false, flap:false, fuel:false },
  };
}

function makePlayer(role,socketId,name,existingToken){ return {role,socketId,name:String(name|| (role==='pilot'?'Pilota':'Copilota')).slice(0,24),token:existingToken||token(),dice:[]}; }
function newRoom(socket,name,scenarioId,abilities){
  const scenario=SCENARIOS[scenarioId] || SCENARIOS['yul-green'];
  if ((abilities||[]).filter(a=>ABILITIES.includes(a)).length !== scenario.abilityCount) throw new Error(`Questo scenario richiede ${scenario.abilityCount} abilità speciali.`);
  const code=randomCode();
  const room={code,players:{pilot:makePlayer('pilot',socket.id,name),copilot:null},state:initialState(scenarioId,abilities),createdAt:Date.now(),timer:null};
  rooms.set(code,room); socket.join(code); return room;
}
function roleForSocket(room,id){ return ['pilot','copilot'].find(r=>room.players[r]?.socketId===id)||null; }
function findRoom(code){ return rooms.get(String(code||'').toUpperCase()); }
function hasModule(s,m){ return s.scenario.modules.includes(m); }
function hasAbility(s,a){ return s.abilities.includes(a); }
function trafficCount(s){ return Object.values(s.approach.traffic).reduce((a,b)=>a+b,0); }
function allDicePlaced(room){ return room.players.pilot.dice.length===0 && room.players.copilot.dice.length===0; }
function mandatoryPlaced(s){ return !!s.slots.axis_pilot && !!s.slots.axis_copilot && !!s.slots.engine_pilot && !!s.slots.engine_copilot; }

function publicRoom(room){
  const s=room.state;
  return { code:room.code, players:{
    pilot:room.players.pilot?{name:room.players.pilot.name,connected:!!room.players.pilot.socketId}:null,
    copilot:room.players.copilot?{name:room.players.copilot.name,connected:!!room.players.copilot.socketId}:null,
  }, state:{
    phase:s.phase,round:s.round,altitude:s.altitude,finalRound:s.finalRound,scenarioId:s.scenarioId,scenario:s.scenario,
    approach:s.approach,axis:s.axis,blueAero:s.blueAero,orangeAero:s.orangeAero,brakeStrength:s.brakeStrength,
    gear:s.gear,flaps:s.flaps,brakes:s.brakes,iceProgress:s.iceProgress,coffee:s.coffee,rerollSupply:s.rerollSupply,
    fuel:s.fuel,windSpeed:s.windSpeed,windIndex:s.windIndex,internCount:s.internTokens.length,slots:s.slots,ready:s.ready,
    turn:s.turn,firstPlayer:s.firstPlayer,lastSpeed:s.lastSpeed,message:s.message,ended:s.ended,won:s.won,reason:s.reason,
    reroll:s.reroll?{active:true,confirmed:s.reroll.confirmed}:null,
    specialPending:s.specialPending?{kind:s.specialPending.kind,role:s.specialPending.role,value:s.specialPending.value}:null,
    swapPending:s.swapPending?{role:s.swapPending.role}:null,
    timerEndsAt:s.timerEndsAt,abilities:s.abilities,abilityUsed:s.abilityUsed,placements:s.placements,roundFlags:s.roundFlags,
  }};
}
function privateState(room,role){
  const p=room.players[role]; if(!p) return null;
  const s=room.state;
  const special=s.specialPending?.role===role?{kind:s.specialPending.kind,value:s.specialPending.value}:null;
  return {role,token:p.token,dice:p.dice,special,internNext:hasModule(s,'intern')?(role==='pilot'?s.internTokens[0]:s.internTokens[s.internTokens.length-1]):null,swapStarter:s.swapPending?.role===role};
}
function emitRoom(room){
  io.to(room.code).emit('room-state',publicRoom(room));
  for(const role of ['pilot','copilot']){ const p=room.players[role]; if(p?.socketId) io.to(p.socketId).emit('private-state',privateState(room,role)); }
}
function clearTimer(room){ if(room.timer){clearTimeout(room.timer);room.timer=null;} room.state.timerEndsAt=null; room.state.timerKey=null; }
function lose(room,reason){ clearTimer(room); Object.assign(room.state,{phase:'ended',ended:true,won:false,reason,message:`Volo fallito: ${reason}`}); }
function win(room){ clearTimer(room); Object.assign(room.state,{phase:'ended',ended:true,won:true,reason:null,message:'Atterraggio riuscito!'}); }

function addTrafficForCurrentPosition(s){
  const n=Number(s.approach.trafficDice[s.approach.progress]||0); if(!n) return [];
  const rolls=[];
  for(let i=0;i<n;i++){
    const r=rollTraffic(); rolls.push(r);
    const target=Math.min(s.approach.airport,s.approach.progress+r-1);
    const currentTotal=trafficCount(s); if(currentTotal<12) s.approach.traffic[target]=(s.approach.traffic[target]||0)+1;
  }
  return rolls;
}
function claimAltitudeReroll(s){
  if([1,4].includes(s.round) && !s.rerollClaimedRounds.includes(s.round)){ s.rerollSupply++; s.rerollClaimedRounds.push(s.round); }
}
function startBriefing(room){
  const s=room.state; clearTimer(room);
  s.phase='briefing'; s.ready={pilot:false,copilot:false}; s.slots={}; s.reroll=null; s.specialPending=null; s.swapPending=null; s.lastSpeed=null;
  s.firstPlayer=s.round%2===1?'pilot':'copilot'; s.turn=s.firstPlayer; s.placements={pilot:0,copilot:0};
  s.roundFlags={gear:false,flap:false,fuel:false}; s.abilityUsed.workingTogether=false; s.abilityUsed.synchronisation=false; s.abilityUsed.anticipation=false;
  claimAltitudeReroll(s);
  const rolls=addTrafficForCurrentPosition(s);
  s.message=`Round ${s.round}${s.finalRound?' • ATTERRAGGIO':''}: briefing consentito.${rolls.length?` Traffico generato: ${rolls.join(', ')}.`:''}`;
}
function beginPlacement(room){
  const s=room.state; room.players.pilot.dice=makeDice('pilot'); room.players.copilot.dice=makeDice('copilot');
  s.phase='placement'; s.turn=s.firstPlayer; s.message='Dadi lanciati. Da ora silenzio fino alla fine del round.';
  if(hasModule(s,'realtime')){
    const key=`${s.round}-${Date.now()}`; s.timerKey=key; s.timerEndsAt=Date.now()+60000;
    room.timer=setTimeout(()=>{ if(room.state.phase==='placement' && room.state.timerKey===key){ room.players.pilot.dice=[]; room.players.copilot.dice=[]; room.state.specialPending=null; room.state.swapPending=null; endRound(room,true); emitRoom(room); } },60000);
  }
}

function validateSlot(room,role,slotId,value,{ignoreOwner=false,specialKind=null}={}){
  const s=room.state, def=SLOT_DEFS[slotId];
  if(!def) throw new Error('Spazio non valido.'); if(s.slots[slotId]) throw new Error('Spazio già occupato in questo round.');
  if(!ignoreOwner && def.owner!=='both' && def.owner!==role) throw new Error('Questo comando appartiene all’altro ruolo.');
  if(def.allowed && !def.allowed.includes(value)) throw new Error(`Qui serve ${def.allowed.join(' o ')}.`);
  if(def.group==='fuel' && !hasModule(s,'kerosene')) throw new Error('Azione carburante non disponibile.');
  if(def.group==='intern' && !hasModule(s,'intern')) throw new Error('Modulo tirocinante non attivo.');
  if(def.group==='ice' && !hasModule(s,'ice')) throw new Error('Freni ghiacciati non attivi.');
  if(def.group==='brake' && hasModule(s,'ice')) throw new Error('In questo scenario usate i freni ghiacciati.');
  if(specialKind==='intern' && ['coffee','intern'].includes(def.group)) throw new Error('Il gettone tirocinante non può essere usato qui.');
  if(specialKind==='sync' && ['intern'].includes(def.group)) throw new Error('Il dado bonus non può essere usato qui.');
  if(def.group==='flap' && !s.flaps[def.switchIndex] && def.switchIndex>0 && !s.flaps[def.switchIndex-1]) throw new Error('I flap vanno estesi in ordine.');
  if(def.group==='brake' && !s.brakes[def.switchIndex] && def.switchIndex>0 && !s.brakes[def.switchIndex-1]) throw new Error('I freni vanno attivati in ordine.');
  if(def.group==='intern' && hasModule(s,'intern')){ const next=role==='pilot'?s.internTokens[0]:s.internTokens[s.internTokens.length-1]; if(value===next) throw new Error('Il dado di addestramento deve avere un valore diverso dal prossimo gettone tirocinante.'); }
  if(def.group==='ice' && def.iceValue < s.iceProgress+1) throw new Error('Questa sezione dei freni è già superata.');
  if(def.group==='ice' && def.iceValue > s.iceProgress+1) throw new Error('I freni ghiacciati vanno completati da sinistra a destra.');
  return def;
}
function previewCoffee(s,base,delta,allowed=true){
  const d=Number(delta)||0; if(!allowed && d!==0) throw new Error('Non puoi usare caffè su questo gettone.');
  if(!Number.isInteger(d)||Math.abs(d)>5) throw new Error('Modifica caffè non valida.'); if(Math.abs(d)>s.coffee) throw new Error('Caffè insufficiente.');
  const v=base+d; if(v<1||v>6) throw new Error('Il valore deve restare tra 1 e 6.'); return {value:v,cost:Math.abs(d)};
}
function applyRadio(s,value){ const target=s.approach.progress+value-1; if((s.approach.traffic[target]||0)>0){s.approach.traffic[target]--;if(s.approach.traffic[target]<=0)delete s.approach.traffic[target];} }
function windValue(index){
  // Original-like wind ring: centre is a strong tailwind; turning can progressively reduce it or create headwind.
  const ring=[-2,-1,0,1,2,3,2,1,0,-1,-2,-1,0,1,2,3];
  return ring[((index%ring.length)+ring.length)%ring.length];
}
function applyAxis(room){
  const s=room.state,p=s.slots.axis_pilot,c=s.slots.axis_copilot; if(!p||!c||p.resolved||c.resolved)return;
  const diff=p.value-c.value; s.axis+=diff; p.resolved=c.resolved=true;
  if(Math.abs(s.axis)>=3){lose(room,'l’aereo è entrato in una virata incontrollata');return;}
  if(hasModule(s,'wind')){ s.windIndex+=s.axis; s.windSpeed=windValue(s.windIndex); }
  if(hasAbility(s,'control') && p.value===c.value) s.coffee=Math.min(3,s.coffee+1);
}
function checkTurnConstraint(s,index){ const allowed=s.approach.turns[index]; return !allowed || allowed.includes(s.axis); }
function advanceApproach(room,spaces){
  const s=room.state;
  for(let i=0;i<spaces;i++){
    if(!checkTurnConstraint(s,s.approach.progress)){lose(room,'l’asse non rispettava la virata richiesta sulla rotta');return;}
    if(s.approach.progress>=s.approach.airport){lose(room,'avete superato la pista');return;}
    const next=s.approach.progress+1;
    if((s.approach.traffic[next]||0)>0){lose(room,'collisione con traffico sulla rotta');return;}
    s.approach.progress=next;
  }
}
function applyEngines(room){
  const s=room.state,p=s.slots.engine_pilot,c=s.slots.engine_copilot; if(!p||!c||p.resolved||c.resolved)return;
  let speed=p.value+c.value+(hasModule(s,'wind')?s.windSpeed:0); s.lastSpeed=speed; p.resolved=c.resolved=true;
  if(hasModule(s,'leak')){ s.fuel-=Math.abs(p.value-c.value)+1; if(s.fuel<=0){lose(room,'carburante esaurito');return;} }
  if(hasAbility(s,'mastery') && p.value===c.value && s.rerollSpentPool>0){s.rerollSupply++;s.rerollSpentPool--;}
  if(s.finalRound){s.message=`Velocità di touchdown: ${speed}. Deve essere inferiore ai freni.`;return;}
  let move=speed<s.blueAero?0:(speed>s.orangeAero?2:1); advanceApproach(room,move);
}
function applyPersistentSwitch(s,def){
  if(def.group==='gear' && !s.gear[def.switchIndex]){s.gear[def.switchIndex]=true;s.blueAero+=1;}
  if(def.group==='flap' && !s.flaps[def.switchIndex]){s.flaps[def.switchIndex]=true;s.orangeAero+=1;}
  if(def.group==='brake' && !s.brakes[def.switchIndex]){s.brakes[def.switchIndex]=true;s.brakeStrength=[2.5,4.5,6.5][def.switchIndex];}
}
function applyIce(s,def){
  const v=def.iceValue, p=s.slots[`ice_pilot_${v}`], c=s.slots[`ice_copilot_${v}`];
  if(p&&c && p.value===c.value && v===s.iceProgress+1){ s.iceProgress=v; s.brakeStrength=v+0.5; p.resolved=c.resolved=true; }
}
function maybeTriggerSynchronisation(s,triggerRole){
  if(!hasAbility(s,'synchronisation')||s.abilityUsed.synchronisation||!s.roundFlags.gear||!s.roundFlags.flap)return false;
  s.abilityUsed.synchronisation=true; s.specialPending={kind:'sync',role:'copilot',value:rollTraffic(),resumeTurn:triggerRole==='pilot'?'copilot':'pilot'}; s.turn='copilot';
  s.message='Sincronizzazione attivata: il Copilota deve piazzare il dado bonus.'; return true;
}
function resolvePlaced(room,role,slotId,value,def,meta={}){
  const s=room.state;
  if(def.group==='radio') applyRadio(s,value);
  else if(def.group==='coffee') s.coffee=Math.min(3,s.coffee+1);
  else if(def.group==='fuel'){s.fuel-=value;s.roundFlags.fuel=true;if(s.fuel<=0)lose(room,'carburante esaurito');}
  else if(['gear','flap','brake'].includes(def.group)){applyPersistentSwitch(s,def);if(def.group==='gear')s.roundFlags.gear=true;if(def.group==='flap')s.roundFlags.flap=true;}
  else if(def.group==='ice') applyIce(s,def);
  else if(def.group==='axis') applyAxis(room);
  else if(def.group==='engine') applyEngines(room);
  if(s.ended)return;
  if(!meta.special && maybeTriggerSynchronisation(s,role))return;
}
function beginIntern(room,role,dieValue){
  const s=room.state; if(!s.internTokens.length)throw new Error('Tirocinante già completamente addestrato.');
  const next=role==='pilot'?s.internTokens[0]:s.internTokens[s.internTokens.length-1]; if(dieValue===next)throw new Error('Il dado deve avere valore diverso dal gettone tirocinante più vicino.');
  const value=role==='pilot'?s.internTokens.shift():s.internTokens.pop();
  s.specialPending={kind:'intern',role,value,resumeTurn:role==='pilot'?'copilot':'pilot'}; s.turn=role; s.message=`Tirocinante: piazza ora il gettone ${value}.`;
}
function afterAction(room,role){
  const s=room.state;if(s.ended||s.specialPending||s.swapPending)return;
  if(allDicePlaced(room))endRound(room,false); else s.turn=role==='pilot'?'copilot':'pilot';
}
function applyFuelEndRound(room){
  const s=room.state; if(!hasModule(s,'kerosene'))return true;
  if(!s.roundFlags.fuel){s.fuel-=6;if(s.fuel<=0){lose(room,'carburante esaurito');return false;}} return true;
}
function finalChecks(room){
  const s=room.state;
  const checks=[
    [s.approach.progress===s.approach.airport,'non siete sulla pista'],[trafficCount(s)===0,'c’è ancora traffico sulla rotta'],
    [s.gear.every(Boolean),'il carrello non è completamente esteso'],[s.flaps.every(Boolean),'i flap non sono completamente estesi'],[s.axis===0,'l’aereo non è perfettamente livellato'],
    [hasModule(s,'ice') || s.brakes[0],'i freni non sono stati attivati'],
    [typeof s.lastSpeed==='number'&&s.lastSpeed<s.brakeStrength,'la velocità supera la capacità dei freni'],
    [!hasModule(s,'intern')||s.internTokens.length===0,'il tirocinante non è stato completamente addestrato'],
    [!hasModule(s,'ice')||s.iceProgress>=5,'i freni ghiacciati non sono completamente preparati'],
  ];
  const fail=checks.find(([ok])=>!ok); if(fail)lose(room,fail[1]);else win(room);
}
function endRound(room,timerExpired=false){
  const s=room.state; clearTimer(room);
  if(!mandatoryPlaced(s)){lose(room,timerExpired?'tempo scaduto senza completare Asse e Motori':'mancano i dadi obbligatori su Asse o Motori');return;}
  if(!applyFuelEndRound(room)||s.ended)return;
  if(s.finalRound){finalChecks(room);return;}
  // The aircraft descends after every non-final round.
  s.altitude-=1000; s.round++;
  if(s.altitude<=0){
    if(s.approach.progress!==s.approach.airport){lose(room,'avete raggiunto la quota di atterraggio prima della pista');return;}
    s.finalRound=true; s.altitude=0;
  }
  startBriefing(room);
}

function placeNormalDie(room,role,dieId,slotId,coffeeDelta){
  const s=room.state,p=room.players[role]; const idx=p.dice.findIndex(d=>d.id===dieId); if(idx<0)throw new Error('Dado non disponibile.');
  const die=p.dice[idx]; const adjusted=previewCoffee(s,die.value,coffeeDelta,true); const value=adjusted.value;
  const def=validateSlot(room,role,slotId,value);
  s.coffee-=adjusted.cost;
  p.dice.splice(idx,1); s.slots[slotId]={role,value,originalValue:die.value,resolved:false}; s.placements[role]++;
  if(def.group==='intern'){ beginIntern(room,role,value); return; }
  resolvePlaced(room,role,slotId,value,def); afterAction(room,role);
}
function placeSpecial(room,role,slotId,coffeeDelta){
  const s=room.state,pending=s.specialPending; if(!pending||pending.role!==role)throw new Error('Nessun gettone speciale da piazzare.');
  const adjusted=previewCoffee(s,pending.value,coffeeDelta,pending.kind==='sync'); const value=adjusted.value;
  const def=validateSlot(room,role,slotId,value,{ignoreOwner:pending.kind==='sync',specialKind:pending.kind});
  s.coffee-=adjusted.cost;
  s.slots[slotId]={role:pending.kind==='sync'?'bonus':role,value,originalValue:pending.value,resolved:false,special:pending.kind};
  const resume=pending.resumeTurn; s.specialPending=null; resolvePlaced(room,role,slotId,value,def,{special:true}); if(s.ended)return;
  if(allDicePlaced(room))endRound(room,false); else s.turn=resume;
}

io.on('connection',socket=>{
  socket.on('create-room',({name,scenarioId,abilities=[]}={},cb=()=>{})=>{try{const room=newRoom(socket,name,scenarioId,abilities);cb({ok:true,code:room.code,role:'pilot',token:room.players.pilot.token});emitRoom(room);}catch(e){cb({ok:false,error:e.message});}});
  socket.on('join-room',({code,name,playerToken}={},cb=()=>{})=>{
    const room=findRoom(code); if(!room)return cb({ok:false,error:'Stanza non trovata.'}); let role=null;
    for(const r of ['pilot','copilot'])if(playerToken&&room.players[r]?.token===playerToken)role=r;
    if(!role){if(!room.players.copilot){role='copilot';room.players.copilot=makePlayer(role,socket.id,name);if(room.state.phase==='lobby')startBriefing(room);}else return cb({ok:false,error:'Stanza già completa.'});}
    else {room.players[role].socketId=socket.id;if(name)room.players[role].name=String(name).slice(0,24);}
    socket.join(room.code);cb({ok:true,code:room.code,role,token:room.players[role].token});emitRoom(room);
  });
  socket.on('set-ready',({code}={},cb=()=>{})=>{const room=findRoom(code),role=room&&roleForSocket(room,socket.id);if(!role)return cb({ok:false,error:'Stanza o giocatore non valido.'});if(room.state.phase!=='briefing')return cb({ok:false,error:'Non siete nel briefing.'});room.state.ready[role]=true;if(room.state.ready.pilot&&room.state.ready.copilot)beginPlacement(room);emitRoom(room);cb({ok:true});});
  socket.on('place-die',({code,dieId,slotId,coffeeDelta=0}={},cb=()=>{})=>{const room=findRoom(code),role=room&&roleForSocket(room,socket.id);if(!role)return cb({ok:false,error:'Stanza non valida.'});const s=room.state;if(s.phase!=='placement'||s.ended)return cb({ok:false,error:'Non puoi piazzare dadi ora.'});if(s.reroll||s.specialPending||s.swapPending)return cb({ok:false,error:'Completa prima l’azione speciale in corso.'});if(s.turn!==role)return cb({ok:false,error:'Non è il tuo turno.'});try{placeNormalDie(room,role,dieId,slotId,coffeeDelta);emitRoom(room);cb({ok:true});}catch(e){cb({ok:false,error:e.message});}});
  socket.on('place-special',({code,slotId,coffeeDelta=0}={},cb=()=>{})=>{const room=findRoom(code),role=room&&roleForSocket(room,socket.id);if(!role)return cb({ok:false,error:'Stanza non valida.'});try{placeSpecial(room,role,slotId,coffeeDelta);emitRoom(room);cb({ok:true});}catch(e){cb({ok:false,error:e.message});}});

  socket.on('start-reroll',({code}={},cb=()=>{})=>{const room=findRoom(code),role=room&&roleForSocket(room,socket.id);if(!role)return cb({ok:false,error:'Stanza non valida.'});const s=room.state;if(s.phase!=='placement'||s.reroll||s.specialPending||s.swapPending)return cb({ok:false,error:'Rilancio non disponibile ora.'});if(s.rerollSupply<1)return cb({ok:false,error:'Nessun gettone rilancio.'});s.rerollSupply--;s.rerollSpentPool++;s.reroll={confirmed:{pilot:false,copilot:false}};s.message='Rilancio condiviso: entrambi scegliete i dadi da rilanciare.';emitRoom(room);cb({ok:true});});
  socket.on('confirm-reroll',({code,dieIds=[]}={},cb=()=>{})=>{const room=findRoom(code),role=room&&roleForSocket(room,socket.id);if(!role)return cb({ok:false,error:'Stanza non valida.'});const s=room.state;if(!s.reroll)return cb({ok:false,error:'Nessun rilancio in corso.'});if(s.reroll.confirmed[role])return cb({ok:false,error:'Hai già confermato.'});const ids=new Set(dieIds),p=room.players[role];for(const d of p.dice)if(ids.has(d.id))d.value=rollDie();s.reroll.confirmed[role]=true;if(s.reroll.confirmed.pilot&&s.reroll.confirmed.copilot){s.reroll=null;s.message='Rilancio completato. Riprendete in silenzio.';}emitRoom(room);cb({ok:true});});

  socket.on('use-anticipation',({code,dieId}={},cb=()=>{})=>{const room=findRoom(code),role=room&&roleForSocket(room,socket.id);if(!role)return cb({ok:false,error:'Stanza non valida.'});const s=room.state;if(!hasAbility(s,'anticipation')||role!==s.firstPlayer||s.abilityUsed.anticipation||s.placements[role]>0||s.turn!==role)return cb({ok:false,error:'Anticipazione non disponibile.'});const d=room.players[role].dice.find(x=>x.id===dieId);if(!d)return cb({ok:false,error:'Seleziona un dado.'});d.value=rollDie();s.abilityUsed.anticipation=true;emitRoom(room);cb({ok:true});});
  socket.on('use-adaptation',({code,dieId}={},cb=()=>{})=>{const room=findRoom(code),role=room&&roleForSocket(room,socket.id);if(!role)return cb({ok:false,error:'Stanza non valida.'});const s=room.state;if(!hasAbility(s,'adaptation')||s.abilityUsed.adaptation[role]||s.turn!==role)return cb({ok:false,error:'Adattamento non disponibile.'});const d=room.players[role].dice.find(x=>x.id===dieId);if(!d)return cb({ok:false,error:'Seleziona un dado.'});d.value=7-d.value;s.abilityUsed.adaptation[role]=true;emitRoom(room);cb({ok:true});});
  socket.on('start-swap',({code,dieId}={},cb=()=>{})=>{const room=findRoom(code),role=room&&roleForSocket(room,socket.id);if(!role)return cb({ok:false,error:'Stanza non valida.'});const s=room.state;if(!hasAbility(s,'workingTogether')||s.abilityUsed.workingTogether||s.swapPending||s.specialPending||s.reroll)return cb({ok:false,error:'Collaborazione non disponibile.'});const d=room.players[role].dice.find(x=>x.id===dieId);if(!d)return cb({ok:false,error:'Seleziona un dado.'});s.swapPending={role,dieId};s.message='Collaborazione: l’altro giocatore deve scegliere un dado da scambiare.';emitRoom(room);cb({ok:true});});
  socket.on('finish-swap',({code,dieId}={},cb=()=>{})=>{const room=findRoom(code),role=room&&roleForSocket(room,socket.id);if(!role)return cb({ok:false,error:'Stanza non valida.'});const s=room.state,p=s.swapPending;if(!p||p.role===role)return cb({ok:false,error:'Nessuno scambio da completare.'});const a=room.players[p.role].dice.find(x=>x.id===p.dieId),b=room.players[role].dice.find(x=>x.id===dieId);if(!a||!b)return cb({ok:false,error:'Dado non valido.'});[a.value,b.value]=[b.value,a.value];s.swapPending=null;s.abilityUsed.workingTogether=true;s.message='Valori scambiati. Riprendete il piazzamento.';emitRoom(room);cb({ok:true});});

  socket.on('restart-game',({code}={},cb=()=>{})=>{const room=findRoom(code),role=room&&roleForSocket(room,socket.id);if(!role)return cb({ok:false,error:'Stanza non valida.'});const {scenarioId,abilities}=room.state;clearTimer(room);room.state=initialState(scenarioId,abilities);room.players.pilot.dice=[];room.players.copilot.dice=[];startBriefing(room);emitRoom(room);cb({ok:true});});
  socket.on('disconnect',()=>{for(const room of rooms.values()){let changed=false;for(const role of ['pilot','copilot'])if(room.players[role]?.socketId===socket.id){room.players[role].socketId=null;changed=true;}if(changed)emitRoom(room);}});
});

server.listen(PORT,()=>console.log(`Cockpit Duo v2 listening on ${PORT}`));
