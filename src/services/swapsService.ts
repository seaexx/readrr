import { supabase } from '../config/supabase';
import { Swap, SwapEndReason, SwapOffer, VenueCategory } from '../models/Swap';
import { sendPushNotification } from './notificationsService';

// Check if user can request a swap for a post
export async function canRequestSwap(userId: string, postId: string): Promise<boolean> {
  const { data, error } = await supabase.rpc('can_request_swap', {
    user_uuid: userId,
    post_uuid: postId,
  });

  if (error) {
    console.error('Error checking swap eligibility:', error);
    return false;
  }

  return data === true;
}

// Create a new swap request
export async function createSwapRequest(
  requesterId: string,
  ownerId: string,
  postId: string,
  message?: string,
  offer?: SwapOffer | null
): Promise<Swap> {
  const { data, error } = await supabase
    .from('swaps')
    .insert({
      requester_id: requesterId,
      owner_id: ownerId,
      post_id: postId,
      request_message: message || null,
      ...(offer && {
        offered_post_id: offer.postId ?? null,
        offered_title: offer.title,
        offered_author: offer.author ?? null,
        offered_cover_url: offer.coverUrl ?? null,
      }),
      status: 'pending',
    })
    .select()
    .single();

  if (error) throw error;

  // Notify the post owner
  const [{ data: post }, { data: requester }] = await Promise.all([
    supabase.from('posts').select('title').eq('id', postId).single(),
    supabase.from('users').select('username').eq('id', requesterId).single(),
  ]);

  if (data && post && requester) {
    sendPushNotification(
      ownerId,
      'New swap request!',
      offer
        ? `@${requester.username} offers "${offer.title}" for "${post.title}"`
        : `@${requester.username} wants to swap for "${post.title}"`,
      { type: 'swap_request', swapId: data.id, postId }
    ).catch(() => {});
  }

  return data;
}

// Get swaps received by user (as owner)
export async function getReceivedSwaps(userId: string): Promise<Swap[]> {
  const { data, error } = await supabase
    .from('swaps')
    .select(`
      *,
      requester:users!swaps_requester_id_fkey(id, username, avatar_url),
      post:posts(id, title, author, cover_image_url, image_url, swap_type),
      messages(created_at)
    `)
    .eq('owner_id', userId)
    .in('status', ['pending', 'accepted'])
    .order('created_at', { ascending: false })
    .order('created_at', { referencedTable: 'messages', ascending: false })
    .limit(1, { referencedTable: 'messages' });

  if (error) throw error;
  return data || [];
}

// Get swaps sent by user (as requester)
export async function getSentSwaps(userId: string): Promise<Swap[]> {
  const { data, error } = await supabase
    .from('swaps')
    .select(`
      *,
      owner:users!swaps_owner_id_fkey(id, username, avatar_url),
      post:posts(id, title, author, cover_image_url, image_url, swap_type),
      messages(created_at)
    `)
    .eq('requester_id', userId)
    .in('status', ['pending', 'accepted'])
    .order('created_at', { ascending: false })
    .order('created_at', { referencedTable: 'messages', ascending: false })
    .limit(1, { referencedTable: 'messages' });

  if (error) throw error;
  return data || [];
}

// Get a single swap by ID
export async function getSwap(swapId: string): Promise<Swap | null> {
  const { data, error } = await supabase
    .from('swaps')
    .select(`
      *,
      requester:users!swaps_requester_id_fkey(id, username, avatar_url, city),
      owner:users!swaps_owner_id_fkey(id, username, avatar_url, city),
      post:posts(id, title, author, cover_image_url, image_url, availability, swap_type)
    `)
    .eq('id', swapId)
    .single();

  if (error) {
    console.error('Error getting swap:', error);
    return null;
  }
  return data;
}

// Accept a swap request (owner only)
export async function acceptSwap(swapId: string): Promise<void> {
  const { error } = await supabase
    .from('swaps')
    .update({
      status: 'accepted',
      accepted_at: new Date().toISOString(),
    })
    .eq('id', swapId);

  if (error) throw error;

  // Notify the requester
  const { data: swap } = await supabase
    .from('swaps')
    .select('requester_id, owner:users!swaps_owner_id_fkey(username)')
    .eq('id', swapId)
    .single();

  if (swap) {
    sendPushNotification(
      swap.requester_id,
      'Swap accepted!',
      `@${(swap.owner as any)?.username} accepted your swap request`,
      { type: 'swap_accepted', swapId }
    ).catch(() => {});
  }
}

// Decline a swap request (owner only)
export async function declineSwap(swapId: string): Promise<void> {
  const { error } = await supabase
    .from('swaps')
    .update({ status: 'declined' })
    .eq('id', swapId);

  if (error) throw error;
}

// Cancel a swap request (requester only)
export async function cancelSwap(swapId: string): Promise<void> {
  const { error } = await supabase
    .from('swaps')
    .update({ status: 'cancelled' })
    .eq('id', swapId);

  if (error) throw error;
}

// Confirm the current user's side of a swap. The DB works out which side the
// caller is on, and completes the swap + marks the post swapped atomically
// once both have confirmed (021_swap_completion.sql).
export async function confirmSwapComplete(swapId: string): Promise<{ bothConfirmed: boolean }> {
  const { data, error } = await supabase.rpc('confirm_swap_complete', {
    swap_uuid: swapId,
  });

  if (error) throw error;
  return { bothConfirmed: data === true };
}

// End an accepted swap that isn't going to happen. The reason is stored where
// the other person can't read it (026_end_swap.sql).
export async function endSwap(swapId: string, reason: SwapEndReason): Promise<void> {
  const { error } = await supabase.rpc('end_swap', { swap_uuid: swapId, end_reason: reason });
  if (error) throw error;
}

// Answer "still swapping?" with yes. Any update to the row restarts the quiet
// period for both people.
export async function keepSwapOpen(swapId: string): Promise<void> {
  const { error } = await supabase
    .from('swaps')
    .update({ updated_at: new Date().toISOString() })
    .eq('id', swapId);
  if (error) throw error;
}

// Check if user has pending swap request for a post
export async function hasPendingRequest(userId: string, postId: string): Promise<boolean> {
  const { data, error } = await supabase
    .from('swaps')
    .select('id')
    .eq('requester_id', userId)
    .eq('post_id', postId)
    .eq('status', 'pending')
    .maybeSingle();

  if (error) {
    console.error('Error checking pending request:', error);
    return false;
  }

  return data !== null;
}

// Propose a meetup location (or counter-propose by overwriting)
export async function proposeMeetup(
  swapId: string,
  proposedById: string,
  venueName: string,
  venueCategory: VenueCategory,
  venueAddress?: string
): Promise<void> {
  const { error } = await supabase
    .from('swaps')
    .update({
      meetup_status: 'proposed',
      meetup_proposed_by: proposedById,
      meetup_venue_name: venueName,
      meetup_venue_category: venueCategory,
      meetup_venue_address: venueAddress || null,
      meetup_proposed_at: new Date().toISOString(),
      meetup_agreed_at: null,
    })
    .eq('id', swapId);

  if (error) throw error;

  // Notify the other party
  const { data: swap } = await supabase
    .from('swaps')
    .select('requester_id, owner_id, proposer:users!swaps_meetup_proposed_by_fkey(username)')
    .eq('id', swapId)
    .single();

  if (swap) {
    const toUserId = swap.requester_id === proposedById ? swap.owner_id : swap.requester_id;
    sendPushNotification(
      toUserId,
      'Meetup suggested',
      `@${(swap.proposer as any)?.username} suggested ${venueName} as a meetup spot`,
      { type: 'meetup_proposed', swapId }
    ).catch(() => {});
  }
}

// Accept the proposed meetup location
export async function acceptMeetup(swapId: string): Promise<void> {
  const { error } = await supabase
    .from('swaps')
    .update({
      meetup_status: 'agreed',
      meetup_agreed_at: new Date().toISOString(),
    })
    .eq('id', swapId);

  if (error) throw error;

  // Notify the proposer
  const { data: swap } = await supabase
    .from('swaps')
    .select('meetup_proposed_by, meetup_venue_name, accepter:users!swaps_owner_id_fkey(username)')
    .eq('id', swapId)
    .single();

  if (swap?.meetup_proposed_by) {
    sendPushNotification(
      swap.meetup_proposed_by,
      'Meetup confirmed',
      `Your suggested meetup at ${swap.meetup_venue_name} was accepted!`,
      { type: 'meetup_confirmed', swapId }
    ).catch(() => {});
  }
}

// Reset meetup back to none (either party can clear)
export async function clearMeetup(swapId: string): Promise<void> {
  const { error } = await supabase
    .from('swaps')
    .update({
      meetup_status: 'none',
      meetup_proposed_by: null,
      meetup_venue_name: null,
      meetup_venue_category: null,
      meetup_venue_address: null,
      meetup_proposed_at: null,
      meetup_agreed_at: null,
    })
    .eq('id', swapId);

  if (error) throw error;
}

// Get unread message count for a swap
export async function getUnreadCount(swapId: string, userId: string): Promise<number> {
  const { data, error } = await supabase.rpc('get_unread_count', {
    swap_uuid: swapId,
    user_uuid: userId,
  });

  if (error) {
    console.error('Error getting unread count:', error);
    return 0;
  }

  return data || 0;
}

// How many swaps hang off a post, and whether any have chat history. Used to
// warn before deleting a swap listing — a hard delete cascades the swaps AND
// their messages, wiping the conversation for both people.
export async function getPostSwapImpact(
  postId: string
): Promise<{ swapCount: number; hasChat: boolean }> {
  const { count: swapCount } = await supabase
    .from('swaps')
    .select('*', { count: 'exact', head: true })
    .eq('post_id', postId);

  if (!swapCount) return { swapCount: 0, hasChat: false };

  const { data: swaps } = await supabase.from('swaps').select('id').eq('post_id', postId);
  const swapIds = (swaps || []).map((s) => s.id);
  let hasChat = false;
  if (swapIds.length > 0) {
    const { count: msgCount } = await supabase
      .from('messages')
      .select('*', { count: 'exact', head: true })
      .in('swap_id', swapIds);
    hasChat = (msgCount || 0) > 0;
  }
  return { swapCount, hasChat };
}
