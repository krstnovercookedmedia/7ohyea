import { describe, it, expect, vi, afterEach } from 'vitest';
import { canRecordRemotely, flushReports, reportError } from './report';

// Regression for the CI failure where every test passed and the job still
// exited 1: `EnvironmentTeardownError: Closing rpc while "onUserConsoleLog" was
// pending`, raised from checkout.test.ts. priceOrder's flat-rate fallback fires
// `void reportError('shipping.flat', ...)`; with no credentials the service
// client pointed at placeholder.supabase.co, so each report was a real network
// request that outlived its test and logged its failure during worker teardown.

const CREDS = {
  NEXT_PUBLIC_SUPABASE_URL: 'https://example.supabase.co',
  SUPABASE_SERVICE_ROLE_KEY: 'service-role-key',
};

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe('canRecordRemotely', () => {
  it('is on only with BOTH credentials, outside a test runner', () => {
    expect(canRecordRemotely({ ...CREDS, NODE_ENV: 'production' })).toBe(true);
  });

  it('is off without credentials, so no request goes to the placeholder host', () => {
    expect(canRecordRemotely({ NODE_ENV: 'production' })).toBe(false);
    expect(canRecordRemotely({ NODE_ENV: 'production', SUPABASE_SERVICE_ROLE_KEY: 'k' })).toBe(false);
    expect(canRecordRemotely({ NODE_ENV: 'production', NEXT_PUBLIC_SUPABASE_URL: CREDS.NEXT_PUBLIC_SUPABASE_URL })).toBe(false);
  });

  it('is off under a test runner even when real credentials are exported', () => {
    expect(canRecordRemotely({ ...CREDS, VITEST: 'true' })).toBe(false);
    expect(canRecordRemotely({ ...CREDS, NODE_ENV: 'test' })).toBe(false);
  });

  it('defaults to process.env, which is a test environment here', () => {
    expect(canRecordRemotely()).toBe(false);
  });
});

describe('reportError under test', () => {
  it('makes no network request, even with credentials and a stubbed fetch', async () => {
    // A stubbed fetch is the case that produced
    // "Cannot read properties of undefined (reading 'get')": supabase-js used
    // the test's fake Response, which has no headers.
    const fetchSpy = vi.fn(async () => ({ ok: true, status: 200, json: async () => ({}) }));
    vi.stubGlobal('fetch', fetchSpy);
    vi.stubEnv('NEXT_PUBLIC_SUPABASE_URL', CREDS.NEXT_PUBLIC_SUPABASE_URL);
    vi.stubEnv('SUPABASE_SERVICE_ROLE_KEY', CREDS.SUPABASE_SERVICE_ROLE_KEY);
    const log = vi.spyOn(console, 'error').mockImplementation(() => {});
    try {
      await expect(reportError('test.scope', new Error('boom'))).resolves.toBeUndefined();
      await flushReports();
      expect(fetchSpy).not.toHaveBeenCalled();
      // Only the synchronous console line, never the late "[report] could not
      // record" one that landed during teardown.
      expect(log).toHaveBeenCalledTimes(1);
      expect(String(log.mock.calls[0][0])).toBe('[test.scope] boom');
    } finally {
      vi.unstubAllEnvs();
    }
  });

  it('a fire-and-forget report has settled by the time flushReports resolves', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    let settled = false;
    void reportError('test.void', 'x').then(() => { settled = true; });
    await flushReports();
    // One more microtask for the .then above.
    await Promise.resolve();
    expect(settled).toBe(true);
  });

  it('never rejects, whatever it is given', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    const circular: Record<string, unknown> = {};
    circular.self = circular;
    await expect(reportError('test.odd', circular, { detail: circular })).resolves.toBeUndefined();
    await expect(reportError('test.odd', undefined)).resolves.toBeUndefined();
  });
});
