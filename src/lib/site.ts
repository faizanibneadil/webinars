/** Site-wide names, links and landing copy that depends on the owner. */

const serverUrl = (process.env.NEXT_PUBLIC_SERVER_URL || 'https://webinars.devslix.com').replace(
  /\/+$/,
  '',
)

export const site = {
  name: 'Devslix Classes',
  url: serverUrl,
  description:
    'Join free live classes from your phone or laptop. Raise your hand, follow the whiteboard, chat, and rewatch recordings. No fees, nothing to install.',
  ogAlt: 'Free live classes on Devslix Classes',

  // PLACEHOLDER: ask owner. The teacher's name as students know it, e.g. 'Sir Ahmed'.
  // null keeps the copy generic ("your teacher").
  teacherName: null as string | null,
  // PLACEHOLDER: ask owner. Subjects as a short phrase, e.g. 'maths and physics'.
  // null leaves subjects out of the copy.
  subjects: null as string | null,
  // PLACEHOLDER: ask owner. A mailto: or https://wa.me/... link. null hides "Contact".
  contactUrl: null as string | null,
  // PLACEHOLDER: ask owner. FAQ answer to "How long can I watch recordings?".
  recordingRetention:
    'Recordings stay available for students of the class while the course is running.',
}

/** "with Sir Ahmed" or "with your teacher" */
export const withTeacher = () =>
  site.teacherName ? `with ${site.teacherName}` : 'with your teacher'
