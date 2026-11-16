// 用户头像：头像为图片地址时展示图片，否则展示色块 + 昵称后两位
import type { CSSProperties } from 'react';

export function isImageAvatar(avatar?: string | null) {
  return !!avatar && (avatar.startsWith('/uploads/') || avatar.startsWith('http'));
}

export default function UserAvatar({
  name,
  avatar,
  className = '',
  style,
  fallback = '#F7C948',
  textClassName = '',
}: {
  name: string;
  avatar?: string | null;
  className?: string;
  style?: CSSProperties;
  fallback?: string;
  textClassName?: string;
}) {
  if (isImageAvatar(avatar)) {
    return (
      <img
        src={avatar as string}
        alt={name}
        className={`object-cover ${className}`}
        style={style}
      />
    );
  }

  return (
    <div
      className={`flex items-center justify-center text-white overflow-hidden ${className}`}
      style={{ background: avatar ?? fallback, ...style }}
    >
      <span className={textClassName}>{name.slice(-2)}</span>
    </div>
  );
}
