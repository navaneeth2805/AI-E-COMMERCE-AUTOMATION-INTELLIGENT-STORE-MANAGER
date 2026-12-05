import { check, HttpError, type Row } from './db.ts';
const tools = ['inventory', 'products', 'customers', 'sales', 'orders', 'unknown'] as const;
type Intent = typeof tools[number];
export function localIntent(q: string): Intent {
    if (/stock|reorder|inventory/.test(q))
        return 'inventory';
    if (/top product|best.sell|popular/.test(q))
        return 'products';
    if (/customer/.test(q))
        return 'customers';
    if (/sales|revenue|report|summary/.test(q))
        return 'sales';
    if (/order|attention/.test(q))
        return 'orders';
    return 'unknown';
}
export function aiInfo() { const provider = process.env.AI_PROVIDER || ''; return { provider: ['openai', 'anthropic', 'gemini'].includes(provider) && process.env.AI_MODEL && process.env.AI_API_KEY ? provider : null }; }
export function validateIntent(text: unknown): Intent { check(typeof text === 'string', 'Invalid AI response', 502); const result = text.trim().toLowerCase(); check((tools as readonly string[]).includes(result), 'AI returned an unsupported lookup', 502); return result as Intent; }
export async function aiIntent(question: string): Promise<Intent> {
    const { provider } = aiInfo();
    check(provider, 'Configure the AI provider, model and server key first', 409);
    const model = process.env.AI_MODEL!, key = process.env.AI_API_KEY!;
    const system = 'Select ONE read-only store lookup for the question. Output exactly one of: inventory, products, customers, sales, orders, unknown. Inventory covers stock and reorder. Products is the best seller ranking. Customers is lifetime value. Sales is revenue, trends or reports. Orders is pending payments. For other questions select unknown.';
    let url: string, payload: Row, headers: Record<string, string> = {};
    if (provider === 'openai') {
        url = 'https://api.openai.com/v1/chat/completions';
        headers.Authorization = 'Bearer ' + key;
        payload = { model, messages: [{ role: 'system', content: system }, { role: 'user', content: question }], max_completion_tokens: 128 };
    }
    else if (provider === 'anthropic') {
        url = 'https://api.anthropic.com/v1/messages';
        headers = { 'x-api-key': key, 'anthropic-version': '2023-06-01' };
        payload = { model, system, max_tokens: 64, messages: [{ role: 'user', content: question }] };
    }
    else {
        url = 'https://generativelanguage.googleapis.com/v1beta/models/' + encodeURIComponent(model) + ':generateContent';
        headers['x-goog-api-key'] = key;
        payload = { systemInstruction: { parts: [{ text: system }] }, contents: [{ role: 'user', parts: [{ text: question }] }], generationConfig: { maxOutputTokens: 128 } };
    }
    let r: Response;
    try {
        r = await fetch(url, { method: 'POST', headers: { ...headers, 'Content-Type': 'application/json' }, body: JSON.stringify(payload), signal: AbortSignal.timeout(20000), redirect: 'error' });
    }
    catch {
        throw new HttpError(502, 'AI provider unreachable. Try local lookup.');
    }
    check(r.ok, 'AI provider returned HTTP ' + r.status + '. Check model access or use local lookup.', 502);
    let data;
    try {
        data = await r.json();
    }
    catch {
        throw new HttpError(502, 'Invalid AI provider response');
    }
    return validateIntent(provider === 'openai' ? data.choices?.[0]?.message?.content : provider === 'anthropic' ? data.content?.find((p: Row) => p.type === 'text')?.text : data.candidates?.[0]?.content?.parts?.filter((p: Row) => !p.thought)?.map((p: Row) => p.text).join(''));
}
