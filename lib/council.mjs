// Rondine — il consiglio.
// Usa la skill council installata (i file ~/.claude/agents/council-*.md) con il suo protocollo rapido:
//   giro 1: ogni membro, da solo, analizza il problema in meno di 200 parole;
//   giro 2: ognuno legge le analisi degli altri (anonime, Membro A, B, C), deve dire con chi non è d'accordo
//           e chiude con una posizione di 75 parole e la riga STANCE | CONFIDENCE | DEALBREAKER;
//   conteggio: il membro del dominio (Munger, economia) pesa 1,5; la fiducia alta vale 1, media 0,75, bassa 0,5;
//           c'è consenso se una posizione ha almeno i due terzi del peso;
//   presidente: scrive il verdetto rapido.
// Le posizioni possibili sono le soluzioni trovate dal motore più "aspetta": il consiglio sceglie, non inventa voli.
'use strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import Anthropic from '@anthropic-ai/sdk';
import { anthropic, aiStatus } from './agent.mjs';
import * as claudeWeb from './providers/claude-web.mjs';
import { settings, log } from './store.mjs';

const DIR = process.env.RONDINE_COUNCIL_DIR || path.join(os.homedir(), '.claude', 'agents');
const MODELS = { sonnet: 'claude-sonnet-5-5', opus: 'claude-opus-5-5', haiku: 'claude-haiku-5-5' };
const BETAS = ['server-side-fallback-2026-07-01'];
const DOMAIN_SEAT = 'munger';
const CONF = { high: 1, med: .75, low: .5 };

export function available() {
  try { return fs.readdirSync(DIR).filter((f) => /^council-[a-z-]+\.md$/.test(f)).map((f) => f.slice(8, -3)); } catch { return []; }
}
function member(name) {
  const file = path.join(DIR, `council-${name}.md`); if (!fs.existsSync(file)) return null;
  const src = fs.readFileSync(file, 'utf8'), fm = src.match(/^---\n([\s\S]*?)\n---/)?.[1] || '';
  const model = MODELS[fm.match(/^model:\s*(\w+)/m)?.[1]] || MODELS.sonnet;
  const figure = fm.match(/figure:\s*(.+)/)?.[1]?.trim() || name, domain = fm.match(/domain:\s*"?([^"\n]+)/)?.[1]?.trim() || '';
  const sections = {}; let cur = null;
  for (const line of src.slice(src.indexOf('\n---', 3) + 4).split('\n')) { const h = line.match(/^## (.+)/); if (h) { cur = h[1]; sections[cur] = []; } else if (cur) sections[cur].push(line); }
  const pick = (re) => Object.entries(sections).filter(([k]) => re.test(k)).map(([k, v]) => `## ${k}\n${v.join('\n').trim()}`).join('\n\n');
  const persona = [pick(/^Identity/), pick(/^Grounding Protocol/), pick(/^Analytical Method/), pick(/^When Deliberating/)].filter(Boolean).join('\n\n');
  return { name, figure, domain, model, persona };
}

async function ask(model, system, user, effort = 'medium') {
  if ((await aiStatus()).via === 'claude') return claudeWeb.ask({ system, prompt: user, model });   // senza la Messages API: il tuo Claude
  const stream = anthropic().beta.messages.stream({ model, max_tokens: 16000, betas: BETAS, fallbacks: 'default', thinking: { type: 'adaptive' }, output_config: { effort }, system, messages: [{ role: 'user', content: user }] });
  const m = await stream.finalMessage();
  if (m.stop_reason === 'refusal') throw new Error('richiesta rifiutata');
  return m.content.filter((b) => b.type === 'text').map((b) => b.text).join('').trim();
}
const STANCE_RE = /STANCE:\s*([\w-]+)\s*\|\s*CONFIDENCE:\s*(high|med|low)\s*\|\s*DEALBREAKER:\s*(yes|no)/i;

// problem: testo del dilemma; options: [{label, text}] tra cui scegliere
export async function deliberate({ problem, options }, emit) {
  const st = await aiStatus(); if (!st.ok) { emit({ t: 'errore', msg: `Claude non è collegato (${st.why}).` }); return; }
  const names = (settings().councilMembers || []).filter((n) => available().includes(n));
  const members = (names.length >= 3 ? names : ['munger', 'taleb', 'kahneman']).map(member).filter(Boolean).slice(0, 5);
  if (members.length < 3) { emit({ t: 'errore', msg: 'Non trovo i file della skill council (~/.claude/agents/council-*.md): servono almeno tre membri.' }); return; }
  const labels = options.map((o) => o.label), optText = options.map((o) => `- ${o.label}: ${o.text}`).join('\n');
  const frame = `Il problema, deciso da una persona che vive a Roma e vuole viaggiare spendendo poco senza correre rischi stupidi:\n\n${problem}\n\nLe opzioni (i prezzi vengono dal motore di ricerca: non inventarne altri):\n${optText}\n\nRispondi in italiano.`;
  emit({ t: 'membri', members: members.map((m) => ({ name: m.name, figure: m.figure, domain: m.domain, model: m.model })) });

  // giro 1
  const r1 = await Promise.all(members.map(async (m) => {
    emit({ t: 'pensa', member: m.name, round: 1 });
    try {
      const text = await ask(m.model, m.persona, `${frame}\n\nGIRO 1, analisi indipendente. Prima riga: riformula il problema in una frase. Poi, in meno di 200 parole: ### Domanda essenziale, ### Analisi (con il tuo metodo), ### Verdetto (quale opzione), ### Fiducia (alta, media o bassa).`);
      emit({ t: 'giro1', member: m.name, text }); return text;
    } catch (e) { emit({ t: 'giro1', member: m.name, text: `(non ha risposto: ${e.message})`, failed: true }); return null; }
  }));
  // giro 2, anonimo
  const letters = 'ABCDE';
  const r2 = await Promise.all(members.map(async (m, i) => {
    const others = r1.map((t, j) => (j !== i && t ? `### Membro ${letters[j]}\n${t}` : null)).filter(Boolean).join('\n\n');
    emit({ t: 'pensa', member: m.name, round: 2 });
    try {
      const text = await ask(m.model, m.persona, `${frame}\n\nLa tua analisi del giro 1:\n${r1[i] || '(nessuna)'}\n\nLe analisi degli altri membri, anonime:\n${others}\n\nGIRO 2. Regola contro il conformismo: non cambiare posizione solo perché gli altri sono d'accordo tra loro; cambiala solo davanti a un argomento nuovo, e dì quale. Devi nominare almeno un punto su cui non sei d'accordo con un membro (per lettera). Poi la tua posizione finale in meno di 75 parole. L'ultima riga deve essere esattamente:\nSTANCE: <una di ${labels.join(', ')}> | CONFIDENCE: high|med|low | DEALBREAKER: yes|no\n(DEALBREAKER yes se per te l'opzione opposta sarebbe un errore grave.)`);
      const mm = text.match(STANCE_RE); const stance = mm && labels.includes(mm[1]) ? { label: mm[1], conf: mm[2].toLowerCase(), deal: mm[3].toLowerCase() === 'yes' } : null;
      emit({ t: 'giro2', member: m.name, text, stance }); return { text, stance };
    } catch (e) { emit({ t: 'giro2', member: m.name, text: `(non ha risposto: ${e.message})`, failed: true }); return { text: null, stance: null }; }
  }));
  // conteggio
  const votes = {}; let base = 0;
  members.forEach((m, i) => { const w = m.name === DOMAIN_SEAT ? 1.5 : 1; base += w; const s = r2[i].stance; if (s) votes[s.label] = (votes[s.label] || 0) + w * CONF[s.conf]; });
  const ranked = Object.entries(votes).sort((a, b) => b[1] - a[1]), top = ranked[0];
  const consensus = !!top && top[1] >= base * 2 / 3;
  const tally = { votes, base, consensus, winner: top?.[0] || null, dealbreakers: members.filter((m, i) => r2[i].stance?.deal).map((m) => ({ member: m.name, label: r2[i].stance.label })) };
  emit({ t: 'conteggio', tally });
  // presidente
  emit({ t: 'pensa', member: 'presidente', round: 3 });
  const transcript = members.map((m, i) => `## ${m.figure}${m.name === DOMAIN_SEAT ? ' (seggio del dominio, peso 1,5)' : ''}\n### Giro 1\n${r1[i] || '-'}\n### Giro 2\n${r2[i].text || '-'}`).join('\n\n');
  try {
    const verdict = await ask(MODELS.opus, 'Sei il presidente di un consiglio di pensatori. Sintetizzi, non aggiungi opinioni tue né prezzi nuovi. Scrivi in italiano semplice, per una persona che deve decidere oggi.', `${frame}\n\nLa deliberazione:\n${transcript}\n\nIl conteggio dei voti (peso × fiducia): ${JSON.stringify(votes)} su un totale di ${base}. ${consensus ? `Consenso su ${top[0]}.` : 'Nessun consenso: riporta la divisione.'}\n\nScrivi il verdetto rapido con queste sezioni, brevi:\n**Problema**\n**Consiglio** (chi c'era)\n**Azione consigliata**\n**Quando cambiare idea** (2-3 segnali concreti)\n**Il prossimo passo concreto**\n**Posizioni** (una riga per membro)\n**Consenso**\n**Il disaccordo che conta**`, 'medium');
    emit({ t: 'verdetto', text: verdict, tally });
  } catch (e) { log('consiglio presidente', e.message); emit({ t: 'errore', msg: e instanceof Anthropic.APIError ? `Il presidente non ha risposto: ${e.message}` : e.message }); }
  emit({ t: 'fine' });
}
