import { findAccount, OWNER_USERNAME } from './directory.js'

// The sample-data preview accepts the requested shared test password for these
// preview-only accounts by checking it with the existing sign-in. No password is
// shipped in Pages, and the owner's access token is not kept for them.
export const PREVIEW_ALIASES = ['estatembo', 'marthakunda']

export async function signInVePreview(username, password, authenticate) {
  const requested = String(username || '').trim().toLowerCase()
  const alias = PREVIEW_ALIASES.includes(requested)
  const result = await authenticate(alias ? OWNER_USERNAME : username, password)
  if (!result.ok || !alias) return result
  return { ok: true, user: findAccount(requested) }
}
