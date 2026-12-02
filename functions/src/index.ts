import * as admin from 'firebase-admin'

admin.initializeApp()

export { confirmSchedule } from './confirmSchedule'
export { submitAvailability } from './submitAvailability'
export { submitWardAssignments } from './submitWardAssignments'
export { adminConfirmSchedule } from './adminConfirmSchedule'
export { adminConfirmWardVisit } from './adminConfirmWardVisit'
export { deleteUser } from './adminActions'
export { manualCalendarSync } from './manualCalendarSync'
export { calendarSync } from './calendarSync'
export { generalScheduleCalendarSync } from './generalScheduleCalendarSync'
export { taskCreatedNotification } from './taskCreatedNotification'
export { getPublicTaskInfo } from './getPublicTaskInfo'
export { submitAvailabilityAnon } from './submitAvailabilityAnon'
export { submitWardAssignmentsAnon } from './submitWardAssignmentsAnon'
export { adminEditSchedule } from './adminEditSchedule'
export { adminDeleteSchedule } from './adminDeleteSchedule'
export { adminCreateSchedule } from './adminCreateSchedule'
export { mergePreRegisteredUser } from './mergePreRegisteredUser'
export { adminAddPreRegisteredUser, adminDeletePreRegisteredUser, adminUpdatePreRegisteredUser } from './adminPreRegistration'
export { getPublicSchedules } from './getPublicSchedules'
export { getPublicScheduleHistory } from './getPublicScheduleHistory'
export { getPublicWardVisits } from './getPublicWardVisits'
export { publicScheduleRenderer } from './publicScheduleRenderer'
export { seventyDecideRenderer } from './seventyDecideRenderer'
export { publicScheduleIcs } from './publicScheduleIcs'
export { registerGeneralAttendance } from './registerGeneralAttendance'
export { publishVisitPlan } from './publishVisitPlan'
export { getSchedulesInRange } from './getSchedulesInRange'
export { getRemindersPresence } from './getRemindersPresence'
export { kakaoConnect } from './kakaoConnect'
export { kakaoDisconnect } from './kakaoDisconnect'
export { kakaoCalendarSync } from './kakaoCalendarSync'
export { kakaoTokenRefresh } from './kakaoTokenRefresh'
export {
  getVisitRequestPublic, submitVisitRecommendation, decideVisitRequestDate, visitRequestScheduleSync,
  getVisitSundayStatus, reviewVisitPlan, translateShareTemplate,
  translateVisitRequest, getVisitRequestForSeventy, decideVisitRequestBySeventy, issueSeventyDecideLink,
  getVisitStatsForSeventy,
} from './visitRequests'
