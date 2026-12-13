import { DateTime } from 'luxon'

export const IST_ZONE = 'Asia/Kolkata'

export interface QuietHoursConfig {
  quietHoursStartIst: number // inclusive, e.g. 8 = 08:00 IST
  quietHoursEndIst: number   // exclusive, e.g. 20 = 20:00 IST
}

export const DEFAULT_QUIET_HOURS: QuietHoursConfig = {
  quietHoursStartIst: 8,
  quietHoursEndIst: 20,
}

/**
 * Returns true when the given UTC instant falls outside the allowed
 * [startHour, endHour) window in Asia/Kolkata.
 */
export function isWithinQuietHours(
  utcDate: Date,
  config: QuietHoursConfig = DEFAULT_QUIET_HOURS
): boolean {
  const ist = DateTime.fromJSDate(utcDate, { zone: 'utc' }).setZone(IST_ZONE)
  return ist.hour < config.quietHoursStartIst || ist.hour >= config.quietHoursEndIst
}

/**
 * If utcDate is within allowed IST hours [start, end), returns utcDate.
 * Otherwise returns the next allowed startHour:00:00.000 IST converted to UTC.
 */
export function nextAllowedSendTimeUtc(
  utcDate: Date,
  config: QuietHoursConfig = DEFAULT_QUIET_HOURS
): Date {
  const ist = DateTime.fromJSDate(utcDate, { zone: 'utc' }).setZone(IST_ZONE)

  if (ist.hour >= config.quietHoursStartIst && ist.hour < config.quietHoursEndIst) {
    return utcDate
  }

  const targetDay =
    ist.hour >= config.quietHoursEndIst ? ist.plus({ days: 1 }) : ist

  return targetDay
    .set({
      hour: config.quietHoursStartIst,
      minute: 0,
      second: 0,
      millisecond: 0,
    })
    .toUTC()
    .toJSDate()
}

/**
 * Computes the next reminder due time in UTC by adding intervalHours
 * and deferring to the next allowed IST window if it lands in quiet hours.
 */
export function computeNextReminderDueUtc(
  fromUtc: Date,
  intervalHours: number,
  config: QuietHoursConfig = DEFAULT_QUIET_HOURS
): Date {
  const candidate = DateTime.fromJSDate(fromUtc, { zone: 'utc' })
    .plus({ hours: intervalHours })
    .toJSDate()
  return nextAllowedSendTimeUtc(candidate, config)
}

export function formatIst(utcDate: Date | string): string {
  const dt =
    typeof utcDate === 'string'
      ? DateTime.fromISO(utcDate, { zone: 'utc' })
      : DateTime.fromJSDate(utcDate, { zone: 'utc' })
  return dt.setZone(IST_ZONE).toFormat('dd LLL yyyy, hh:mm a') + ' IST'
}
