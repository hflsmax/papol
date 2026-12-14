import React from 'react';
import Avatar from './Avatar';
import { appPath } from '../base';

// Who is in a project, keepers marked: what anyone signed in may see of it.
// Each face leads to that member's nook, except for a visitor reading an
// invitation signed out (`linked` off), whom a nook would only ask to sign in.
export default function ProjectMembers({ members, currentUser, linked = true }) {
  const Face = linked ? 'a' : 'span';
  return (
    <div className="project-members">
      {members.map((member) => (
        <Face
          key={member.user.uuid}
          className={member.is_keeper ? 'avatar-chip has-pop mini project-keeper' : 'avatar-chip has-pop mini'}
          {...(linked ? { href: appPath(`/u/${member.user.uuid}`) } : { tabIndex: 0, role: 'img' })}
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
        </Face>
      ))}
    </div>
  );
}
