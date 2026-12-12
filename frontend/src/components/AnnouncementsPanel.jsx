import React, { useEffect, useState } from 'react';
import { getAnnouncements } from '../../../shared/api/notifications.js';
import { inboxWhen, inboxWhenFull } from '../inboxWhen.js';
import { letterBody } from '../letter.js';

// A letter's words within a block: text is text, and the only elements
// are the ones named here, so nothing written in a letter becomes markup.
function pieces(parts, key) {
  return parts.map((part, i) => {
    const k = `${key}-${i}`;
    if (typeof part === 'string') return part;
    if (part.kind === 'bold') return <strong key={k}>{pieces(part.parts, k)}</strong>;
    if (part.kind === 'italic') return <em key={k}>{pieces(part.parts, k)}</em>;
    if (part.kind === 'code') return <code key={k}>{part.text}</code>;
    if (part.kind === 'link') return <a key={k} href={part.href} target="_blank" rel="noopener noreferrer">{pieces(part.parts, k)}</a>;
    if (part.kind === 'picture') return <img key={k} src={part.src} alt={part.alt} loading="lazy" />;
    return <br key={k} />;
  });
}

// An announcement as it read in the email: the same letter, drawn in
// Papol's own type and colours (so it follows the theme).
export function Letter({ markdown }) {
  return (
    <div className="letter">
      {letterBody(markdown, window.location.origin).map((block, i) => {
        if (block.kind === 'h') return React.createElement(block.level <= 2 ? 'h3' : 'h4', { key: i }, pieces(block.parts, i));
        if (block.kind === 'hr') return <hr key={i} />;
        if (block.kind === 'ul') return <ul key={i}>{block.items.map((item, j) => <li key={j}>{pieces(item, `${i}-${j}`)}</li>)}</ul>;
        if (block.kind === 'img') return <img key={i} src={block.src} alt={block.alt} loading="lazy" />;
        return <p key={i}>{pieces(block.parts, i)}</p>;
      })}
    </div>
  );
}

// Every announcement Papol emailed this member, newest first, as a mail
// list: its subject and its day, and the letter under the one that is
// open. The newest opens by itself.
export default function AnnouncementsPanel() {
  const [letters, setLetters] = useState(null);
  const [error, setError] = useState(null);
  const [open, setOpen] = useState(null);

  useEffect(() => {
    let gone = false;
    getAnnouncements().then((found) => {
      if (gone) return;
      setLetters(found);
      setOpen(found[0]?.uuid ?? null);
    }).catch((err) => { if (!gone) setError(err.message); });
    return () => { gone = true; };
  }, []);

  if (error) return <div className="panel"><div className="error" role="alert">{error}</div></div>;
  if (!letters) return <div className="loading">Loading…</div>;
  if (!letters.length) {
    return (
      <div className="panel">
        <p className="panel-note announcements-none">No announcements yet. What Papol emails you about new features is kept here.</p>
      </div>
    );
  }
  return (
    <ul className="announcements">
      {letters.map((letter) => {
        const isOpen = open === letter.uuid;
        return (
          <li key={letter.uuid} className={`announcement${isOpen ? ' is-open' : ''}`}>
            <h3 className="announcement-head">
              <button
                type="button" className="announcement-toggle" aria-expanded={isOpen} aria-controls={`announcement-${letter.uuid}`}
                onClick={() => setOpen(isOpen ? null : letter.uuid)}
              >
                <span className="announcement-subject">{letter.subject}</span>
                <time className="announcement-date" dateTime={letter.sent_at} title={inboxWhenFull(letter.sent_at)}>{inboxWhen(letter.sent_at)}</time>
              </button>
            </h3>
            {isOpen && <div id={`announcement-${letter.uuid}`}><Letter markdown={letter.body} /></div>}
          </li>
        );
      })}
    </ul>
  );
}
