import type { Field } from 'payload'

export const accessModeField = (withCourse: boolean, defaultValue?: string): Field => ({
  name: 'accessMode',
  label: 'Who can join',
  type: 'select',
  required: true,
  defaultValue,
  // Every access rule filters on it
  index: true,
  options: [
    { label: 'All logged-in students', value: 'all' },
    { label: 'Only selected students', value: 'selected' },
    { label: 'Students with approved enrollment', value: 'enrollment' },
    ...(withCourse ? [{ label: 'Same as the course', value: 'course' }] : []),
  ],
  admin: {
    position: 'sidebar',
    description: withCourse
      ? 'When the class belongs to a course, "Same as the course" lets everyone with course access join.'
      : undefined,
  },
})
