import { useState } from 'react';

// What is open in a lounge is kept for the visit, as a project's tab is
// (ProjectPage.jsx): coming back from the paper a dig is on finds it
// still open.
export function useKept(key) {
  const [value, setValue] = useState(() => {
    try { return sessionStorage.getItem(key); } catch { return null; }
  });
  const keep = (next) => {
    setValue(next);
    try {
      if (next) sessionStorage.setItem(key, next);
      else sessionStorage.removeItem(key);
    } catch { /* it lasts until the page is left */ }
  };
  return [value, keep];
}
