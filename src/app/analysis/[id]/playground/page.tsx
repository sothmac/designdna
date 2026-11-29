import { PlaygroundLoader } from "@/features/playground/playground";
export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return <PlaygroundLoader id={id} />;
}
