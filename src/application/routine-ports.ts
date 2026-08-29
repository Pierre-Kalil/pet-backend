export type RoutineActivity = { id: string; accountId: string; petId: string; title: string; active: boolean; version: number; updatedAt: Date; deletedAt: Date | null }
export type RoutineCompletion = { id: string; accountId: string; activityId: string; date: string; completedAt: Date; version: number; updatedAt: Date; deletedAt: Date | null }
export type RoutineRepository = {
  createActivity(input: { accountId: string; id?: string; petId: string; title: string }): Promise<RoutineActivity>
  findActivity(accountId: string, id: string): Promise<RoutineActivity | null>
  listActivities(accountId: string): Promise<RoutineActivity[]>
  updateActivity(accountId: string, id: string, input: { title?: string; active?: boolean; baseVersion: number }): Promise<RoutineActivity | null>
  deleteActivity(accountId: string, id: string, baseVersion: number): Promise<RoutineActivity | null>
  upsertCompletion(input: { accountId: string; id?: string; activityId: string; date: string }): Promise<RoutineCompletion>
  findCompletion(accountId: string, activityId: string, date: string): Promise<RoutineCompletion | null>
}
