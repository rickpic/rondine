#!/usr/bin/env node
// Rondine — gli strumenti di Rondine per il tuo Claude (un server MCP su stdin/stdout, scritto a mano).
// Claude Code lo avvia per la chat del sito: ogni chiamata (cerca_viaggio, cerca_ovunque, salva_prezzi…) passa al
// server di Rondine sul Mac, che la esegue e mostra i risultati nella chat. Ascolta solo 127.0.0.1, con un codice
// che il server cambia a ogni avvio.
import readline from 'node:readline';
import { TOOLS } from './agent-tools.mjs';

const URL_ = process.env.RONDINE_URL || 'http://127.0.0.1:8788', TOKEN = process.env.RONDINE_TOKEN || '', CHAT = process.env.RONDINE_CHAT || '';
const send = (m) => process.stdout.write(JSON.stringify(m) + '\n');
const ok = (id, result) => send({ jsonrpc: '2.0', id, result });
const fail = (id, code, message) => send({ jsonrpc: '2.0', id, error: { code, message } });

async function call(name, input) {
  const r = await fetch(`${URL_}/api/strumento`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ token: TOKEN, chat: CHAT, name, input }) });
  const j = await r.json().catch(() => ({ ok: false, error: `risposta non valida (${r.status})` }));
  return j;
}

const rl = readline.createInterface({ input: process.stdin });
rl.on('line', async (line) => {
  let m; try { m = JSON.parse(line); } catch { return; }
  const { id, method, params } = m;
  if (id === undefined) return;   // le notifiche (notifications/initialized…) non vogliono risposta
  try {
    if (method === 'initialize') return ok(id, { protocolVersion: params?.protocolVersion || '2025-06-18', capabilities: { tools: {} }, serverInfo: { name: 'rondine', version: '1.0.0' } });
    if (method === 'ping') return ok(id, {});
    if (method === 'tools/list') return ok(id, { tools: TOOLS.map((t) => ({ name: t.name, description: t.description, inputSchema: t.input_schema })) });
    if (method === 'tools/call') {
      const j = await call(params?.name, params?.arguments || {});
      return ok(id, { content: [{ type: 'text', text: j.ok ? JSON.stringify(j.result) : `Errore: ${j.error}` }], isError: !j.ok });
    }
    return fail(id, -32601, `metodo sconosciuto: ${method}`);
  } catch (e) { fail(id, -32603, e.message); }
});
