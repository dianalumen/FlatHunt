// Shared app state. One object; modules read and write it directly.
export const state = {
  demo: false,
  user: null,    // { id, email }
  backend: null, // sbBackend or demoBackend, set in app.js enter(); js/data/* reach the database through it
  householdId: null,
  online: navigator.onLine
};
