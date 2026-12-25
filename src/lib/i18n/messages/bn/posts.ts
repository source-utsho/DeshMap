// Words for reading posts (network step 3, docs/specs/network-3-posts): the post card and the lists,
// the strip, comments and likes, the lines of a hidden or removed post, "My page", the map's sheets.
//
// Each card adds its words under its own marker, so that cards built side by side do not meet. The
// words of SPEC §5 are part of a rule: copied exactly, and marked "SPEC §5". Not in CLIENT_NAMESPACES:
// a page's server part or a lazy part brings them.

export const posts = {
  // — card 2: posting: words, delete, limits —

  // — card 3: the strip and the page facts —
  // SPEC §5: “নথিতে: {facts}”. RecordStrip draws the facts after the colon.
  'strip.record': 'নথিতে:',
  // A work’s stage on the day of the post, after the stage it has now.
  'strip.thatDay': 'সেদিন: {stage}',

  // — card 4: reading posts —

  // — card 5: the post card and the pages —

  // — card 6: join before acting —

  // — card 7: the post sheet —

  // — card 8: photos on the server —

  // — card 9: the post camera and the member’s own blur —

  // — card 10: the camera-first flow —

  // — card 11: the old forms close —

  // — card 12: posts in the feed, the server —

  // — card 13: posts in the feed, the screen —

  // — card 14: comments and likes —

  // — card 15: My page and the way to it —

  // — card 16: latest posts on the map’s sheets —

  // — card 17: part 2 data, reports —

  // — card 18: reporting on screen, hidden lines —

  // — card 19: removal requests on the server —

  // — card 20: the removal form and the private link —

  // — card 21: blur requests —

  // — card 22: each moderator signs in as themselves —

  // — card 23: one queue on a phone —

  // — card 24: the item and the spot —

  // — card 25: the moderator’s acts on the server —

  // — card 26: the acts on screen —

  // — card 27: told and heard once —

  // — card 28: alerts at once —

  // — card 29: the hold —

  // — card 30: the rules for posts —

  // — card 31: Terms and Privacy —

  // — card 32: leaving, the member’s choice —

  // — card 33: docs —
} as const;
