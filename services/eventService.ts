import { Response } from "express";
import { log } from "./logger.ts";

interface SSEConnection {
  id: string;
  res: Response;
}

const SSE_HEARTBEAT_INTERVAL_MS = 30000;

export class EventService {
  private static connections: SSEConnection[] = [];

  static addConnection(id: string, res: Response) {
    res.setHeader('Content-Type', 'text/event-stream');
    res.setHeader('Cache-Control', 'no-cache');
    res.setHeader('Connection', 'keep-alive');
    res.flushHeaders();

    const connection = { id, res };
    this.connections.push(connection);

    log('info', 'SSE', `New client connected: ${id}. Total connections: ${this.connections.length}`);

    // Send initial heartbeat
    this.sendPing(res);

    res.on('close', () => {
      this.connections = this.connections.filter(c => c.res !== res);
      log('info', 'SSE', `Client disconnected: ${id}. Total connections: ${this.connections.length}`);
    });
  }

  static emit(type: string, data: any) {
    const payload = JSON.stringify({ type, data, timestamp: Date.now() });
    const event = `data: ${payload}\n\n`;

    this.connections.forEach(conn => {
      try {
        conn.res.write(event);
      } catch (err) {
        log('error', 'SSE', `Failed to send event to ${conn.id}: ${err}`);
      }
    });
  }

  private static sendPing(res: Response) {
    res.write(': ping\n\n');
  }

  static broadcastHeartbeat() {
    this.connections.forEach(conn => this.sendPing(conn.res));
  }
}

// Global heartbeat every 30s to keep connections alive
setInterval(() => {
  EventService.broadcastHeartbeat();
}, SSE_HEARTBEAT_INTERVAL_MS);
