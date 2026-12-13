import React, { useEffect, useState } from 'react';
import { Working } from '../../../shared/ui/Waiting.js';
import { acceptInvitation, choosePreferences, invitationPath, previewInvitation } from '../../../shared/api/projects.js';
import { appPath } from '../base';
import ProjectDoor, { JOINING_CHOICES, JoinPreferences, ProjectDoorClosed } from './ProjectDoor';

// Where an invitation link lands: which project, what it is about, who
// keeps it, and one button to join, over the preferences the newcomer
// joins with. A visitor who is not signed in reads the same, without
// the preferences, and is offered an account instead: signing up, or
// signing in, brings them back here to join.
export default function InvitationPage({ code, currentUser, onOpenProject, onChanged }) {
  const [project, setProject] = useState(null);
  const [closed, setClosed] = useState(false);
  const [error, setError] = useState(null);
  const [joining, setJoining] = useState(false);
  const [choices, setChoices] = useState(JOINING_CHOICES);

  useEffect(() => {
    let active = true;
    previewInvitation(code)
      .then((next) => { if (active) setProject(next); })
      .catch((err) => {
        if (!active) return;
        if (err.status === 404) setClosed(true);
        else setError(err.message);
      });
    return () => { active = false; };
  }, [code]);

  if (closed) {
    return (
      <ProjectDoorClosed kicker="Invitation" title="This invitation is closed">
        <p className="project-door-note">
          The link was stopped, or its project is gone. Ask whoever sent it for a new one, or find the project and ask to join.
        </p>
        <a className="button project-door-way" href={appPath('/projects')}>See all projects</a>
      </ProjectDoorClosed>
    );
  }
  if (!project && error) return <div className="panel"><div className="error" role="alert">{error}</div></div>;
  if (!project) return <div className="loading"><Working label="Opening the invitation…" /></div>;

  const join = async () => {
    setJoining(true);
    setError(null);
    try {
      const joined = await acceptInvitation(code);
      // What they ticked on the card goes with them. Not kept, the project
      // asks again as it opens.
      if (joined.asks_preferences) await choosePreferences(joined.uuid, choices).catch(() => {});
      onChanged?.();
      onOpenProject(joined.uuid, { replace: true });
    } catch (err) {
      setError(err.message);
      setJoining(false);
    }
  };

  if (!currentUser) {
    const back = `?next=${encodeURIComponent(invitationPath(code))}`;
    const keeper = project.members.find((m) => m.is_keeper)?.user.display_name;
    return (
      <ProjectDoor kicker="Invitation" project={project} currentUser={null}>
        <p className="project-door-note">
          {keeper ? `${keeper} keeps` : 'Its members keep'} this project on Papol, where a group reads papers together. Members read its papers, boards and digs, and add their own.
        </p>
        <a className="button primary project-door-way" href={appPath(`/join${back}`)}>Sign up to join</a>
        <p className="project-door-signin">
          Already have an account? <a href={appPath(`/signin${back}`)}>Sign in</a>
        </p>
      </ProjectDoor>
    );
  }

  return (
    <ProjectDoor kicker="Invitation" project={project} currentUser={currentUser}>
      {error && <div className="error" role="alert">{error}</div>}
      {project.is_member ? (
        <>
          <p className="project-door-note">You’re already a member.</p>
          <button type="button" className="primary full-width" onClick={() => onOpenProject(project.uuid, { replace: true })}>
            Open project
          </button>
        </>
      ) : (
        <>
          <JoinPreferences choices={choices} onChoose={setChoices} disabled={joining} headed />
          <button type="button" className="primary full-width" onClick={join} disabled={joining} aria-busy={joining}>
            {joining ? 'Joining…' : 'Join project'}
          </button>
        </>
      )}
    </ProjectDoor>
  );
}
