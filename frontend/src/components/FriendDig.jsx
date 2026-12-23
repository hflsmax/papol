import React, { useMemo } from 'react';
import { TalkCard } from '../../../shared/ui/Talk.jsx';
import { appPath } from '../base';
import DigShown from './DigShown.jsx';

// A dig on a paper that is in no project: a friend's, or my own. On the
// paper's jacket (PaperJacket.jsx) and under the paper's row unfolded in
// the Lounge (Room.jsx).

// What a dig is about, said on its own first line after who and when: the
// whole paper, or a place in it. A place opens the paper on its page, as
// far down as the mark sits; the mark itself is its writer's, and a
// friend's ink or anchor is drawn there for that visit only (digPlace).
function FriendDigFocus({ dig, paper }) {
  const { kind, page } = dig.subject;
  if (kind !== 'annotation' || !page) return WHOLE_PAPER;
  return (
    <span className="friend-dig-focus">
      <a className="friend-dig-focus-on" href={digPlace(dig, paper)} data-document>on page {page}</a>
    </span>
  );
}
// Where a dig at a place opens the paper.
function digPlace(dig, paper) {
  const { page, down, annotation_uuid: markUuid } = dig.subject;
  // My own mark is drawn for me, so my own dig opens on it, the dig beside it.
  if (dig.is_mine) return appPath(`/viewer/?pdf=${paper.sha256}&annotation=${markUuid}&dig=${dig.uuid}`);
  // A friend's is not on my pages. The page is brought to where it sits (the
  // viewer counts a height from the foot of the page), and the dig is named
  // so that its ink or its anchor is drawn there for this visit.
  const at = down == null ? '' : `&y=${Math.round((1 - down) * 1000) / 1000}`;
  return appPath(`/viewer/?pdf=${paper.sha256}&page=${page}${at}${dig.subject.shows?.ink || dig.subject.point ? `&dig=${dig.uuid}` : ''}`);
}
// What a dig on a clip or on ink is written about, drawn under its first
// line as in a paper's brief: that piece of the page, ink with its paint,
// a friend's too, since it is what their dig is on.
function digLead(dig, paper) {
  const { shows } = dig.subject;
  return shows ? <DigShown paper={paper} shows={shows} href={digPlace(dig, paper)} /> : null;
}
export const WHOLE_PAPER = <span className="friend-dig-focus"><span className="friend-dig-focus-what">on the whole paper</span></span>;

// The dig itself, read as a conversation with the box to post in. `dig`
// is as a paper's list of digs gives it. It comes whole where its list
// carried it (`whole`: the service's does; the Mac's replica lists its
// own without), and its card then asks for nothing.
export default function FriendDig({ dig, paper, currentUser, onChanged }) {
  const given = useMemo(() => (dig.whole ? { digs: [], discussion: dig.whole } : undefined), [dig.whole]);
  return (
    <TalkCard
      inline single conversation tucked only projectUuid={null} dig={dig.uuid} about={<FriendDigFocus dig={dig} paper={paper} />} lead={digLead(dig, paper)}
      given={given}
      subject={`dig:${dig.uuid}`} label={paper.title} currentUser={currentUser} onChanged={onChanged}
    />
  );
}
