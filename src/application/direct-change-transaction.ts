import type { ChangeLogRepository } from './sync-ports.js'

/**
 * Boundary for an HTTP-originated aggregate mutation.  The implementation
 * supplies a service and a ChangeLog repository bound to the same unit of
 * work, so a route cannot accidentally publish through another database.
 */
export type DirectChangeTransaction<Service> = {
  execute<Result>(work: (service: Service, changes: ChangeLogRepository, afterCommit: (action: () => Promise<void>) => void) => Promise<Result>): Promise<Result>
}
