import React, { useEffect, useState } from 'react';
import { Working } from '../../../shared/ui/Waiting.js';
import { acceptProjectInvitation, createProject, listProjects } from '../../../shared/api/projects.js';
import { askToJoinProject } from '../../../shared/api/friends.js';
import { appPath } from '../base';
import ProjectMembers from './ProjectMembers';
import { keepersOf } from './ProjectDoor';
import ActionGlyph from '../../../shared/ui/ActionGlyph.jsx';
import { forgetArrivals } from './ProjectPage';
import NewsDot from '../../../shared/ui/NewsDot.jsx';
import { keep, kept } from '../lastMember';

const SHOWN = 5;

// Keepers first, and never more faces than the row can hold.
function Crowd({ members, currentUser }) {
  const ordered = [...members].sort((a, b) => Number(b.is_keeper) - Number(a.is_keeper));
  const cut = ordered.length > SHOWN ? SHOWN - 1 : ordered.length;
  return (
    <div className="projects-crowd">
      <ProjectMembers members={ordered.slice(0, cut)} currentUser={currentUser} />
      {ordered.length > cut && <span className="projects-more">+{ordered.length - cut}</span>}
    </div>
  );
}

// Every project: mine first, where the work is, then everyone else's by
// name, each saying who keeps it, with a way to ask
// its keepers to be let in. Its name opens its door (ProjectDoor).
export default function ProjectsPage({ currentUser, onOpenProject, onChanged }) {
  const [projects, setProjects] = useState(() => kept('projects'));
  const [error, setError] = useState(null);
  const [naming, setNaming] = useState(false);
  const [name, setName] = useState('');
  const [isPrivate, setIsPrivate] = useState(false);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let active = true;
    forgetArrivals();
    listProjects()
      .then((list) => { if (active) setProjects(list); })
      .catch((err) => { if (active) setError(err.message); });
    return () => { active = false; };
  }, []);

  useEffect(() => {
    if (projects) keep('projects', projects);
  }, [projects]);

  const create = async (event) => {
    event.preventDefault();
    if (!name.trim()) return;
    setBusy(true);
    setError(null);
    try {
      const project = await createProject(name.trim(), { isPrivate });
      onChanged?.();
      onOpenProject(project.uuid);
    } catch (err) {
      setError(err.message);
      setBusy(false);
    }
  };

  // Asking is once: the keepers get it in their Inbox, and the row says so.
  const [asking, setAsking] = useState(null);
  const ask = async (project) => {
    if (asking) return;
    setAsking(project.uuid);
    setError(null);
    try {
      await askToJoinProject(project.uuid);
      setProjects((list) => list.map((p) => (p.uuid === project.uuid ? { ...p, asked: true } : p)));
    } catch (err) {
      setError(err.message);
    } finally { setAsking(null); }
  };

  // A project its keeper invited me to is joined from its row; saying
  // Not now is at its door and in my Inbox.
  const accept = async (project) => {
    if (asking) return;
    setAsking(project.uuid);
    setError(null);
    try {
      await acceptProjectInvitation(project.uuid);
      setProjects(await listProjects());
    } catch (err) {
      setError(err.message);
    } finally { setAsking(null); }
  };

  const stopNaming = () => { setNaming(false); setName(''); setIsPrivate(false); };
  const mine = (projects || []).filter((p) => p.is_member);
  const others = (projects || []).filter((p) => !p.is_member);

  return (
    <div className="projects-page">
      <div className="projects-head">
        <h2>Projects</h2>
        {projects && !naming && (
          <button type="button" onClick={() => setNaming(true)}>New project</button>
        )}
      </div>
      {error && <div className="error" role="alert">{error}</div>}
      {!projects && !error && <div className="loading"><Working label="Loading projects…" /></div>}

      {projects && (
        <>
          {others.length > 0 && <p className="kicker projects-kicker">My projects</p>}
          <div className="panel projects-panel">
            {naming && (
              <form className="projects-create" onSubmit={create}>
                <input
                  autoFocus
                  value={name}
                  maxLength={80}
                  placeholder="Project name"
                  aria-label="Project name"
                  onChange={(e) => setName(e.target.value)}
                  onKeyDown={(e) => { if (e.key === 'Escape') stopNaming(); }}
                />
                <label className="project-private-choice">
                  <input type="checkbox" checked={isPrivate} onChange={(e) => setIsPrivate(e.target.checked)} />
                  Private
                </label>
                <button type="submit" className="primary" disabled={busy || !name.trim()}>Create</button>
                <button type="button" onClick={stopNaming}>Cancel</button>
              </form>
            )}
            {mine.length > 0 ? (
              <ul className="projects-list">
                {mine.map((project) => (
                  <li key={project.uuid} className="projects-row">
                    <div className="projects-row-text">
                      <a className="projects-row-name" href={appPath(`/project/${project.uuid}`)}>{project.name}</a>
                      {project.new_count > 0 && <NewsDot />}
                    </div>
                    <Crowd members={project.members} currentUser={currentUser} />
                  </li>
                ))}
              </ul>
            ) : (
              !naming && (
                <p className="projects-empty">
                  A project gathers papers and thinking for one question. Start one alone; invite others when you like.
                </p>
              )
            )}
          </div>

          {others.length > 0 && (
            <>
              <p className="kicker projects-kicker">Other projects</p>
              <div className="panel projects-panel">
                <ul className="projects-list">
                  {others.map((project) => (
                    <li key={project.uuid} className="projects-row closed">
                      {/* Who keeps it, and how many are in it: whom the ask goes to. */}
                      <div className="projects-row-text">
                        <a className="projects-row-name" href={appPath(`/project/${project.uuid}`)}>{project.name}</a>
                        <span className="projects-row-about">
                          Kept by {keepersOf(project)} · {project.members.length} {project.members.length === 1 ? 'member' : 'members'}
                        </span>
                      </div>
                      <Crowd members={project.members} currentUser={currentUser} />
                      {/* The one thing to do here, at the row's end so every row's lines up. */}
                      <span className="projects-row-act">
                        {project.invited
                          ? (
                            <button type="button" className="projects-ask primary" disabled={asking === project.uuid} aria-busy={asking === project.uuid} onClick={() => accept(project)}>
                              {asking === project.uuid ? 'Joining…' : 'Accept invitation'}
                            </button>
                          )
                          : project.asked
                          ? <span className="projects-row-note" title={`${keepersOf(project)} will answer`}><ActionGlyph name="seen" />Asked to join</span>
                          : (
                            <button type="button" className="projects-ask" disabled={asking === project.uuid} aria-busy={asking === project.uuid} onClick={() => ask(project)}>
                              {asking === project.uuid ? 'Asking…' : 'Ask to join'}
                            </button>
                          )}
                      </span>
                    </li>
                  ))}
                </ul>
              </div>
            </>
          )}
        </>
      )}
    </div>
  );
}
