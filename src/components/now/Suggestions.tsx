'use client';

// Pages to follow (SPEC A12, card C6 fills this in): offices, firms and places near the map's
// place. NowView already gives it its two places: at the top when nothing is followed, after the
// second item otherwise. Until C6 it shows nothing.

export interface SuggestionsProps {
  /** The map's place ("BD" for the country). */
  placeId: string;
}

export function Suggestions(props: SuggestionsProps) {
  void props;
  return null;
}
