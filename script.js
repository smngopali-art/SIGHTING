'use strict';

const $ = id => document.getElementById(id);
const SUITS = ['♠', '♥', '♦', '♣'];
const RANKS = ['A','2','3','4','5','6','7','8','9','10','J','Q','K'];
const VALUE = {A:1,'2':2,'3':3,'4':4,'5':5,'6':6,'7':7,'8':8,'9':9,'10':10,J:11,Q:12,K:13};

let players = [], deck = [], discardPile = [], indicator = null;
let currentPlayer = 0, round = 1, phase = 'setup', hasDrawn = false;
let selectedIds = [], groups = [], timerId = null, secondsLeft = 30;
let roundScores = [], totalScores = [], roundOver = false, botTimeout = null;

function shuffle(items) {
  const result = [...items];
  for (let i = result.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [result[i], result[j]] = [result[j], result[i]];
  }
  return result;
}
function createDeck() {
  const cards = [];
  for (const suit of SUITS) for (const rank of RANKS) cards.push({id:`${rank}${suit}`,rank,suit,realJoker:false});
  cards.push({id:'REAL_JOKER',rank:'JOKER',suit:'★',realJoker:true});
  return shuffle(cards);
}
function nextRank(rank) { return RANKS[(RANKS.indexOf(rank) + 1) % RANKS.length]; }
function isGameJoker(card) {
  if (!indicator || card.realJoker) return false;
  const next = nextRank(indicator.rank);
  if (card.rank === next) return true;
  if (players.length === 5) {
    const extraRank = next === 'A' ? '2' : 'A';
    return card.rank === extraRank && card.suit === indicator.suit;
  }
  return false;
}
function isWild(card) { return card.realJoker || isGameJoker(card); }
function points(card) {
  if (card.realJoker) return VALUE[indicator.rank];
  if (isGameJoker(card)) return 14;
  return VALUE[card.rank];
}
function cardElement(card, selected=false, grouped=false) {
  const el = document.createElement('div');
  el.className = `playing-card ${card.suit === '♥' || card.suit === '♦' ? 'red' : 'black'}`;
  if (selected) el.classList.add('selected');
  if (grouped) el.classList.add('grouped');
  const rank = card.realJoker ? 'JOKER' : card.rank;
  const suit = card.suit;
  const corner = document.createElement('span'); corner.className='corner'; corner.textContent=`${rank} ${suit}`;
  const center = document.createElement('span'); center.className='suit'; center.textContent=suit;
  const bottom = document.createElement('span'); bottom.className='corner bottom'; bottom.textContent=`${rank} ${suit}`;
  el.append(corner,center,bottom);
  return el;
}
function safeText(value) { return String(value).replace(/[&<>"']/g, ch => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[ch])); }
function setStatus(message) { $('status').textContent = message; }

function buildNameInputs() {
  const count = Number($('playerCount').value);
  $('nameInputs').replaceChildren();
  for (let i=0;i<count;i++) {
    const input=document.createElement('input');
    input.className='name-input'; input.id=`playerName${i}`; input.maxLength=16;
    input.placeholder=i===0?'Your name':`Player ${i+1} (optional)`;
    if(i===0) input.value='You';
    $('nameInputs').append(input);
  }
}
$('playerCount').addEventListener('change',buildNameInputs);
buildNameInputs();
$('startBtn').addEventListener('click',startGame);

function startGame() {
  const count=Number($('playerCount').value);
  players=[];
  for(let i=0;i<count;i++) {
    const value=$(`playerName${i}`).value.trim();
    players.push({name:value || (i===0?'You':`Player ${i+1}`),hand:[],human:i===0});
  }
  totalScores=players.map(()=>0); round=1;
  $('setupScreen').classList.add('hidden'); $('gameScreen').classList.remove('hidden');
  startRound();
}
function startRound() {
  stopTimer(); if(botTimeout) clearTimeout(botTimeout);
  deck=createDeck(); discardPile=[]; indicator=null;
  players.forEach(player=>{player.hand=[];});
  for(let n=0;n<7;n++) for(const player of players) player.hand.push(deck.pop());
  indicator=deck.pop();
  while(indicator.realJoker && deck.length) { deck.unshift(indicator); indicator=deck.pop(); }
  if(indicator.realJoker) { // Defensive fallback; a standard deck always has other cards.
    deck.push(indicator); indicator=deck.pop();
  }
  discardPile.push(deck.pop());
  currentPlayer=0; phase='draw'; hasDrawn=false; selectedIds=[]; groups=[]; roundOver=false;
  roundScores=players.map(()=>0); secondsLeft=30;
  render(); setStatus('Your turn. Draw from the deck or take the top discard.');
}
function render() {
  $('roundLabel').textContent=`ROUND ${round} / 5`;
  $('scoreRound').textContent=`Round ${round}`;
  $('turnLabel').textContent=currentPlayer===0?'Your turn':`${players[currentPlayer].name}'s turn`;
  $('humanName').textContent=players[0]?.name || 'You';
  $('handCount').textContent=`${players[0]?.hand.length || 0} cards`;
  $('deckCount').textContent=`${deck.length} cards`;
  $('discardCount').textContent=`${discardPile.length} cards`;
  $('timer').textContent=secondsLeft;
  $('timerBox').classList.toggle('warning',secondsLeft<=10);
  $('indicatorCard').replaceChildren(cardElement(indicator));
  const next=nextRank(indicator.rank);
  $('jokerInfo').textContent=players.length===5?`All ${next}s + ${next==='A'?'2':'A'}${indicator.suit}`:`All four suits of ${next}`;
  renderDiscardTop(); renderOpponents(); renderHand(); renderGroups(); renderScores();
  const humanTurn=currentPlayer===0 && !roundOver;
  const canDraw=humanTurn && phase==='draw' && !hasDrawn;
  $('drawDeckBtn').disabled=!canDraw || deck.length===0;
  $('drawDeckAction').disabled=!canDraw || deck.length===0;
  $('drawDiscardAction').disabled=!canDraw || discardPile.length===0;
  $('discardPileBtn').disabled=!canDraw || discardPile.length===0;
  $('discardBtn').disabled=!(humanTurn && phase==='discard' && selectedIds.length===1);
  $('group3Btn').disabled=!(humanTurn && phase==='arrange' && selectedIds.length===3);
  $('group4Btn').disabled=!(humanTurn && phase==='arrange' && selectedIds.length===4);
  $('clearGroupsBtn').disabled=groups.length===0;
  $('declareBtn').disabled=!(humanTurn && phase==='arrange');
  $('finishTurnBtn').disabled=!(humanTurn && phase==='arrange');
}
function renderDiscardTop() {
  const button=$('discardPileBtn'); button.replaceChildren();
  const top=discardPile[discardPile.length-1];
  if(top) button.append(cardElement(top)); else button.textContent='—';
}
function renderOpponents() {
  const area=$('opponents'); area.replaceChildren();
  players.slice(1).forEach((player,i)=>{
    const index=i+1, box=document.createElement('div');
    box.className='opponent'+(currentPlayer===index?' active':'');
    const avatar=document.createElement('div'); avatar.className='avatar'; avatar.textContent='👤';
    const name=document.createElement('strong'); name.textContent=player.name;
    const count=document.createElement('small'); count.textContent=`${player.hand.length} cards · ${totalScores[index]||0} pts`;
    box.append(avatar,name,count); area.append(box);
  });
}
function renderHand() {
  const area=$('hand'); area.replaceChildren();
  const grouped=new Set(groups.flatMap(group=>group.ids));
  for(const card of players[0].hand) {
    const el=cardElement(card,selectedIds.includes(card.id),grouped.has(card.id));
    el.addEventListener('click',()=>onHandCard(card.id)); area.append(el);
  }
}
function renderGroups() {
  const area=$('groups'); area.replaceChildren();
  if(!groups.length) { const p=document.createElement('p'); p.className='empty-note'; p.textContent='Your created groups will appear here.'; area.append(p); return; }
  groups.forEach((group,index)=>{
    const box=document.createElement('div'); box.className='group-box';
    const title=document.createElement('div'); title.className='group-title'; title.textContent=`GROUP ${index+1} · ${group.ids.length} CARDS`;
    const cards=document.createElement('div'); cards.className='group-cards';
    group.ids.forEach(id=>{const card=players[0].hand.find(item=>item.id===id); if(card) cards.append(cardElement(card));});
    const remove=document.createElement('button'); remove.className='remove-group'; remove.textContent='Remove group';
    remove.addEventListener('click',()=>{groups.splice(index,1);selectedIds=[];render();setStatus('Group removed. Select those cards again to rearrange.');});
    box.append(title,cards,remove); area.append(box);
  });
}
function renderScores() {
  const area=$('scoreboard'); area.replaceChildren();
  const header=document.createElement('div'); header.className='score-row header';
  ['PLAYER','ROUND','TOTAL'].forEach(value=>{const span=document.createElement('span');span.textContent=value;header.append(span);}); area.append(header);
  players.forEach((player,index)=>{
    const row=document.createElement('div'); row.className='score-row';
    [player.name,String(roundScores[index]||0),String(totalScores[index]||0)].forEach(value=>{const span=document.createElement('span');span.textContent=value;row.append(span);});
    area.append(row);
  });
}

function onHandCard(id) {
  if(currentPlayer!==0 || roundOver) return;
  if(phase==='discard') {
    selectedIds=selectedIds.includes(id)?[]:[id];
    render(); setStatus(selectedIds.length?'One card selected. Tap Discard selected.':'Select one card to discard.');
  } else if(phase==='arrange') {
    if(groups.some(group=>group.ids.includes(id))) {setStatus('Remove its group first if you want to move this card.');return;}
    selectedIds=selectedIds.includes(id)?selectedIds.filter(item=>item!==id):[...selectedIds,id];
    render(); setStatus(`${selectedIds.length} card(s) selected for grouping.`);
  }
}
$('drawDeckBtn').addEventListener('click',()=>drawForHuman('deck'));
$('drawDeckAction').addEventListener('click',()=>drawForHuman('deck'));
$('drawDiscardAction').addEventListener('click',()=>drawForHuman('discard'));
$('discardPileBtn').addEventListener('click',()=>drawForHuman('discard'));
function drawForHuman(source) {
  if(currentPlayer!==0 || phase!=='draw' || hasDrawn || roundOver) return;
  const card=takeCard(source); if(!card) return;
  players[0].hand.push(card); hasDrawn=true; phase='discard'; selectedIds=[]; groups=[];
  startTimer(); render(); setStatus('Select exactly one card and discard it within 30 seconds.');
}
function takeCard(source) {
  if(source==='discard') return discardPile.pop() || null;
  if(deck.length===0) recycleDiscards();
  return deck.pop() || null;
}
function recycleDiscards() {
  if(discardPile.length<=1) return;
  const top=discardPile.pop(); deck=shuffle(discardPile); discardPile=[top];
}
function startTimer() {
  stopTimer(); secondsLeft=30; render();
  timerId=setInterval(()=>{
    secondsLeft--; $('timer').textContent=secondsLeft;
    $('timerBox').classList.toggle('warning',secondsLeft<=10);
    if(secondsLeft<=0) {stopTimer();automaticDiscard();}
  },1000);
}
function stopTimer() {if(timerId!==null){clearInterval(timerId);timerId=null;}}
function automaticDiscard() {
  if(currentPlayer!==0 || phase!=='discard' || !hasDrawn || roundOver) return;
  const hand=players[0].hand;
  const choices=hand.filter(card=>!isWild(card));
  const pool=choices.length?choices:hand;
  const chosen=[...pool].sort((a,b)=>points(b)-points(a))[0];
  selectedIds=[chosen.id]; discardSelected(true);
  setStatus(`Time expired. ${chosen.rank}${chosen.suit} was discarded automatically.`);
}
$('discardBtn').addEventListener('click',()=>discardSelected(false));
function discardSelected(automatic) {
  if(currentPlayer!==0 || phase!=='discard' || !hasDrawn || selectedIds.length!==1 || roundOver) return;
  const index=players[0].hand.findIndex(card=>card.id===selectedIds[0]);
  if(index<0){selectedIds=[];render();setStatus('Please select a card that is still in your hand.');return;}
  const [card]=players[0].hand.splice(index,1); discardPile.push(card);
  stopTimer(); hasDrawn=false; selectedIds=[]; groups=[]; phase='arrange'; render();
  if(!automatic) setStatus('Card discarded. Arrange your cards, declare, or finish your turn.');
  checkHumanCanDeclare();
}
function checkHumanCanDeclare() {
  if(findFullArrangement(players[0].hand)) setStatus('You have a complete 4 + 3 arrangement. Create the groups and declare!');
}

$('group3Btn').addEventListener('click',()=>createGroup(3));
$('group4Btn').addEventListener('click',()=>createGroup(4));
$('clearGroupsBtn').addEventListener('click',()=>{groups=[];selectedIds=[];render();setStatus('Groups cleared. You can arrange your cards again.');});
function createGroup(size) {
  if(phase!=='arrange' || selectedIds.length!==size) return;
  if(groups.some(group=>group.ids.length===size)){setStatus(`You already have a group of ${size}. Remove it first.`);return;}
  const used=new Set(groups.flatMap(group=>group.ids));
  if(selectedIds.some(id=>used.has(id))){setStatus('A selected card is already grouped.');return;}
  const cards=selectedIds.map(id=>players[0].hand.find(card=>card.id===id));
  if(cards.some(card=>!card) || !validGroup(cards)){setStatus('Invalid group. Make a valid same-suit sequence or same-rank set.');return;}
  groups.push({ids:[...selectedIds]}); selectedIds=[]; render(); setStatus(`Valid group of ${size} created.`);
}
function validGroup(cards) {
  const size=cards.length;
  if(size!==3 && size!==4) return false;
  const wild=cards.filter(isWild), natural=cards.filter(card=>!isWild(card));
  if(natural.length===0) return true;
  if(validSet(natural,wild.length,size)) return true;
  if(validSequence(natural,wild.length,size)) return true;
  return false;
}
function validSet(natural,wildCount,total) {
  const rank=natural[0].rank;
  if(!natural.every(card=>card.rank===rank)) return false;
  const suits=new Set(natural.map(card=>card.suit));
  return suits.size===natural.length && natural.length+wildCount===total && total<=4;
}
function validSequence(natural,wildCount,total) {
  const suit=natural[0].suit;
  if(!natural.every(card=>card.suit===suit)) return false;
  const values=natural.map(card=>VALUE[card.rank]);
  if(new Set(values).size!==values.length || natural.length+wildCount!==total) return false;
  // Ace is low only: A-2-3 is valid; Q-K-A is not.
  for(let start=1;start<=14-total;start++) {
    const allowed=new Set(Array.from({length:total},(_,i)=>start+i));
    if(values.every(value=>allowed.has(value))) return true;
  }
  return false;
}
function combinations(items,size) {
  const result=[];
  function walk(start,chosen) {
    if(chosen.length===size){result.push([...chosen]);return;}
    for(let i=start;i<=items.length-(size-chosen.length);i++){chosen.push(items[i]);walk(i+1,chosen);chosen.pop();}
  }
  walk(0,[]);return result;
}
function findFullArrangement(hand) {
  if(hand.length!==7) return null;
  for(const group3 of combinations(hand,3)) {
    const ids=new Set(group3.map(card=>card.id));
    const group4=hand.filter(card=>!ids.has(card.id));
    if(validGroup(group3)&&validGroup(group4)) return [group3,group4];
  }
  return null;
}
function manualArrangementValid() {
  if(groups.length!==2) return false;
  const sizes=groups.map(group=>group.ids.length).sort((a,b)=>a-b);
  if(sizes[0]!==3 || sizes[1]!==4 || players[0].hand.length!==7) return false;
  const ids=groups.flatMap(group=>group.ids), handIds=players[0].hand.map(card=>card.id);
  if(new Set(ids).size!==7 || handIds.some(id=>!ids.includes(id))) return false;
  return groups.every(group=>validGroup(group.ids.map(id=>players[0].hand.find(card=>card.id===id))));
}
$('declareBtn').addEventListener('click',()=>{
  if(phase!=='arrange' || currentPlayer!==0 || roundOver) return;
  if(!manualArrangementValid()){setStatus('To declare, arrange all 7 cards into exactly one valid group of 3 and one valid group of 4.');return;}
  finishRound(0,`${players[0].name} declared a valid 4 + 3 arrangement!`);
});
$('finishTurnBtn').addEventListener('click',()=>{
  if(phase!=='arrange' || currentPlayer!==0 || roundOver) return;
  selectedIds=[];groups=[];advanceTurn();
});
function advanceTurn() {
  stopTimer(); hasDrawn=false; selectedIds=[]; groups=[];
  currentPlayer=(currentPlayer+1)%players.length;
  if(currentPlayer===0){phase='draw';render();setStatus('Your turn. Draw from the deck or take the top discard.');}
  else {phase='bot';render();botTimeout=setTimeout(runBotTurn,650);}
}
function runBotTurn() {
  if(roundOver || currentPlayer===0) return;
  const player=players[currentPlayer];
  let drawn=takeCard(discardPile.length>0 && Math.random()<0.25?'discard':'deck');
  if(!drawn){finishRound(null,'The draw pile is empty. The round ended.');return;}
  player.hand.push(drawn);
  const candidates=player.hand.filter(card=>!isWild(card));
  const pool=candidates.length?candidates:player.hand;
  const discard=[...pool].sort((a,b)=>points(b)-points(a))[0];
  player.hand=player.hand.filter(card=>card.id!==discard.id);discardPile.push(discard);
  const arrangement=findFullArrangement(player.hand);
  if(arrangement){finishRound(currentPlayer,`${player.name} declared a valid 4 + 3 arrangement!`);return;}
  currentPlayer=(currentPlayer+1)%players.length;
  if(currentPlayer===0){phase='draw';render();setStatus('Your turn. Draw from the deck or take the top discard.');}
  else {render();botTimeout=setTimeout(runBotTurn,650);}
}
function penaltyForHand(hand) {
  if(hand.length!==7) return hand.reduce((sum,card)=>sum+points(card),0);
  if(findFullArrangement(hand)) return 0;
  let best=hand.reduce((sum,card)=>sum+points(card),0);
  for(const size of [3,4]) for(const group of combinations(hand,size)) {
    if(validGroup(group)) {
      const ids=new Set(group.map(card=>card.id));
      const left=hand.filter(card=>!ids.has(card.id));
      best=Math.min(best,left.reduce((sum,card)=>sum+points(card),0));
    }
  }
  return best;
}
function finishRound(declarerIndex,message) {
  if(roundOver) return;
  roundOver=true;phase='result';stopTimer();if(botTimeout)clearTimeout(botTimeout);
  players.forEach((player,index)=>{
    roundScores[index]=index===declarerIndex?0:penaltyForHand(player.hand);
    totalScores[index]+=roundScores[index];
  });
  render();$('resultTitle').textContent=`Round ${round} result`;
  $('resultBody').replaceChildren();
  const messageP=document.createElement('p');messageP.textContent=message;$('resultBody').append(messageP);
  players.forEach((player,index)=>{
    const p=document.createElement('p');p.textContent=`${player.name}: ${roundScores[index]} this round · ${totalScores[index]} total`;$('resultBody').append(p);
  });
  $('resultBtn').textContent=round===5?'Final results':'Next round';$('resultModal').classList.remove('hidden');
}
$('resultBtn').addEventListener('click',()=>{
  $('resultModal').classList.add('hidden');
  if(round<5){round++;startRound();}else showFinalResults();
});
function showFinalResults() {
  const ranking=players.map((player,index)=>({name:player.name,total:totalScores[index]})).sort((a,b)=>a.total-b.total);
  $('resultTitle').textContent='🏆 Final results';$('resultBody').replaceChildren();
  ranking.forEach((item,index)=>{const p=document.createElement('p');p.textContent=`${index+1}. ${item.name} — ${item.total} points`; $('resultBody').append(p);});
  const winner=document.createElement('p');winner.textContent=`Winner: ${ranking[0].name}`;$('resultBody').prepend(winner);
  $('resultBtn').textContent='Play again';$('resultBtn').onclick=()=>location.reload();$('resultModal').classList.remove('hidden');
}

$('rulesBtn').addEventListener('click',()=>$('rulesModal').classList.remove('hidden'));
$('closeRules').addEventListener('click',()=>$('rulesModal').classList.add('hidden'));
$('rulesModal').addEventListener('click',event=>{if(event.target===$('rulesModal'))$('rulesModal').classList.add('hidden');});
