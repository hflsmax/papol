import React, { useEffect, useState } from 'react';
import { Working } from '../../../shared/ui/Waiting.js';
import { acceptInvitation, previewInvitation } from '../../../shared/api/projects.js';
import { appPath } from '../base';
import ProjectDoor, { ProjectDoorClosed } from './ProjectDoor';

// Where an invitation link lands: which project, who keeps it, and one
// button to join.
export default function InvitationPage({ code, currentUser, onOpenProject, onChanged }) {
  const [project, setProject] = useState(null);
  const [closed, setClosed] = useState(false);
  const [error, setError] = useState(null);
  const [joining, setJoining] = useState(false);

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
      onChanged?.();
      onOpenProject(joined.uuid, { replace: true });
    } catch (err) {
      setError(err.message);
      setJoining(false);
    }
  };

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
          <p className="project-door-note">Joining lets you read its papers, boards and digs, and add your own.</p>
          <button type="button" className="primary full-width" onClick={join} disabled={joining} aria-busy={joining}>
            {joining ? 'Joining…' : 'Join project'}
          </button>
        </>
      )}
    </ProjectDoor>
  );
}
