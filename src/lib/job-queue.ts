import { randomUUID } from "node:crypto";
import type { StageId } from "@/schemas/common";
import { STAGE_LABELS } from "@/schemas/common";

export type JobStatus = "queued" | "running" | "completed" | "failed" | "cancelled";

export interface JobProgress {
  /** Stages planned for this job, in order. */
  stages: StageId[];
  completed: StageId[];
  current: StageId | null;
  /** completed / planned. Derived only from real stage completion. */
  fraction: number;
  label: string;
  notes: string[];
}

export interface JobSnapshot {
  id: string;
  status: JobStatus;
  progress: JobProgress;
  error?: string;
  result?: unknown;
}

export interface JobContext {
  signal: AbortSignal;
  /** Mark a stage as started. */
  begin(stage: StageId): void;
  /** Mark the current stage finished. */
  done(stage: StageId): void;
  note(message: string): void;
}

export type JobRunner<T> = (ctx: JobContext) => Promise<T>;

interface JobInternal {
  snap: JobSnapshot;
  controller: AbortController;
  runner: JobRunner<unknown>;
  settled: Promise<void>;
  resolveSettled: () => void;
}

/** In-process queue with concurrency 1: one analysis at a time, to stay friendly to 8 GB machines. */
export class JobQueue {
  private jobs = new Map<string, JobInternal>();
  private pending: string[] = [];
  private running = false;
  private listeners = new Set<(s: JobSnapshot) => void>();

  subscribe(fn: (s: JobSnapshot) => void): () => void {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  }

  private emit(job: JobInternal) {
    for (const l of this.listeners) l(structuredClone(job.snap));
  }

  enqueue<T>(stages: StageId[], runner: JobRunner<T>, id: string = randomUUID()): string {
    let resolveSettled!: () => void;
    const settled = new Promise<void>((r) => (resolveSettled = r));
    const job: JobInternal = {
      snap: {
        id,
        status: "queued",
        progress: { stages, completed: [], current: null, fraction: 0, label: "Queued", notes: [] },
      },
      controller: new AbortController(),
      runner: runner as JobRunner<unknown>,
      settled,
      resolveSettled,
    };
    this.jobs.set(id, job);
    this.pending.push(id);
    this.emit(job);
    void this.pump();
    return id;
  }

  get(id: string): JobSnapshot | undefined {
    const j = this.jobs.get(id);
    return j ? structuredClone(j.snap) : undefined;
  }

  list(): JobSnapshot[] {
    return [...this.jobs.values()].map((j) => structuredClone(j.snap));
  }

  /** Resolves when the job reached a terminal state. */
  wait(id: string): Promise<JobSnapshot | undefined> {
    const j = this.jobs.get(id);
    return j ? j.settled.then(() => this.get(id)) : Promise.resolve(undefined);
  }

  cancel(id: string): boolean {
    const job = this.jobs.get(id);
    if (!job) return false;
    if (job.snap.status === "queued") {
      this.pending = this.pending.filter((p) => p !== id);
      job.snap.status = "cancelled";
      job.snap.progress.label = "Cancelled";
      this.emit(job);
      job.resolveSettled();
      return true;
    }
    if (job.snap.status === "running") {
      job.controller.abort();
      return true;
    }
    return false;
  }

  private async pump() {
    if (this.running) return;
    const id = this.pending.shift();
    if (!id) return;
    const job = this.jobs.get(id)!;
    this.running = true;
    job.snap.status = "running";
    this.emit(job);
    const p = job.snap.progress;
    const ctx: JobContext = {
      signal: job.controller.signal,
      begin: (stage) => {
        p.current = stage;
        p.label = STAGE_LABELS[stage];
        this.emit(job);
      },
      done: (stage) => {
        if (!p.completed.includes(stage)) p.completed.push(stage);
        p.fraction = Math.min(1, p.completed.length / p.stages.length);
        if (p.current === stage) p.current = null;
        this.emit(job);
      },
      note: (m) => {
        if (p.notes.length < 100) p.notes.push(m);
        this.emit(job);
      },
    };
    try {
      const result = await job.runner(ctx);
      if (job.controller.signal.aborted) throw new DOMException("Cancelled", "AbortError");
      job.snap.result = result;
      job.snap.status = "completed";
      p.label = "Done";
      p.fraction = 1;
    } catch (err) {
      if (job.controller.signal.aborted || (err instanceof Error && err.name === "AbortError")) {
        job.snap.status = "cancelled";
        p.label = "Cancelled";
      } else {
        job.snap.status = "failed";
        job.snap.error = err instanceof Error ? err.message : String(err);
        p.label = "Failed";
      }
    } finally {
      this.emit(job);
      job.resolveSettled();
      this.running = false;
      void this.pump();
    }
  }
}

const g = globalThis as unknown as { __designdnaQueue?: JobQueue };
/** Process-wide singleton (survives Next dev HMR). */
export function getQueue(): JobQueue {
  return (g.__designdnaQueue ??= new JobQueue());
}
