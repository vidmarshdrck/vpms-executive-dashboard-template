import { findAccount, OWNER_USERNAME } from './directory.js'

// The sample-data preview accepts Esther's requested shared test password by
// checking it with the existing sign-in. No password is shipped in Pages.
export async function signInVePreview(username, password, authenticate) {
  const requested = String(username || '').trim().toLowerCase()
  const result = await authenticate(requested === 'estatembo' ? OWNER_USERNAME : username, password)
  if (!result.ok || requested !== 'estatembo') return result
  return { ok: true, user: findAccount('estatembo') }
}
