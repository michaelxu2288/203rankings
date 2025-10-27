
// Facemash-Mini — Express + Vercel KV (Upstash Redis)
// Local:  npm i express @upstash/redis && node server.js
// Vercel: uses vercel.json to route all paths to this file

const express = require('express');
const { Redis } = require('@upstash/redis');

const app = express();
const PORT = process.env.PORT || 3000;

app.use(express.json());

// ---- People (edit freely) ----
const people = [
  { id: 1, name: 'Michael Xu' },
  { id: 2, name: 'Sanjit Sriram' },
  { id: 3, name: 'Mattjew Wu' },
  { id: 4, name: 'Deepan Raj' },
  { id: 5, name: 'James Yang' },
  { id: 6, name: 'Pratyush Ashok Anand' },
  { id: 7, name: 'Liam Jose' },
  { id: 8, name: 'Jeffrey C (AE mzwu)' },
  // { id: 12, name : 'Ivan Thomas Abraham' },
  // { id: 11, name : 'Chris Zhang' },
  { id: 9, name : 'Ryan Souka (Aero mzwu)' },
  // { id: 10, name : 'Claire Chen' }
];

// ---- KV (Upstash Redis) ----
const redis = process.env.UPSTASH_REDIS_REST_URL && process.env.UPSTASH_REDIS_REST_TOKEN
  ? new Redis({ url: process.env.UPSTASH_REDIS_REST_URL, token: process.env.UPSTASH_REDIS_REST_TOKEN })
  : null;

// seed ratings one time
async function ensureInit() {
  if (!redis) return;
  try {
    const done = await redis.get('elo:init');
    if (done) return;
    for (const p of people) {
      await redis.hset(`ratings:${p.id}`, { rating: 1000, wins: 0, losses: 0, draws: 0 });
    }
    await redis.set('elo:init', '1');
  } catch (e) {
    console.error('ensureInit failed:', e);
  }
}


async function getStats(id) {
  if (!redis) return { rating: 1000, wins: 0, losses: 0, draws: 0 };
  const h = await redis.hgetall(`ratings:${id}`);
  if (!h) return { rating: 1000, wins: 0, losses: 0, draws: 0 };
  return {
    rating: Number(h.rating ?? 1000),
    wins: Number(h.wins ?? 0),
    losses: Number(h.losses ?? 0),
    draws: Number(h.draws ?? 0),
  };
}
async function setStats(id, s) {
  if (!redis) return;
  await redis.hset(`ratings:${id}`, s);
}
async function boardRows() {
  const rows = await Promise.all(people.map(async p => {
    const s = await getStats(p.id);
    return { id: p.id, name: p.name, rating: s.rating, wins: s.wins, losses: s.losses, draws: s.draws };
  }));
  rows.sort((a,b)=> b.rating - a.rating || a.name.localeCompare(b.name));
  return rows;
}

// ---- Elo helpers ----
const K = 24;
function expected(Ra, Rb){ return 1 / (1 + Math.pow(10, (Rb - Ra) / 400)); }
function pickPair(){
  if (people.length < 2) return null;
  let i = Math.floor(Math.random()*people.length);
  let j = i; while (j===i) j = Math.floor(Math.random()*people.length);
  return [people[i], people[j]];
}

// ---- API ----
app.get('/api/pair', async (_req, res) => {
  await ensureInit();
  const pair = pickPair();
  res.json({ a: pair[0], b: pair[1] });
});

app.post('/api/vote', async (req, res) => {
  await ensureInit();
  const { winnerId, loserId } = req.body || {};
  if (!winnerId || !loserId || winnerId === loserId) return res.status(400).json({ error: 'invalid vote' });

  const w = await getStats(winnerId);
  const l = await getStats(loserId);
  const Ea = expected(w.rating, l.rating);
  const Eb = expected(l.rating, w.rating);
  w.rating = Math.round(w.rating + K * (1 - Ea));
  l.rating = Math.round(l.rating + K * (0 - Eb));
  w.wins++; l.losses++;
  await Promise.all([ setStats(winnerId, w), setStats(loserId, l) ]);
  res.json({ ok:true, ratings:{ [winnerId]: w.rating, [loserId]: l.rating } });
});

app.post('/api/vote-equal', async (req, res) => {
  await ensureInit();
  const { aId, bId } = req.body || {};
  if (!aId || !bId || aId === bId) return res.status(400).json({ error: 'invalid vote' });

  const a = await getStats(aId);
  const b = await getStats(bId);
  const Ea = expected(a.rating, b.rating);
  const Eb = expected(b.rating, a.rating);
  a.rating = Math.round(a.rating + K * (0.5 - Ea));
  b.rating = Math.round(b.rating + K * (0.5 - Eb));
  a.draws++; b.draws++;
  await Promise.all([ setStats(aId, a), setStats(bId, b) ]);
  res.json({ ok:true });
});

app.get('/api/leaderboard', async (_req, res) => {
  await ensureInit();
  res.json({ board: await boardRows() });
});

// ---- Front-end (safe strings; no nested backticks) ----
const html = `<!doctype html>
<html lang="en"><head>
<meta charset="utf-8"/><meta name="viewport" content="width=device-width, initial-scale=1"/>
<title>Rank ECE Majors @ UIUC</title>
<style>
  :root { --bg:#0b1020; --card:#121a33; --muted:#9fb0d0; --accent:#22315a; --pill:#162143; }
  *{box-sizing:border-box} body{margin:0;background:linear-gradient(180deg,#060a18,#0b1020);color:#eaf2ff;font-family:Inter,ui-sans-serif,system-ui,-apple-system,Segoe UI,Roboto,Helvetica,Arial}
  header{text-align:center;padding:28px 16px} h1{margin:0;font-size:40px;font-weight:800} h2{margin:6px 0 0;color:#c2d4ff;font-weight:600;font-size:18px}
  main{max-width:1100px;margin:0 auto;padding:16px;display:flex;gap:16px} .left{flex:1}
  .arena{display:grid;grid-template-columns:1fr 120px 1fr;gap:16px;align-items:stretch}
  .card{background:#121a33;border:1px solid #22315a;border-radius:18px;padding:18px}
  .profile{display:flex;flex-direction:column;align-items:center;gap:10px}
  .pfp{width:140px;height:140px;border-radius:100%;border:1px solid #2b416f;background:#0f1a33;object-fit:cover}
  .name{font-size:20px;font-weight:700} .muted{color:#9fb0d0;font-size:13px}
  .vote,.equal{margin-top:12px;background:#162143;border:1px solid #2e4c84;color:#cfe3ff;padding:10px 14px;border-radius:12px;cursor:pointer}
  .vs{width:64px;height:64px;border-radius:50%;background:#0e1730;border:1px solid #22315a;display:grid;place-items:center;font-weight:800}
  .sidebar{width:360px;background:#121a33;border-left:1px solid #22315a;position:sticky;top:0;height:100vh;padding:16px;overflow:auto}
  .lb-row{display:grid;grid-template-columns:28px 44px 1fr 56px;gap:10px;align-items:center;padding:8px 6px;border:1px solid #22315a;border-radius:12px;margin-bottom:8px}
  .lb-img{width:44px;height:44px;border-radius:10px;object-fit:cover;border:1px solid #2b416f}
  @media (max-width:1100px){ main{flex-direction:column} .sidebar{width:auto;height:auto;position:relative} }
</style>
</head><body>


<header><h1>Rank ECE Majors at UIUC</h1><h2>who's more cracked?</h2></header>
<main>
  <div class="left">
    <div class="arena">
      <section class="card" id="leftCard"></section>
      <div style="display:flex;flex-direction:column;gap:10px;align-items:center;justify-content:center">
        <button class="equal" id="equalBtn">Equal</button>
        <div class="vs">VS</div>
      </div>
      <section class="card" id="rightCard"></section>
    </div>
  </div>
  <aside class="sidebar">
    <h3 style="margin:4px 0 12px">Leaderboard</h3>
    <div class="muted" style="margin-bottom:8px">Sorted by Elo</div>
    <div id="boardList"></div>
  </aside>
</main>
<script>
  var leftCard = document.getElementById('leftCard');
  var rightCard = document.getElementById('rightCard');
  var equalBtn = document.getElementById('equalBtn');
  var boardList = document.getElementById('boardList');
  var lastPair = null;

  // === Mattj-only photo on pair cards (current DOM) ===
  const MATTJ_IMG = "https://i.ibb.co/SD884tTQ/14-BE6-E72-5461-42-C3-A826-56-FB81843-F1-E.jpg";
 // replace with a stable URL (Discord links often expire)
  function isMattj(name) { return (name || '').trim().toLowerCase() === 'mattjew wu'; }
  
  function applyMattjInPair(){
    [leftCard, rightCard].forEach(card => {
      if (!card) return;
      const nameEl = card.querySelector('.name');
      const imgEl  = card.querySelector('.pfp'); // the IMG rendered by profileHTML
      if (nameEl && imgEl && isMattj(nameEl.textContent)) {
        imgEl.src = MATTJ_IMG;
        imgEl.referrerPolicy = 'no-referrer'; // helps with some CDNs
      }
    });
  }
  
  // re-apply whenever either card re-renders
  const obsCfg = { childList: true, subtree: true };
  if (leftCard)  new MutationObserver(applyMattjInPair).observe(leftCard,  obsCfg);
  if (rightCard) new MutationObserver(applyMattjInPair).observe(rightCard, obsCfg);
  



  function avatar(name){
    return 'https://ui-avatars.com/api/?name='+encodeURIComponent(name)+'&background=0D8ABC&color=fff&size=256';
  }
  function profileHTML(p){
    return '' +
      '<div class="profile">' +
        '<img class="pfp" src="'+ avatar(p.name) +'" alt="'+ p.name +'"/>' +
        '<div class="name">'+ p.name +'</div>' +
        '<div class="muted">Click vote below</div>' +
        '<button class="vote" data-id="'+ p.id +'">Vote</button>' +
      '</div>';
  }
  async function loadPair(){
    leftCard.innerHTML = '<div class="muted">Loading…</div>';
    rightCard.innerHTML = '<div class="muted">Loading…</div>';
    applyMattjInPair(); 
    var r = await fetch('/api/pair'); var data = await r.json();
    var a = data.a, b = data.b; lastPair = { aId:a.id, bId:b.id };
    leftCard.innerHTML = profileHTML(a); rightCard.innerHTML = profileHTML(b);
    leftCard.querySelector('.vote').onclick = function(){ vote(a.id, b.id); };
    rightCard.querySelector('.vote').onclick = function(){ vote(b.id, a.id); };
  }
  async function vote(winnerId, loserId){
    await fetch('/api/vote', { method:'POST', headers:{'Content-Type':'application/json'}, body: JSON.stringify({ winnerId, loserId }) });
    await loadPair(); await loadBoard();
  }
  async function voteEqual(){
    if (!lastPair) return;
    await fetch('/api/vote-equal', { method:'POST', headers:{'Content-Type':'application/json'}, body: JSON.stringify({ aId:lastPair.aId, bId:lastPair.bId }) });
    await loadPair(); await loadBoard();
  }
  async function loadBoard(){
    var r = await fetch('/api/leaderboard'); var data = await r.json(); var board = data.board;
    boardList.innerHTML = '';
    for (var i=0;i<board.length;i++){
      var row = board[i];
      var div = document.createElement('div');
      div.className = 'lb-row';
      div.innerHTML =
        '<div>#'+(i+1)+'</div>' +
        '<img class="lb-img" src="'+ avatar(row.name) +'" alt="pfp" />' +
        '<div><div style="font-weight:700">'+ row.name +'</div>' +
        '<div class="muted">W '+ row.wins +' · L '+ row.losses +' · D '+ row.draws +'</div></div>' +
        '<div style="text-align:right;font-weight:700">'+ row.rating +'</div>';
      boardList.appendChild(div);

      // --- only for Mattjew: swap leaderboard image to real pfp
      if (isMattj(row.name)) {
        const img = div.querySelector('.lb-img');
        if (img) img.src = MATTJ_IMG;
      }

      //end only for mattjew
    }
  }
  equalBtn.onclick = voteEqual;
  loadPair(); loadBoard();
</script>
</body></html>`;

app.get('/', (_req, res) => {
  res.setHeader('Content-Type', 'text/html');
  res.send(html);
});

// Local run only; Vercel imports the app:
if (require.main === module) {
  app.listen(PORT, () => console.log(`Facemash-Mini on http://localhost:${PORT}`));
}
module.exports = app;
