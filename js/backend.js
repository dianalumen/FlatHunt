// Data layer behind one interface. sbBackend talks to Supabase, demoBackend (js/demo.js) has the
// same API with fake data. Screens never call sb.from(...); they use js/data/* which go through
// state.backend. Data modules add their own methods there (js/data/listings.js), so this file
// stays small and conflict-free.
//
// Backend API (both):
//   loadHousehold(user) → household id or null   (null = account without a household in Kitchen)
//   signOut()
//   db(table)           → query builder (sbBackend: sb.from; demoBackend: in-memory tables)
// sbBackend also has: sb, getSession, onAuth, signIn, sendReset, setPassword.

// Postgres errors carry the code in the message ("NO_HOUSEHOLD").
export const must = async (p) => { const r = await p; if (r.error) throw r.error; return r.data; };

// Where the e-mail links (reset password) lead back to: this page without hash and query.
const here = () => location.origin + location.pathname;

export function sbBackend(sb) {
  return {
    demo: false,
    sb,

    async getSession() {
      const { data, error } = await sb.auth.getSession();
      if (error) throw error;
      return data.session;
    },
    onAuth(cb) { return sb.auth.onAuthStateChange(cb); },
    signIn(email, password) { return sb.auth.signInWithPassword({ email, password }); },
    sendReset(email) { return sb.auth.resetPasswordForEmail(email, { redirectTo: here() }); },
    setPassword(password) { return sb.auth.updateUser({ password }); },

    // current_household() (Kitchen) is null for an account outside any household.
    async loadHousehold() {
      return (await must(sb.rpc("current_household"))) || null;
    },

    from(table) { return sb.from(table); },

    async signOut() {
      const { error } = await sb.auth.signOut();
      if (error) throw error;
    }
  };
}
