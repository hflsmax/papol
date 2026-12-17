// For the fixture servers that stand in for Papol in pictures and smoke
// runs. Signed in, a user's hints are kept by Papol alone
// (shared/featureStates.js), and a fixture has no Papol to keep them. This
// answers /api/user-preferences in the page itself, out of the tab's
// localStorage: a script says a hint was dismissed by setting its key
// there before the app opens, and takes it back by removing the key.
//
// A piece of script for the fixture's page, to run before the app does.
export const HINTS_IN_STORAGE = `
  (() => {
    const isHint = (key) => key.startsWith('papol_learn_') || [
      'papol_link_return_pill',
      'papol.handoff.retired', 'papol.macosDownloadBannerDismissed',
    ].includes(key);
    const papol = window.fetch.bind(window);
    const answer = (body) => Promise.resolve(new Response(JSON.stringify(body), { headers: { 'Content-Type': 'application/json' } }));
    window.fetch = (input, options = {}) => {
      const url = new URL(typeof input === 'string' ? input : input.url, location.href);
      if (!url.pathname.endsWith('/api/user-preferences')) return papol(input, options);
      if ((options.method || 'GET') === 'GET') {
        const preferences = Object.keys(localStorage).filter(isHint).map((name) => ({ name, value: true, at: new Date().toISOString() }));
        return answer({ user_uuid: 'fixture', preferences });
      }
      const { changes = [] } = JSON.parse(options.body || '{}');
      // A choice, which is not a hint, is not kept: a fixture's nook does not say it.
      for (const { name, value } of changes) {
        if (!isHint(name)) continue;
        if (value) localStorage.setItem(name, 'seen');
        else localStorage.removeItem(name);
      }
      return answer({ recorded: changes.length, skipped: 0 });
    };
  })();
`;
