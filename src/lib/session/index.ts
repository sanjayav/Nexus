/**
 * Session: who is signed in. `useAuth()` for components; the token functions
 * for code outside React. src/lib/session/session.ts is the only module that
 * touches the stored token.
 */
export { AuthProvider } from './AuthProvider'
export { isConsoleOnly, isPublicDemo, useAuth, type User } from './AuthContext'
export { endSession, getToken, isPublicDemoSession, setToken } from './session'
