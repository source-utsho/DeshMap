// SLOT — owner: the AI-text session (dev port 3248). The props are final; replace the body.
// TODO(ai): read app.ai_text for the record (docs/SPEC.md §13) and show "What this means",
// labelled as machine-written, in the page's language. Renders nothing while there is no text.

export interface AiExplanationProps {
  /** The work's record id (the anchor; any member's id resolves to the same work). */
  recordId: string;
  className?: string;
}

export async function AiExplanation(props: AiExplanationProps) {
  void props;
  return null;
}
