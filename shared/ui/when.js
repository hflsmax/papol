// One clock everywhere: a date for a fact, the time as well on a post, so
// nothing on a page counts minutes beside a neighbour that names a day.
export function when(iso, { time = false } = {}) {
  const date = new Date(iso);
  const thisYear = date.getFullYear() === new Date().getFullYear();
  return date.toLocaleString(undefined, {
    month: 'short', day: 'numeric', ...(thisYear ? {} : { year: 'numeric' }), ...(time ? { hour: 'numeric', minute: '2-digit' } : {}),
  });
}
