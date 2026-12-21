import type { CollectionBeforeValidateHook } from 'payload'

/** Default access mode: "same as the course" for course classes, otherwise "all". */
export const setDefaultAccessMode: CollectionBeforeValidateHook = ({
  data,
  operation,
  originalDoc,
}) => {
  if (!data) return data
  const course = data.course !== undefined ? data.course : originalDoc?.course
  if (operation === 'create' && !data.accessMode) data.accessMode = course ? 'course' : 'all'
  return data
}
