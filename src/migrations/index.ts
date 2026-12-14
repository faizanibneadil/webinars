import * as migration_20250929_111647 from './20250929_111647'
import * as migration_20261214_190823_v4_schema from './20261214_190823_v4_schema'
import * as migration_20261214_193147_username_login from './20261214_193147_username_login'

export const migrations = [
  {
    up: migration_20250929_111647.up,
    down: migration_20250929_111647.down,
    name: '20250929_111647',
  },
  {
    up: migration_20261214_190823_v4_schema.up,
    down: migration_20261214_190823_v4_schema.down,
    name: '20261214_190823_v4_schema',
  },
  {
    up: migration_20261214_193147_username_login.up,
    down: migration_20261214_193147_username_login.down,
    name: '20261214_193147_username_login',
  },
]
