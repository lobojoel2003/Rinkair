import webpush from 'web-push';
import type { Store } from './db/store';

export interface PushMessage {
  title: string;
  body: string;
  /** App path to open when the notification is tapped. */
  url: string;
  /** Notifications with the same tag replace each other. */
  tag: string;
  urgent?: boolean;
}

export type PushSender = (
  subscription: { endpoint: string; keys: { p256dh: string; auth: string } },
  payload: string,
  options: {
    vapidDetails: { subject: string; publicKey: string; privateKey: string };
    TTL: number;
    urgency: 'high' | 'normal';
  },
) => Promise<unknown>;

/** Web Push delivery with VAPID keys generated on first use and kept in the database. */
export class PushService {
  readonly publicKey: string;
  private readonly privateKey: string;

  constructor(
    private readonly store: Store,
    private readonly subject: string,
    private readonly sender: PushSender = (sub, payload, options) =>
      webpush.sendNotification(sub, payload, options),
  ) {
    let pub = store.getSetting('vapid_public_key');
    let priv = store.getSetting('vapid_private_key');
    if (!pub || !priv) {
      const keys = webpush.generateVAPIDKeys();
      pub = keys.publicKey;
      priv = keys.privateKey;
      store.setSetting('vapid_public_key', pub);
      store.setSetting('vapid_private_key', priv);
    }
    this.publicKey = pub;
    this.privateKey = priv;
  }

  /** Sends to every active subscription; drops subscriptions the push service has expired. */
  async broadcast(message: PushMessage): Promise<{ sent: number; failed: number }> {
    const subs = this.store.listPushSubscriptions();
    let sent = 0;
    let failed = 0;
    await Promise.all(
      subs.map(async (s) => {
        try {
          await this.sender(
            { endpoint: s.endpoint, keys: { p256dh: s.p256dh, auth: s.auth } },
            JSON.stringify(message),
            {
              vapidDetails: {
                subject: this.subject,
                publicKey: this.publicKey,
                privateKey: this.privateKey,
              },
              TTL: 60 * 60,
              urgency: message.urgent ? 'high' : 'normal',
            },
          );
          sent++;
        } catch (err) {
          failed++;
          const status = (err as { statusCode?: number }).statusCode;
          if (status === 404 || status === 410) this.store.deletePushSubscription(s.endpoint);
          else console.warn(`[push] delivery failed (${status ?? 'network'})`);
        }
      }),
    );
    return { sent, failed };
  }
}
