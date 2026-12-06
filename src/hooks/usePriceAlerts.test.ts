import { describe, it, expect, vi, beforeEach } from 'vitest';
import { renderHook, act, waitFor } from '@testing-library/react';
import { usePriceAlerts } from './usePriceAlerts';
import { queueResearchWrite } from '../lib/research-store';

const staged = new Map<string, unknown>();
const saved = new Map<string, unknown>();
vi.mock('../lib/store', () => ({
  getStore: async () => ({
    get: (key: string) => structuredClone(saved.get(key)),
    set: (key: string, value: unknown) => staged.set(key, structuredClone(value)),
    save: () => staged.forEach((value, key) => saved.set(key, value)),
  }),
}));

beforeEach(async () => {
  await queueResearchWrite(async () => {});
  staged.clear();
  saved.clear();
});

describe('usePriceAlerts', () => {
  it('starts with empty alerts', () => {
    const { result } = renderHook(() => usePriceAlerts());
    expect(result.current.alerts).toEqual({});
  });

  it('setAlert adds a new alert', async () => {
    const { result } = renderHook(() => usePriceAlerts());
    act(() => result.current.setAlert('AAPL', 200, 150));
    expect(result.current.alerts.AAPL).toEqual({
      symbol: 'AAPL',
      upperLimit: 200,
      lowerLimit: 150,
      enabled: true,
    });
  });

  it('removeAlert removes an alert', async () => {
    const { result } = renderHook(() => usePriceAlerts());
    act(() => result.current.setAlert('AAPL', 200));
    expect(result.current.alerts.AAPL).toBeDefined();
    act(() => result.current.removeAlert('AAPL'));
    expect(result.current.alerts.AAPL).toBeUndefined();
  });

  it('toggleAlert flips enabled state', () => {
    const { result } = renderHook(() => usePriceAlerts());
    act(() => result.current.setAlert('TSLA', 300));
    expect(result.current.alerts.TSLA.enabled).toBe(true);
    act(() => result.current.toggleAlert('TSLA'));
    expect(result.current.alerts.TSLA.enabled).toBe(false);
    act(() => result.current.toggleAlert('TSLA'));
    expect(result.current.alerts.TSLA.enabled).toBe(true);
  });
});

it('reloads added, disabled and removed alerts from saved preferences', async () => {
  const keep = { symbol: 'MSFT', upperLimit: 400, enabled: true };
  saved.set('price_alerts', { MSFT: keep });
  async function mount() {
    const hook = renderHook(() => usePriceAlerts());
    // A retained alert distinguishes completed hydration from the initial empty state.
    await waitFor(() => expect(hook.result.current.alerts.MSFT).toEqual(keep));
    return hook;
  }
  let hook = await mount();
  async function reload() {
    await queueResearchWrite(async () => {});
    hook.unmount();
    hook = await mount();
    return hook.result.current.alerts;
  }
  const added = { symbol: 'AAPL', upperLimit: 200, lowerLimit: 150, enabled: true };
  act(() => hook.result.current.setAlert('AAPL', 200, 150));
  expect(await reload()).toEqual({ MSFT: keep, AAPL: added });
  act(() => hook.result.current.toggleAlert('AAPL'));
  expect(await reload()).toEqual({ MSFT: keep, AAPL: { ...added, enabled: false } });
  act(() => hook.result.current.removeAlert('AAPL'));
  expect(await reload()).toEqual({ MSFT: keep });
});
