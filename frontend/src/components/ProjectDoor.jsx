import React from 'react';
import ProjectMembers from './ProjectMembers';

// "Dana", "Dana and Lee", "Dana, Lee and Ari".
export const joinNames = (names) => (names.length < 2 ? names[0] || ''
  : `${names.slice(0, -1).join(', ')} and ${names[names.length - 1]}`);

// A project's keepers by name, all of them: whom an ask to join goes to.
export const keepersOf = (project) => joinNames(project.members.filter((m) => m.is_keeper).map((m) => m.user.display_name));

// A project from outside: what it is called, who keeps it and who is in
// it (and what it is about and how much it holds, where the server says: to members, and to whoever holds its invitation link), over the one thing to do there (join by invitation, or ask
// to be let in). A centred card, like the other one-decision pages.
// How much a project holds, where the server says (to whoever holds its
// invitation link): "12 papers", "12 papers · 2 boards"; nothing for none.
const some = (count, one) => (count ? `${count} ${count === 1 ? one : `${one}s`}` : null);
export const holdingsOf = (project) => [some(project.paper_count, 'paper'), some(project.board_count, 'board')].filter(Boolean).join(' · ');

export default function ProjectDoor({ kicker, project, currentUser, children }) {
  const count = project.members.length;
  const holds = holdingsOf(project);
  return (
    <div className="project-invitation">
      <div className="panel project-invitation-card">
        <p className="kicker">{kicker}</p>
        <h2>{project.name}</h2>
        {project.description && <p className="project-door-about">{project.description}</p>}
        <div className="project-door-people">
          <ProjectMembers members={project.members} currentUser={currentUser} linked={Boolean(currentUser)} />
          <p className="meta project-invitation-meta">
            Kept by {keepersOf(project)} · {count} {count === 1 ? 'member' : 'members'}{holds && ` · ${holds}`}
          </p>
        </div>
        {children}
      </div>
    </div>
  );
}

// A card of the same shape with no project to show: an invitation since
// closed. It says why, and where to go from here.
export function ProjectDoorClosed({ kicker, title, children }) {
  return (
    <div className="project-invitation">
      <div className="panel project-invitation-card">
        <p className="kicker">{kicker}</p>
        <h2>{title}</h2>
        {children}
      </div>
    </div>
  );
}
