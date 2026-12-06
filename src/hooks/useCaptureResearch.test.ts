import { expect, it } from 'vitest';
import { renderHook } from '@testing-library/react';
import { createMockQuantBundle } from '../../shared/test-utils';
import {
  emptyWorkspace,
  queueResearchWrite,
  readWorkspace,
  updateWorkspace,
} from '../lib/research-store';
import { useCaptureResearch } from './useCaptureResearch';

it('persists snapshots and events despite broken legacy news, preserving local read state', async () => {
  const symbol = 'AAPL';
  const old = { title: 'Old', source: 'wire', url: '', date: '', content: '' };
  const previous = {
    symbol,
    capturedAt: 1,
    quant: createMockQuantBundle({ composite: { signal: 'neutral', score: 50 } }),
    news: JSON.parse(JSON.stringify([null, old])),
  };
  const read = {
    symbol,
    id: 'news:AAPL:Old',
    title: 'Old',
    kind: 'news' as const,
    date: '1970-01-01',
    read: true,
  };
  await updateWorkspace(() => ({
    ...emptyWorkspace(),
    snapshots: { AAPL: [previous] },
    events: [read],
  }));
  const next = {
    symbol,
    capturedAt: 2,
    quant: createMockQuantBundle({ composite: { signal: 'bullish', score: 65 } }),
    news: [old, { ...old, title: 'New' }],
  };
  const hook = renderHook(() => useCaptureResearch(next));
  await queueResearchWrite(async () => {});
  hook.unmount();
  const state = await readWorkspace();
  expect(state.snapshots.AAPL).toEqual([previous, next]);
  expect(state.events).toHaveLength(3);
  expect(state.events).toContainEqual(read);
  expect(state.events).toContainEqual({
    id: 'news:AAPL:New',
    symbol,
    title: 'New',
    url: '',
    date: '1970-01-01',
    kind: 'news',
    read: false,
  });
  expect(state.events).toContainEqual({
    id: 'score:AAPL:2',
    symbol,
    title: '50 → 65',
    date: '1970-01-01',
    kind: 'score',
    read: false,
  });
});
