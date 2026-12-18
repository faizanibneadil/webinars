'use server'

import type { ActionResult } from '@/lib/actionResult'
import { type DirectoryQuery, type DirectoryUser, searchDirectory } from '@/services/directory'

import { runAction } from './context'

/** Teachers: find students or approved teachers by name/username (people pickers). */
export async function searchPeople(
  query: DirectoryQuery,
): Promise<ActionResult<{ docs: DirectoryUser[] }>> {
  return runAction((req) => searchDirectory(req, query ?? {}))
}
