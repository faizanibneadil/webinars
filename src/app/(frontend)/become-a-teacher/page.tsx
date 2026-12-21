import type { Metadata } from 'next'
import { redirect } from 'next/navigation'
import React from 'react'

import { TeacherRequest } from '@/collections/Users/components/TeacherRequest'
import { AuthShell } from '@/components/AuthShell'
import { SignupForm } from '@/components/SignupForm'
import { getSessionUser } from '@/utilities/getSessionUser'
import { homePathFor } from '@/utilities/homePathFor'

export const metadata: Metadata = { title: 'Become a teacher' }
export const dynamic = 'force-dynamic'

const sidePoints = [
  'Run live classes with screen share, whiteboard and chat.',
  'Create courses with many classes, or a single class.',
  'Choose who can join and which recordings students can watch.',
]

/**
 * Teacher application, linked only from the site footer. New visitors get an account that starts
 * as a student with a pending teacher request; logged-in students can send the request here.
 * An admin approves it under /manage/teachers.
 */
export default async function BecomeTeacherPage() {
  const user = await getSessionUser()
  if (user && user.role !== 'student') redirect(homePathFor(user))

  return (
    <AuthShell
      title="Become a teacher"
      intro="Fill this in to apply. The admin approves every teacher. Until then your account works as a student account."
      sideTitle="Teach live classes here"
      sidePoints={sidePoints}
    >
      {user ? (
        <TeacherRequest userId={user.id} status={user.teacherStatus} />
      ) : (
        <SignupForm as="teacher" next={null} />
      )}
    </AuthShell>
  )
}
