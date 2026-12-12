const connectedClients = new Set<MessagePort>();

self.addEventListener('connect', (event: Event) => {
  const msgEvent = event as MessageEvent;
  const port = msgEvent.ports[0];
  if (!port) return;
  connectedClients.add(port);

  port.addEventListener('message', (e: MessageEvent) => {
    broadcast(e.data, port);
  });

  port.addEventListener('close', () => {
    connectedClients.delete(port);
  });

  port.start();
});

function broadcast(message: any, sender?: MessagePort): void {
  connectedClients.forEach((client) => {
    if (client !== sender) {
      client.postMessage(message);
    }
  });
}

self.addEventListener('message', (event: MessageEvent) => {
  if (event.data?.type === 'hmr:update') {
    broadcast(event.data, event.ports[0]);
  }
});

export {};
