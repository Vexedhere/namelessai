'use client';

import { useEffect, useState } from 'react';
import { Icon } from './ds/Icon';

/** Profile picture with graceful fallback (initial for users, silhouette for guests). */
export function Avatar({ name, src, size = 36 }: { name?: string; src?: string | null; size?: number }) {
  const [failed, setFailed] = useState(false);
  useEffect(() => setFailed(false), [src]);
  const style = { width: size, height: size };

  if (src && !failed) {
    return (
      // eslint-disable-next-line @next/next/no-img-element
      <img
        src={src}
        alt={name ? `${name}'s profile picture` : 'Profile picture'}
        referrerPolicy="no-referrer" // Google avatars refuse requests that carry a referrer
        onError={() => setFailed(true)}
        style={style}
        className="ds-avatar"
      />
    );
  }
  if (name) {
    return (
      <span aria-hidden style={{ ...style, fontSize: size * 0.42 }} className="ds-avatar">
        {name.trim().charAt(0) || '?'}
      </span>
    );
  }
  return (
    <span aria-hidden style={style} className="ds-avatar ds-avatar-guest">
      <Icon name="user" size={Math.round(size * 0.5)} />
    </span>
  );
}
