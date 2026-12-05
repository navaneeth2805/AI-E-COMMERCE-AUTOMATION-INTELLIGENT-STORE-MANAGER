import { request, type Server } from 'node:http';
import { randomUUID } from 'node:crypto';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
/** Route the actual HTTP server over a local pipe for network-isolated test runners. */
export async function transport(server: Server) {
    const pipe = process.platform === 'win32' ? '\\\\.\\pipe\\relay-' + randomUUID() : join(tmpdir(), 'relay-' + randomUUID() + '.sock');
    await new Promise<void>((ok, fail) => { server.once('error', fail); server.listen(pipe, ok); });
    return (path: string, method = 'GET', headers: Record<string, string> = {}, body?: string | Buffer) => new Promise<{
        status: number;
        headers: Headers;
        body: Buffer;
        json: () => Promise<any>;
    }>((ok, fail) => {
        const req = request({ socketPath: pipe, path, method, headers: { host: 'relay.test', ...headers, ...(body !== undefined ? { 'content-length': Buffer.byteLength(body) } : {}) } }, res => { const chunks: Buffer[] = []; res.on('data', b => chunks.push(b)); res.on('error', fail); res.on('end', () => { const bytes = Buffer.concat(chunks); const h = new Headers(); for (const [k, v] of Object.entries(res.headers)) {
            if (Array.isArray(v))
                v.forEach(a => h.append(k, a));
            else if (v !== undefined)
                h.set(k, v);
        } ok({ status: res.statusCode!, headers: h, body: bytes, json: async () => JSON.parse(bytes.toString()) }); }); });
        req.on('error', fail);
        req.end(body);
    });
}
