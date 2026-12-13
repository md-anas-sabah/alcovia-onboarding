import assert from 'node:assert/strict'
import { DateTime } from 'luxon'
import {
  IST_ZONE,
  computeNextReminderDueUtc,
  isWithinQuietHours,
  nextAllowedSendTimeUtc,
} from '../src/lib/scheduling'

function testQuietHoursAndDeferral() {
  // 6:00 PM IST + 4 hours = 10:00 PM IST -> must defer to 8:00 AM IST next day
  const sixPmIst = DateTime.fromObject(
    { year: 2026, month: 12, day: 12, hour: 18, minute: 0, second: 0 },
    { zone: IST_ZONE }
  ).toUTC().toJSDate()

  const dueUtc = computeNextReminderDueUtc(sixPmIst, 4)
  const dueIst = DateTime.fromJSDate(dueUtc, { zone: 'utc' }).setZone(IST_ZONE)

  assert.equal(dueIst.day, 13)
  assert.equal(dueIst.hour, 8)
  assert.equal(dueIst.minute, 0)

  // At 7:59 AM IST, still in quiet hours (not eligible)
  const sevenFiftyNineIst = DateTime.fromObject(
    { year: 2026, month: 12, day: 13, hour: 7, minute: 59, second: 0 },
    { zone: IST_ZONE }
  ).toUTC().toJSDate()

  assert.equal(isWithinQuietHours(sevenFiftyNineIst), true)
  assert.equal(sevenFiftyNineIst.getTime() < dueUtc.getTime(), true)

  // At 8:00 AM IST, allowed (eligible)
  const eightAmIst = DateTime.fromObject(
    { year: 2026, month: 12, day: 13, hour: 8, minute: 0, second: 0 },
    { zone: IST_ZONE }
  ).toUTC().toJSDate()

  assert.equal(isWithinQuietHours(eightAmIst), false)
  assert.equal(eightAmIst.getTime() >= dueUtc.getTime(), true)
  assert.equal(nextAllowedSendTimeUtc(eightAmIst).getTime(), eightAmIst.getTime())

  console.log('PASS: quiet-hour deferral (10 PM IST -> 8 AM IST; 7:59 AM pending; 8:00 AM eligible)')
}

testQuietHoursAndDeferral()
