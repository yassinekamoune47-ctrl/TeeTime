import fs from 'node:fs';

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
for (const [page, path] of [['tournaments', '/tournaments'], ['reservations', '/reservations'], ['shop', '/shop']]) {
  for (const [viewport, width, height, mobile] of [['desktop', 1440, 1000, false], ['mobile', 390, 844, true]]) {
    await call('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile });
    await call('Page.navigate', { url: `http://localhost:5173${path}` });
    await sleep(4500);
    const result = await call('Page.captureScreenshot', { format: 'png', captureBeyondViewport: false });
    fs.writeFileSync(`tmp/${page}-${viewport}.png`, Buffer.from(result.data, 'base64'));
  }
}
socket.close();
console.log('public page screenshots created');
