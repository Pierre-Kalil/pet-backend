import type { Recurrence } from './pet.js'

export const reminderSourceTypes = ['CUSTOM', 'VACCINE', 'MEDICATION'] as const
export const scheduleStates = ['EXACT', 'INEXACT', 'NOTIFICATION_DENIED', 'FAILED'] as const

export type ReminderSourceType = (typeof reminderSourceTypes)[number]
export type ScheduleState = (typeof scheduleStates)[number]

export const calculateNextTrigger = ({ now, recurrence, triggerAt }: { now: Date; recurrence: Recurrence; triggerAt: Date }): Date | null => {
  if (recurrence === 'ONCE') return null

  const next = new Date(triggerAt)
  do {
    next.setUTCDate(next.getUTCDate() + 1)
  } while (next <= now || (recurrence === 'WEEKDAYS' && (next.getUTCDay() === 0 || next.getUTCDay() === 6)))
  return next
}

export const getScheduleGuidance = (state: ScheduleState): string => ({
  EXACT: 'Lembrete agendado para o horário informado.',
  INEXACT: 'Lembrete agendado com precisão reduzida.',
  NOTIFICATION_DENIED: 'As notificações estão desativadas. Você ainda pode gerenciar este lembrete.',
  FAILED: 'Não foi possível processar o lembrete. Tente mantê-lo ativo para nova tentativa.',
})[state]
