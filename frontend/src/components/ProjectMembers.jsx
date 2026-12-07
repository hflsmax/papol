import React from 'react';
import Avatar from './Avatar';
import { appPath } from '../base';

// Who is in a project, keepers marked: what anyone signed in may see of it.
export default function ProjectMembers({ members, currentUser }) {
  return (
    <div className="project-members">
      {members.map((member) => (
        <a
          key={member.user.uuid}
          className={member.is_keeper ? 'avatar-chip has-pop mini project-keeper' : 'avatar-chip has-pop mini'}
          href={appPath(`/u/${member.user.uuid}`)}
          aria-label={`${member.user.display_name}${member.is_keeper ? ', keeper' : ''}`}
        >
          <Avatar user={member.user} className="mini-avatar" />
          <span className="chip-pop">
            <span className="chip-pop-name">
              {member.user.display_name}
              {member.user.uuid === currentUser?.uuid ? ' (you)' : ''}
            </span>
            {member.is_keeper && <span className="chip-pop-aff">Keeper</span>}
          </span>
        </a>
      ))}
    </div>
  );
}
