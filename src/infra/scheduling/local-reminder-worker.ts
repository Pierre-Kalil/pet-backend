import type { ReminderRepository } from '../../application/reminder-ports.js'

export class LocalReminderWorker {
  public constructor(private readonly reminders: ReminderRepository, private readonly now: () => Date = () => new Date()) {}

  public async restoreAndProcess(): Promise<void> { await this.reminders.processDue(this.now()) }
  public start(intervalMs: number): () => void {
    const timer = setInterval(() => { void this.restoreAndProcess() }, intervalMs)
    return () => clearInterval(timer)
  }
}
