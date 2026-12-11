// While a story's parts are drawn on the server, its frame shows at once (a soft navigation only:
// this route is never loaded directly, so no 404 status depends on it).

import { StorySkeleton } from '@/components/story/StorySkeleton';

export default function Loading() {
  return <StorySkeleton />;
}
