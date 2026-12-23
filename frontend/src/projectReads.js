import { useRef } from 'react';
import { markProjectItemRead } from '../../shared/api/projects.js';
import { withRead } from './projectLounge.js';

// What is said when the service would not take a read.
export const READ_FAILED = 'Couldn’t mark project news as seen. Try again.';

// Something of a project's read (a paper, a board, a dig, a thread, up to
// `through`): the service is told, and the project as the page holds it
// loses the dot (`apply` changes that project). On the project's own
// page and in the member's Lounge, where a project's rows are read too.
// A read already on its way is not sent twice.
export function useProjectRead(apply, { onRead, onFailed }) {
  const sending = useRef(new Set());
  return async (project, kind, item, through) => {
    const key = `${project}:${kind}:${item}:${through}`;
    if (!through || sending.current.has(key)) return;
    sending.current.add(key);
    try {
      await markProjectItemRead(project, kind, item, through);
      apply(project, (was) => withRead(was, kind, item, through));
      onRead?.();
    } catch {
      onFailed(READ_FAILED);
    } finally {
      sending.current.delete(key);
    }
  };
}
