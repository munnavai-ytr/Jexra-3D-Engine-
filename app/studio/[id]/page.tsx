import { StudioWorkspace } from '@/components/StudioWorkspace';

interface StudioPageProps {
  params: Promise<{ id: string }>;
}

export default async function StudioPage({ params }: StudioPageProps) {
  const { id } = await params;
  return <StudioWorkspace projectId={id} />;
}
