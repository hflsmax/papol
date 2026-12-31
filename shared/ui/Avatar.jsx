import React from 'react';
import { backendPath } from '../appUrls.js';
import { tintOf } from '../identityTint.js';

// Circular avatar: the user's uploaded image, or their initial as fallback.
// Size comes from the className (e.g. entry-avatar, nook-chip-avatar).
export default function Avatar({ user, className }) {
  if (user.avatar_path) {
    return (
      <img
        className={`avatar-img ${className}`}
        src={backendPath(`/uploads/${user.avatar_path}`)}
        alt=""
      />
    );
  }
  return (
    <span className={`avatar-initial avatar-tint-${tintOf(user)} ${className}`}>
      {/* Drawn as a picture's text, anchored at the disc's middle: a line of
          text is set on whole pixels of its own, a different half pixel
          off centre wherever the disc happens to fall. The picture is a
          hundred units across whatever the disc's size, so the letter is
          the same share of every disc. */}
      <svg className="avatar-letter" viewBox="0 0 100 100">
        <text x="50" y="50" dy=".36em" textAnchor="middle">{user.display_name.charAt(0).toUpperCase()}</text>
      </svg>
    </span>
  );
}
