const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));
const tabs = await (await fetch('http://127.0.0.1:9333/json')).json();
const tab = tabs.find(item => item.type === 'page');
if (!tab) throw new Error('No Edge audit page found');
const socket = new WebSocket(tab.webSocketDebuggerUrl);
await new Promise((resolve, reject) => { socket.addEventListener('open', resolve, { once: true }); socket.addEventListener('error', reject, { once: true }); });
let id = 0;
const pending = new Map();
socket.addEventListener('message', event => { const message = JSON.parse(event.data); if (!message.id || !pending.has(message.id)) return; const task = pending.get(message.id); pending.delete(message.id); message.error ? task.reject(new Error(message.error.message)) : task.resolve(message.result); });
const call = (method, params = {}) => new Promise((resolve, reject) => { const messageId = ++id; pending.set(messageId, { resolve, reject }); socket.send(JSON.stringify({ id: messageId, method, params })); });
await call('Page.enable');
await call('Emulation.setDeviceMetricsOverride', { width: 1440, height: 900, deviceScaleFactor: 1, mobile: false });
await call('Page.navigate', { url: 'http://localhost:5173/login' });
await sleep(1000);
const login = await call('Runtime.evaluate', { awaitPromise: true, returnByValue: true, expression: `(async () => {
  await fetch('http://localhost:8000/sanctum/csrf-cookie', { credentials: 'include' });
  const token = document.cookie.split('; ').find(value => value.startsWith('XSRF-TOKEN='))?.split('=')[1];
  const response = await fetch('http://localhost:8000/api/login', { method: 'POST', credentials: 'include', headers: { 'Content-Type': 'application/json', 'Accept': 'application/json', 'X-XSRF-TOKEN': decodeURIComponent(token ?? '') }, body: JSON.stringify({ email: 'admin@teetime.com', password: 'password123' }) });
  return response.status;
})()` });
if (login.result.value !== 200) throw new Error(`Audit login failed: ${login.result.value}`);
const routes = ['/', '/reservations', '/memberships', '/tournaments', '/shop', '/dashboard', '/profile', '/users', '/clubs'];
const results = [];
for (const route of routes) {
  await call('Page.navigate', { url: `http://localhost:5173${route}` });
  await sleep(route === '/dashboard' ? 6000 : 2500);
  await call('Runtime.evaluate', { expression: 'window.scrollTo(0, Math.min(650, document.documentElement.scrollHeight - innerHeight))' });
  await sleep(500);
  const result = await call('Runtime.evaluate', { returnByValue: true, expression: `(() => { const header = document.querySelector('header'); if (!header) return { route: ${JSON.stringify(route)}, currentUrl: location.pathname, missing: true }; const rect = header.getBoundingClientRect(); const style = getComputedStyle(header); return { route: ${JSON.stringify(route)}, currentUrl: location.pathname, position: style.position, top: Math.round(rect.top), height: Math.round(rect.height), zIndex: style.zIndex, scrollY: Math.round(scrollY) }; })()` });
  results.push(result.result.value);
}
socket.close();
const failures = results.filter(item => item.missing || !['fixed', 'sticky'].includes(item.position) || item.top !== 0 || item.height < 79 || item.height > 81);
console.log(JSON.stringify(results, null, 2));
if (failures.length) throw new Error(`Navbar audit failed: ${JSON.stringify(failures)}`);
