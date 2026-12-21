import { VisitScreen } from '@/components/friends/VisitScreen';

export default async function Page({ params }: { params: Promise<{ uid: string }> }) {
  const { uid } = await params;
  return <VisitScreen uid={uid} />;
}
