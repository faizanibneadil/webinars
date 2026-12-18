import type { Endpoint } from 'payload'

import { toResponse } from '../lib/endpointResponse'
import { searchDirectory } from '../services/directory'

// People pickers for the teacher dashboard (logic in src/services/directory.ts).
//
//   GET /api/directory/users?kind=student|teacher&q=<text>[&exclude=1,2]   up to 20 matches
//   GET /api/directory/users?ids=1,2,3                       names for known ids (max 100)

export type { DirectoryUser } from '../services/directory'

export const directoryEndpoint: Endpoint = {
  path: '/directory/users',
  method: 'get',
  handler: async (req) => {
    const url = new URL(req.url || '', 'http://local')
    const ids = url.searchParams.get('ids')
    return toResponse(
      await searchDirectory(
        req,
        ids !== null
          ? { ids }
          : {
              kind: url.searchParams.get('kind'),
              q: url.searchParams.get('q'),
              exclude: url.searchParams.get('exclude'),
            },
      ),
    )
  },
}
