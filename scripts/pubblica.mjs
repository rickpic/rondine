// Rondine — pubblica online i dati di studio: prende gli ultimi da GitHub (la raccolta delle 7:01),
// poi salva e spinge docs/data. Il sito online li usa dopo un paio di minuti.
import { execFileSync } from 'node:child_process';
const git = (...a) => execFileSync('git', a, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim();
git('add', 'docs/data');
const changed = git('diff', '--cached', '--name-only');
if (!changed) { console.log('Niente di nuovo da pubblicare.'); process.exit(0); }
const n = changed.split('\n').length, d = new Date().toISOString().slice(0, 10);
git('commit', '-q', '-m', `Prezzi studiati del ${d}`, '-m', 'Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>');
try { git('pull', '-q', '--rebase', '--autostash'); } catch (e) { console.log('Conflitto con la raccolta di GitHub: risolvilo prima di pubblicare.\n' + (e.stderr || e.message)); process.exit(1); }
git('push', '-q');
console.log(`Pubblicato: ${n} file di dati. Il sito online si aggiorna tra un paio di minuti.`);
