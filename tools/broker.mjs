// A small private relay for local tests: node tools/broker.mjs [port]
import http from 'node:http';
import { Aedes } from 'aedes';
import { createWebSocketStream, WebSocketServer } from 'ws';

const port = Number(process.argv[2] ?? 8899);
const broker = await Aedes.createBroker();
const server = http.createServer();
new WebSocketServer({ server, handleProtocols: () => 'mqtt' }).on('connection', (ws) => broker.handle(createWebSocketStream(ws)));
server.listen(port, '0.0.0.0', () => console.log('relay on', port));
