export interface User {
  id: string;
  username: string;
  avatar_url: string | null;
  city: string | null;
  bio: string | null;
  avg_rating: number;
  total_swaps: number;
  created_at: string;
}
