import { Post } from '../models/Post';

// What a listing's owner would like in return, as separate lines to show.
// Null genres means they didn't say; an empty list means anything.
export function openToText(post: Pick<Post, 'open_to_genres' | 'open_to_note'>): { genres: string | null; note: string | null } {
  const genres = post.open_to_genres;
  return {
    genres: !genres ? null : genres.length === 0 ? 'Anything' : genres.join(', '),
    note: post.open_to_note?.trim() || null,
  };
}
