const avatarCount = 8;

/**
 * The avatar to show for someone: their own choice, or one of the app's avatars picked from their account
 * so that a group of newcomers doesn't all share one face. The same person always gets the same one.
 */
export function avatarOf(userId: string, avatar: string | null) {
  if (avatar) return avatar;
  const sum = [...userId].reduce((total, character) => total + character.charCodeAt(0), 0);
  return `avatar-${(sum % avatarCount) + 1}`;
}
