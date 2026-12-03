#!/usr/bin/env node
// TradePilot — сервер синхронізації. Без залежностей, лише Node.js 18+.
// Запуск:  SYNC_KEY=мійСекретнийКлюч PORT=8787 node sync-server.js
// Дані зберігаються у файлі data.json поруч (або DATA_FILE=/шлях/до/файлу.json).
// Злиття: last-write-wins за полем updatedAt кожного запису.
'use strict';
const http = require('http');
const fs = require('fs');
const path = require('path');

const PORT = Number(process.env.PORT || 8787);
const KEY = process.env.SYNC_KEY;
const FILE = process.env.DATA_FILE || path.join(__dirname, 'data.json');
const STORES = ['outlets', 'goals', 'visits', 'tasks'];

if (!KEY || KEY.length < 8) {
  console.error('Задай SYNC_KEY (мінімум 8 символів): SYNC_KEY=... node sync-server.js');
  process.exit(1);
}

let db = { seq: 0, outlets: {}, goals: {}, visits: {}, tasks: {} };
try { db = JSON.parse(fs.readFileSync(FILE, 'utf8')); } catch { /* новий файл */ }
for (const s of STORES) db[s] = db[s] || {};

let saveTimer = null;
function save() {
  clearTimeout(saveTimer);
  saveTimer = setTimeout(() => {
    const tmp = FILE + '.tmp';
    fs.writeFileSync(tmp, JSON.stringify(db));
    fs.renameSync(tmp, FILE); // атомарна заміна
  }, 300);
}

function cors(res) {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization');
  res.setHeader('Access-Control-Allow-Methods', 'POST, GET, OPTIONS');
}

const server = http.createServer((req, res) => {
  cors(res);
  if (req.method === 'OPTIONS') { res.writeHead(204); return res.end(); }
  if (req.method === 'GET' && req.url === '/health') {
    res.writeHead(200, { 'Content-Type': 'application/json' });
    return res.end(JSON.stringify({ ok: true, seq: db.seq }));
  }
  if (req.method !== 'POST' || req.url !== '/sync') { res.writeHead(404); return res.end(); }
  if ((req.headers.authorization || '') !== 'Bearer ' + KEY) { res.writeHead(401); return res.end('unauthorized'); }
  let body = '';
  req.on('data', (c) => { body += c; if (body.length > 50e6) req.destroy(); });
  req.on('end', () => {
    let msg;
    try { msg = JSON.parse(body); } catch { res.writeHead(400); return res.end('bad json'); }
    const since = Number(msg.since) || 0;
    let accepted = 0;
    for (const s of STORES) {
      for (const rec of (msg.changes && msg.changes[s]) || []) {
        if (!rec || !rec.id) continue;
        const cur = db[s][rec.id];
        if (!cur || (rec.updatedAt || 0) > (cur.r.updatedAt || 0)) {
          db[s][rec.id] = { seq: ++db.seq, r: rec };
          accepted++;
        }
      }
    }
    const out = {};
    for (const s of STORES) out[s] = Object.values(db[s]).filter((x) => x.seq > since).map((x) => x.r);
    if (accepted) save();
    res.writeHead(200, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({ seq: db.seq, accepted, changes: out }));
  });
});

server.listen(PORT, () => console.log(`TradePilot sync на порту ${PORT}, файл ${FILE}`));
