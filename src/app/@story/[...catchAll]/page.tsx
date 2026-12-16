// Any other page clears the story slot: without this, a soft navigation from a story to the work's
// full page kept the story drawn over it (a parallel slot keeps its last page on soft navigation;
// node_modules/next/dist/docs/app/api-reference/file-conventions/parallel-routes.md "Modals").
export default function NoStory() {
  return null;
}
