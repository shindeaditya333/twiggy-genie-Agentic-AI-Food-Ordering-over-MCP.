import { EventEmitter } from 'node:events';

class OrderEventBus extends EventEmitter {
  emitOrderUpdate(event) {
    this.emit(`user:${event.userId}`, event);
    this.emit(`order:${event.orderId}`, event);
  }

  onUserOrderUpdate(userId, listener) {
    const channel = `user:${userId}`;
    this.on(channel, listener);
    return () => this.off(channel, listener);
  }

  onOrderUpdate(orderId, listener) {
    const channel = `order:${orderId}`;
    this.on(channel, listener);
    return () => this.off(channel, listener);
  }
}

export const orderEventBus = new OrderEventBus();
orderEventBus.setMaxListeners(200);

