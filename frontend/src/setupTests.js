import '@testing-library/jest-dom/vitest';
import { vi } from 'vitest';

// Ensure tests default to deterministic offline preview mode without hitting real sockets
beforeEach(() => {
  globalThis.fetch = vi.fn().mockRejectedValue(new Error('Backend offline in Phase 2 tests'));
});

afterEach(() => {
  vi.restoreAllMocks();
});
