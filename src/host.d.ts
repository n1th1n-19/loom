/** What claude.ai adds to a page it hosts. Absent everywhere else. */
interface ClaudeHost {
  use?(name: 'downloads'): Promise<{ save(file: { filename: string; data: Blob }): Promise<unknown> } | null>;
  hot?: {
    data?: unknown;
    ready?(start: (state: unknown) => void): void;
    snapshot(state: () => unknown): void;
  };
}

interface Window {
  claude?: ClaudeHost;
  webkitAudioContext?: typeof AudioContext;
}
