// A work's story opened from inside the app (the stories pane, a pin on the map): drawn over the
// page that stays under it, with the story's own address, so the phone's Back closes it
// (docs/DESIGN.md "Stories"). A reload of that address shows src/app/s/[recordId] instead.

import { Story } from '@/components/story/Story';

function decode(s: string): string {
  try {
    return decodeURIComponent(s);
  } catch {
    return s;
  }
}

export default async function StoryOverlay({ params }: { params: Promise<{ recordId: string }> }) {
  const { recordId } = await params;
  return <Story recordId={decode(recordId)} mode="overlay" />;
}
