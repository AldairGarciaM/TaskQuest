import { Client } from "pg";

/** The channel the `notification_changed` trigger notifies; the payload is the recipient's user id. */
export const NOTIFICATION_CHANNEL = "notification_changed";

/** First wait before reconnecting after the listening connection drops; doubles up to the max. */
const RETRY_MIN_MS = 1_000;
const RETRY_MAX_MS = 30_000;
/** With nobody subscribed for this long, the connection closes (it reopens on the next subscriber). */
const IDLE_CLOSE_MS = 30_000;

type Callback = () => void;

/**
 * One Postgres connection per server process that LISTENs for notification changes and wakes up
 * the live streams of the affected user, instead of each stream asking the database every few seconds.
 * If the connection fails it retries with backoff; meanwhile `listening` is false and streams fall
 * back to polling. Every subscriber is woken up once when the connection drops (to start polling)
 * and when it's back (to catch what it may have missed).
 */
export class NotificationHub {
  private readonly subscribers = new Map<string, Set<Callback>>();
  private client: Client | null = null;
  private connecting = false;
  private retryMs = RETRY_MIN_MS;
  private retryTimer: ReturnType<typeof setTimeout> | undefined;
  private idleTimer: ReturnType<typeof setTimeout> | undefined;
  private closed = false;

  constructor(private readonly connectionString: string | undefined) {}

  /** True while LISTEN is active, so changes arrive right away. */
  get listening(): boolean {
    return this.client !== null;
  }

  /** Calls `callback` whenever this user's notifications change. Returns the unsubscribe function. */
  subscribe(userId: string, callback: Callback): () => void {
    let callbacks = this.subscribers.get(userId);
    if (!callbacks) this.subscribers.set(userId, (callbacks = new Set()));
    callbacks.add(callback);
    clearTimeout(this.idleTimer);
    this.closed = false;
    void this.connect();

    return () => {
      callbacks.delete(callback);
      if (callbacks.size === 0) this.subscribers.delete(userId);
      if (this.subscribers.size === 0) {
        clearTimeout(this.idleTimer);
        this.idleTimer = setTimeout(() => void this.close(), IDLE_CLOSE_MS);
        this.idleTimer.unref?.();
      }
    };
  }

  /** Closes the connection and stops reconnecting (tests and shutdown). Subscribing again reopens it. */
  async close(): Promise<void> {
    this.closed = true;
    clearTimeout(this.retryTimer);
    clearTimeout(this.idleTimer);
    const client = this.client;
    this.client = null;
    await client?.end().catch(() => {});
  }

  private async connect() {
    if (this.client || this.connecting || this.closed || !this.connectionString) return;
    this.connecting = true;
    clearTimeout(this.retryTimer);

    const client = new Client({ connectionString: this.connectionString });
    // Errors after connecting also end the connection; 'end' handles the cleanup.
    client.on("error", (error) => console.error("notification listener error", error));
    client.on("end", () => {
      if (this.client !== client) return;
      this.client = null;
      this.scheduleReconnect();
      // Streams check now and, seeing `listening` false, switch to polling until it's back.
      this.wakeAll();
    });
    client.on("notification", (message) => {
      if (message.channel !== NOTIFICATION_CHANNEL || !message.payload) return;
      this.wake(this.subscribers.get(message.payload));
    });

    try {
      await client.connect();
      await client.query(`LISTEN ${NOTIFICATION_CHANNEL}`);
    } catch (error) {
      console.error("notification listener could not connect", error);
      this.connecting = false;
      await client.end().catch(() => {});
      this.scheduleReconnect();
      return;
    }

    this.connecting = false;
    if (this.closed || this.subscribers.size === 0) {
      await client.end().catch(() => {});
      return;
    }
    this.client = client;
    this.retryMs = RETRY_MIN_MS;
    // Something may have changed while we weren't listening.
    this.wakeAll();
  }

  private wakeAll() {
    for (const callbacks of [...this.subscribers.values()]) this.wake(callbacks);
  }

  private scheduleReconnect() {
    if (this.closed || this.subscribers.size === 0) return;
    clearTimeout(this.retryTimer);
    this.retryTimer = setTimeout(() => void this.connect(), this.retryMs);
    this.retryTimer.unref?.();
    this.retryMs = Math.min(this.retryMs * 2, RETRY_MAX_MS);
  }

  private wake(callbacks: Set<Callback> | undefined) {
    for (const callback of [...(callbacks ?? [])]) {
      try {
        callback();
      } catch (error) {
        console.error("notification subscriber failed", error);
      }
    }
  }
}

// One hub per process, kept across hot reloads in development.
const globalForHub = globalThis as unknown as { notificationHub?: NotificationHub };

export const notificationHub = globalForHub.notificationHub ?? new NotificationHub(process.env.DATABASE_URL);

if (process.env.NODE_ENV !== "production") globalForHub.notificationHub = notificationHub;
