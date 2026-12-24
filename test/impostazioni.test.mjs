import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
process.env.RONDINE_DATA = fs.mkdtempSync(path.join(os.tmpdir(), 'rondine-imp-'));   // mai le impostazioni vere
const { settings, saveSettings } = await import('../lib/store.mjs');

test('ogni impostazione della pagina si salva davvero', () => {
  const patch = { bag: 'stiva', hourValue: 15, maxSerpPerMonth: 50, councilMembers: ['munger', 'taleb', 'feynman'], priceSource: 'claude', claudeModel: 'sonnet', claudeGroups: ['kayak', 'lowcost'], groundTransport: true, notify: false };
  saveSettings(patch);
  const s = settings();
  for (const [k, v] of Object.entries(patch)) assert.deepEqual(s[k], v, `${k} non salvata`);
});
