import type { Metadata } from 'next';

import { ProfileView } from '@/components/ProfileView';
import { getUser } from '@/lib/mock/db';

interface Props {
  params: { username: string };
}

export function generateMetadata({ params }: Props): Metadata {
  const cleanUsername = (params.username || '').replace(/^@/, '');
  const user = getUser(cleanUsername);
  if (!user) return { title: 'Profile · Xhare' };
  return {
    title: `${user.displayName} (@${user.username})`,
    description: user.bio,
    openGraph: {
      title: user.displayName,
      description: user.bio,
      type: 'profile',
      images: [{ url: user.avatarUrl }],
    },
  };
}

export default function ProfilePage({ params }: Props) {
  const cleanUsername = (params.username || '').replace(/^@/, '');
  const user = getUser(cleanUsername);
  return <ProfileView username={user?.username ?? cleanUsername} />;
}