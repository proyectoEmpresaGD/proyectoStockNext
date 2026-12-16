// Test-only adapter. Prevent network/database access; injected fixtures provide responses.
// Node >=22.15 (project target: Node 24).
import { registerHooks } from 'node:module';
const poolUrl = new URL('../../../server/db/pool.js', import.meta.url).href;
const mockUrl = 'data:text/javascript,' + encodeURIComponent(`export default { async query(...args) { const fn = globalThis[Symbol.for('billing.test.query')]; if (!fn) throw new Error('Database access blocked in billing tests'); return fn(...args); } };`);
registerHooks({ resolve(specifier, context, nextResolve) {
    const resolved = nextResolve(specifier, context);
    if (resolved.url === poolUrl) return { url: mockUrl, shortCircuit: true };
    return resolved;
}});
