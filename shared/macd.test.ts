import { test, expect } from 'bun:test';
import { macd, ema } from '../src/lib/indicators';
import { computeEMA, computeMACD } from '../sidecar/quant/technical';

test('chart and scoring agree through MACD zero crossings after warmup', () => {
  const prices = Array.from({ length: 60 }, (_, i) => 100 + 10 * Math.sin(i / 5 + 0.274));
  const chart = macd(prices),
    score = computeMACD(prices);
  expect(score.histogram[59]).toBeCloseTo(-0.103978, 6);
  expect(ema(prices, 26).slice(25)).toEqual(computeEMA(prices, 26).slice(25));
  expect(chart.dif.slice(25)).toEqual(score.macdLine.slice(25));
  expect(chart.dea.slice(33)).toEqual(score.signalLine.slice(33));
  expect(chart.hist[32]).toBeNull();
  expect(chart.hist.slice(33)).toEqual(score.histogram.slice(33).map((v) => 2 * v));
});
