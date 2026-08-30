import {
  afterEach,
  beforeEach,
  describe,
  expect,
  it,
} from 'vitest';
import { AdvisorApiKeyStorageKey, readAdvisorApiKey, writeAdvisorApiKey } from './advisorApiKey';

/**
 * Minimal in-memory `Storage` stand-in -- the tests run in the `node` environment, which has no `localStorage`.
 */
const createStorageStub = () => {
  const store = new Map<string, string>();

  return {
    getItem: (key: string) => (store.has(key) ? store.get(key) : null),
    setItem: (key: string, value: string) => void store.set(key, value),
    removeItem: (key: string) => void store.delete(key),
    clear: () => void store.clear(),
    key: (i: number) => [...store.keys()][i] ?? null,
    get length() { return store.size; },
  } as Storage;
};

describe('advisorApiKey', () => {
  beforeEach(() => {
    globalThis.localStorage = createStorageStub();
  });

  afterEach(() => {
    delete (globalThis as { localStorage?: Storage }).localStorage;
  });

  it('round-trips a key', () => {
    writeAdvisorApiKey('sk-ant-api03-abc123');

    expect(readAdvisorApiKey()).toBe('sk-ant-api03-abc123');
  });

  it('trims surrounding whitespace, since pasted keys usually carry some', () => {
    writeAdvisorApiKey('  sk-ant-api03-abc123\n');

    expect(readAdvisorApiKey()).toBe('sk-ant-api03-abc123');
  });

  it('clears the stored key when given an empty value', () => {
    writeAdvisorApiKey('sk-ant-api03-abc123');
    writeAdvisorApiKey('');

    expect(readAdvisorApiKey()).toBeNull();
    expect(localStorage.getItem(AdvisorApiKeyStorageKey)).toBeNull();
  });

  it('clears the stored key when given only whitespace', () => {
    writeAdvisorApiKey('sk-ant-api03-abc123');
    writeAdvisorApiKey('   ');

    expect(readAdvisorApiKey()).toBeNull();
  });

  it('returns null when nothing is stored', () => {
    expect(readAdvisorApiKey()).toBeNull();
  });

  it('survives storage being unavailable entirely', () => {
    delete (globalThis as { localStorage?: Storage }).localStorage;

    expect(readAdvisorApiKey()).toBeNull();
    expect(() => writeAdvisorApiKey('sk-ant-api03-abc123')).not.toThrow();
  });

  it('survives storage that throws (private browsing, blocked site data)', () => {
    globalThis.localStorage = {
      getItem: () => { throw new Error('nope'); },
      setItem: () => { throw new Error('nope'); },
      removeItem: () => { throw new Error('nope'); },
    } as unknown as Storage;

    expect(readAdvisorApiKey()).toBeNull();
    expect(() => writeAdvisorApiKey('sk-ant-api03-abc123')).not.toThrow();
  });
});
