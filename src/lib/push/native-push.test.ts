import { describe, expect, it, vi } from 'vitest';
import { sendPushToNativeTokens } from './native-push';

const payload = { title: 'T', body: 'B', data: { url: '/news/1' } };
const tokens = [
  { id: 'a1', token: 'android-1', platform: 'ANDROID' as const },
  { id: 'i1', token: 'ios-1', platform: 'IOS' as const },
  { id: 'a2', token: 'android-2', platform: 'ANDROID' as const },
];

describe('sendPushToNativeTokens', () => {
  it('schickt Android-Tokens an FCM und iOS-Tokens an APNs und fasst die Ergebnisse zusammen', async () => {
    const fcm = vi.fn(async () => ({ sent: 1, staleIds: ['a2'] }));
    const apns = vi.fn(async () => ({ sent: 1, staleIds: [] }));
    const result = await sendPushToNativeTokens(tokens, payload, { fcm, apns });

    expect(fcm).toHaveBeenCalledWith(
      [
        { id: 'a1', token: 'android-1' },
        { id: 'a2', token: 'android-2' },
      ],
      payload,
    );
    expect(apns).toHaveBeenCalledWith([{ id: 'i1', token: 'ios-1' }], payload);
    expect(result).toEqual({ sent: 2, staleIds: ['a2'] });
  });

  it('ruft einen Sendeweg ohne Tokens gar nicht erst auf (z. B. APNs ohne iOS-Geräte, auch wenn nicht konfiguriert)', async () => {
    const fcm = vi.fn(async () => ({ sent: 2, staleIds: [] }));
    const apns = vi.fn();
    await sendPushToNativeTokens(tokens.filter((t) => t.platform === 'ANDROID'), payload, { fcm, apns });
    expect(apns).not.toHaveBeenCalled();
  });

  it('verliert bei einem Fehler auf einem Weg nicht die Zustellungen des anderen', async () => {
    const errors = vi.spyOn(console, 'error').mockImplementation(() => {});
    const fcm = vi.fn(async () => {
      throw new Error('FCM nicht konfiguriert');
    });
    const apns = vi.fn(async () => ({ sent: 1, staleIds: ['i1'] }));
    const result = await sendPushToNativeTokens(tokens, payload, { fcm, apns });
    errors.mockRestore();

    expect(result).toEqual({ sent: 1, staleIds: ['i1'] });
  });

  it('liefert ohne Tokens ein leeres Ergebnis', async () => {
    expect(await sendPushToNativeTokens([], payload, { fcm: vi.fn(), apns: vi.fn() })).toEqual({ sent: 0, staleIds: [] });
  });
});
