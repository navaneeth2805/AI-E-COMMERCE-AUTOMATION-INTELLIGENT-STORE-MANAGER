import test, { after } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
process.env.DATA_DIR = mkdtempSync(join(tmpdir(), 'relay-ai-'));
const { aiIntent, validateIntent, localIntent } = await import('../server/ai.ts');
const { db } = await import('../server/db.ts');
const original = globalThis.fetch;
after(() => { globalThis.fetch = original; db.close(); rmSync(process.env.DATA_DIR!, { recursive: true, force: true }); });
test('provider adapters only select approved read-only operations', async () => {
    process.env.AI_MODEL = 'fixture';
    process.env.AI_API_KEY = 'test-value';
    for (const provider of ['openai', 'anthropic', 'gemini']) {
        process.env.AI_PROVIDER = provider;
        globalThis.fetch = async () => Response.json({ openai: { choices: [{ message: { content: 'sales' } }] }, anthropic: { content: [{ type: 'text', text: 'sales' }] }, gemini: { candidates: [{ content: { parts: [{ text: 'sales' }] } }] } }[provider]);
        assert.equal(await aiIntent('How much did we earn?'), 'sales');
    }
    assert.throws(() => validateIntent('edit orders'));
    assert.equal(localIntent('which stock is low?'), 'inventory');
    globalThis.fetch = async () => new Response(null, { status: 429 });
    await assert.rejects(aiIntent('sales'), /429/);
});
