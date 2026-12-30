export type SwapStatus = 'pending' | 'accepted' | 'declined' | 'completed' | 'cancelled';
export type SwapEndReason = 'wrong_book' | 'no_time' | 'no_reply' | 'changed_mind';
export type MeetupStatus = 'none' | 'proposed' | 'agreed';
export type VenueCategory =
  | 'coffee_shop'
  | 'library'
  | 'bookshop'
  | 'bar'
  | 'book_club'
  | 'community_space'
  | 'other';

// The book a requester puts up for a trade. postId is set when it's one of their
// own listings, and left out when they searched for it.
export interface SwapOffer {
  postId?: string;
  title: string;
  author?: string | null;
  coverUrl?: string | null;
}

export interface Swap {
  id: string;
  requester_id: string;
  owner_id: string;
  post_id: string;
  status: SwapStatus;
  request_message?: string;
  offered_post_id?: string | null;
  offered_title?: string | null; // null = not said, or "not sure yet"
  offered_author?: string | null;
  offered_cover_url?: string | null;
  requester_confirmed_complete: boolean;
  owner_confirmed_complete: boolean;
  created_at: string;
  updated_at: string;
  accepted_at?: string;
  completed_at?: string;
  ended_by?: string | null; // set when an accepted swap was ended without swapping
  ended_at?: string | null;

  // Meetup location coordination
  meetup_status: MeetupStatus;
  meetup_proposed_by?: string | null;
  meetup_venue_name?: string | null;
  meetup_venue_address?: string | null;
  meetup_venue_category?: VenueCategory | null;
  meetup_proposed_at?: string | null;
  meetup_agreed_at?: string | null;

  // Joined data
  requester?: {
    id: string;
    username: string;
    avatar_url?: string;
    city?: string | null;
  };
  owner?: {
    id: string;
    username: string;
    avatar_url?: string;
    city?: string | null;
  };
  post?: {
    id: string;
    title: string;
    author?: string;
    cover_image_url?: string;
    image_url?: string;
    availability?: string;
    swap_type?: string;
  };
  messages?: { created_at: string }[]; // inbox only: just the latest
  unread_count?: number;
}
