// SLOT — owner: the contributions session (dev port 3246). The props are final; replace the body.
// TODO(contrib): approved citizens' photos (before / during / after), pins and reports of a work,
// plus the visitor's own pending items marked as such. Renders nothing until there is something
// approved to show (user content is invisible until a moderator approves it).

export interface CitizenMediaProps {
  /** `pub.work.work_id`; app tables key by record id, so look the members up with getWork(). */
  workId: string;
  className?: string;
}

export async function CitizenMedia(props: CitizenMediaProps) {
  void props;
  return null;
}
