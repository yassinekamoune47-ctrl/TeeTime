import fs from 'node:fs';

const sleep = (ms) => new Promise(resolve => setTimeout(resolve, ms));
const tabs = await (await fetch('http://127.0.0.1:9333/json')).json();
const tab = tabs.find(item => item.type === 'page');
if (!tab) throw new Error('No browser page found');

const socket = new WebSocket(tab.webSocketDebuggerUrl);
await new Promise((resolve, reject) => {
  socket.addEventListener('open', resolve, { once: true });
  socket.addEventListener('error', reject, { once: true });
});

let id = 0;
const pending = new Map();
socket.addEventListener('message', event => {
  const message = JSON.parse(event.data);
  if (!message.id || !pending.has(message.id)) return;
  const { resolve, reject } = pending.get(message.id);
  pending.delete(message.id);
  message.error ? reject(new Error(message.error.message)) : resolve(message.result);
});
const call = (method, params = {}) => new Promise((resolve, reject) => {
  const messageId = ++id;
  pending.set(messageId, { resolve, reject });
  socket.send(JSON.stringify({ id: messageId, method, params }));
});

await call('Page.enable');
await call('Runtime.enable');
await call('Page.navigate', { url: 'http://localhost:5173/login' });
await sleep(2500);
const login = await call('Runtime.evaluate', {
  awaitPromise: true,
  returnByValue: true,
  expression: `(async () => {
    await fetch('http://localhost:8000/sanctum/csrf-cookie', { credentials: 'include' });
    const token = document.cookie.split('; ').find(value => value.startsWith('XSRF-TOKEN='))?.split('=')[1];
    const response = await fetch('http://localhost:8000/api/login', {
      method: 'POST', credentials: 'include',
      headers: { 'Content-Type': 'application/json', 'Accept': 'application/json', 'X-XSRF-TOKEN': decodeURIComponent(token ?? '') },
      body: JSON.stringify({ email: 'admin@teetime.com', password: 'password123' })
    });
    return { status: response.status, body: await response.text() };
  })()`
});
if (login.result.value?.status && login.result.value.status !== 200) throw new Error(`Login failed: ${JSON.stringify(login.result.value)}`);

const viewports = [
  ['desktop', 1440, 1000, false],
  ['tablet', 900, 1100, false],
  ['mobile', 390, 844, true],
];
for (const [name, width, height, mobile] of viewports) {
  await call('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile });
  await call('Page.navigate', { url: 'http://localhost:5173/dashboard' });
  await sleep(4500);
  const result = await call('Page.captureScreenshot', { format: 'png', captureBeyondViewport: false });
  fs.writeFileSync(`tmp/dashboard-${name}.png`, Buffer.from(result.data, 'base64'));
}

socket.close();
console.log('dashboard screenshots created');
