/** DI token for the PR-precompute producer (swap Bull <-> No-op behind it). */
export const PR_QUEUE = 'PR_QUEUE';

/** Name of the BullMQ queue carrying PR-precompute jobs. */
export const PR_QUEUE_NAME = 'pr-compute';

/** One precompute job: recompute all-time PRs for a (user, exercise). */
export interface PrComputeJob {
  userId: string;
  exerciseNameLower: string;
}

/**
 * Producer abstraction. Writes call `enqueue` without knowing whether a real
 * queue exists — under test (or when QUEUE_ENABLED=false) a No-op is bound instead.
 */
export interface PrComputeQueue {
  enqueue(job: PrComputeJob): Promise<void>;
}
