// The rules for posts by which one can be taken down (docs/specs/network-3-posts/SPEC.md §7, "The rules
// for posts"), by the key that app.post.removed_rule, app.post_comment.removed_rule and
// app.member_notice.rule keep. In words: `posts.rule.<key>`, one sentence that says the rule.
// Being about an election is in none of them (C49).

export const RULE_KEYS = ['subject', 'private', 'hate', 'pretend', 'photo', 'crime'] as const;
export type RuleKey = (typeof RULE_KEYS)[number];

export function isRuleKey(value: string): value is RuleKey {
  return (RULE_KEYS as readonly string[]).includes(value);
}
