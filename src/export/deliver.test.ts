import { expect, test } from 'vitest';
import { shareFile } from './deliver';

const file = new File(['%PDF'], 'paper.pdf', { type: 'application/pdf' });
const rejecting = (name: string) => ({
  canShare: () => true,
  share: () => Promise.reject(new DOMException('no', name)),
});

test('shares the file itself', async () => {
  const shared: ShareData[] = [];
  const nav = { canShare: () => true, share: async (data: ShareData) => void shared.push(data) };
  expect(await shareFile(file, nav)).toEqual({ status: 'shared' });
  expect(shared).toEqual([{ files: [file] }]);
});

test('closing the share sheet is not an error', async () => {
  expect(await shareFile(file, rejecting('AbortError'))).toEqual({ status: 'cancelled' });
});

test('a blocked share is reported', async () => {
  expect(await shareFile(file, rejecting('NotAllowedError'))).toEqual({ status: 'failed', reason: 'NotAllowedError' });
});

test('browsers without file sharing are reported as unsupported', async () => {
  expect(await shareFile(file, {})).toEqual({ status: 'unsupported' });
  expect(await shareFile(file, { ...rejecting('x'), canShare: () => false })).toEqual({ status: 'unsupported' });
});
