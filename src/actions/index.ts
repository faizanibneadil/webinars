import { loginAction, logoutAction, signupAction } from './auth'
import { deleteCourse, saveCourse } from './courses'
import { searchPeople } from './directory'
import { requestEnrollment, setEnrollmentStatus, withdrawEnrollment } from './enrollments'
import {
  endClass,
  getRecording,
  joinClass,
  liveStatus,
  setClassStageImage,
  setRecording,
  setStudentRemoval,
  startClass,
  syncClassRecordings,
} from './live'
import { setRecordingVisibility, uploadImage } from './media'
import { loadNote, saveNote } from './notes'
import { deleteMyAccount, removeTeacher, requestTeacherAccess, setTeacherStatus } from './users'
import { deleteWebinar, saveWebinar, setWebinarStatus } from './webinars'

/**
 * Every server action the frontend uses, grouped by domain. The (frontend) layout hands this
 * object to <ServerActionsProvider>; client components get it from useServerActions().
 * Only references to the actions reach the browser, never their code.
 */
export const serverActions = {
  auth: { login: loginAction, signup: signupAction, logout: logoutAction },
  users: { requestTeacherAccess, setTeacherStatus, removeTeacher, deleteMyAccount },
  courses: { save: saveCourse, remove: deleteCourse },
  webinars: { save: saveWebinar, setStatus: setWebinarStatus, remove: deleteWebinar },
  enrollments: {
    request: requestEnrollment,
    withdraw: withdrawEnrollment,
    setStatus: setEnrollmentStatus,
  },
  media: { uploadImage, setRecordingVisibility },
  live: {
    join: joinClass,
    status: liveStatus,
    start: startClass,
    end: endClass,
    setStudentRemoval,
    setStageImage: setClassStageImage,
    getRecording,
    setRecording,
    syncRecordings: syncClassRecordings,
  },
  notes: { load: loadNote, save: saveNote },
  directory: { searchPeople },
}

export type ServerActions = typeof serverActions
