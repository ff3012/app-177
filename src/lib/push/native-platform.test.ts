import { beforeEach, describe, expect, it, vi } from 'vitest';

const capacitor = vi.hoisted(() => ({ isNativePlatform: vi.fn(), getPlatform: vi.fn() }));
vi.mock('@capacitor/core', () => ({ Capacitor: capacitor }));

import { getNativePushPlatform } from './native-platform';

describe('getNativePushPlatform', () => {
  beforeEach(() => vi.resetAllMocks());

  it('liefert ANDROID und IOS innerhalb der nativen App', () => {
    capacitor.isNativePlatform.mockReturnValue(true);
    capacitor.getPlatform.mockReturnValue('android');
    expect(getNativePushPlatform()).toBe('ANDROID');
    capacitor.getPlatform.mockReturnValue('ios');
    expect(getNativePushPlatform()).toBe('IOS');
  });

  it('liefert null im normalen Browser (Web-Push-Weg) und bei unbekannter Plattform', () => {
    capacitor.isNativePlatform.mockReturnValue(false);
    capacitor.getPlatform.mockReturnValue('web');
    expect(getNativePushPlatform()).toBeNull();
    capacitor.isNativePlatform.mockReturnValue(true);
    capacitor.getPlatform.mockReturnValue('electron');
    expect(getNativePushPlatform()).toBeNull();
  });
});
