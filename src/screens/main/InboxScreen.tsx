import { useState, useEffect, useCallback } from 'react';
import { View, Text, FlatList, TouchableOpacity, Alert, RefreshControl } from 'react-native';
import SafeAreaView from '../../components/SafeAreaView';
import { useRoute, useFocusEffect } from '@react-navigation/native';
import { supabase } from '../../config/supabase';
import { WarningCircle, Envelope } from 'phosphor-react-native';
import { fonts } from '../../theme/fonts';
import { useThemeColors } from '../../theme/colors';
import { useAuthStore } from '../../store/authStore';
import { getCached, setCached } from '../../utils/memoryCache';
import { Swap } from '../../models/Swap';
import { getReceivedSwaps, getSentSwaps, acceptSwap, declineSwap } from '../../services/swapsService';
import Avatar from '../../components/Avatar';
import BookCover from '../../components/BookCover';
import LoadingSpinner from '../../components/LoadingSpinner';
import { getBlockedUserIds } from '../../services/blockService';
import { isSwapQuiet } from '../../utils/swapActivity';

interface Props {
  navigation: any;
}

export default function InboxScreen({ navigation }: Props) {
  const ink = useThemeColors();
  const route = useRoute();
  const initialTab = (route.params as any)?.tab || 'received';
  const session = useAuthStore((state) => state.session);

  const [activeTab, setActiveTab] = useState<'received' | 'sent'>(initialTab);
  const cacheKey = `inbox:${session?.user.id}`;
  const cachedInbox = getCached<{ received: Swap[]; sent: Swap[] }>(cacheKey);
  const [receivedSwaps, setReceivedSwaps] = useState<Swap[]>(cachedInbox?.received ?? []);
  const [sentSwaps, setSentSwaps] = useState<Swap[]>(cachedInbox?.sent ?? []);
  const [loading, setLoading] = useState(!cachedInbox);
  const [error, setError] = useState<string | null>(null);
  const [refreshing, setRefreshing] = useState(false);

  useFocusEffect(
    useCallback(() => {
      loadSwaps();
    }, [session])
  );

  useEffect(() => {
    if (!session?.user.id) return;

    // Subscribe to real-time updates for new swaps
    const channel = supabase
      .channel('swaps-inbox')
      .on(
        'postgres_changes',
        {
          event: '*',
          schema: 'public',
          table: 'swaps',
          filter: `owner_id=eq.${session.user.id}`,
        },
        () => {
          loadSwaps();
        }
      )
      .on(
        'postgres_changes',
        {
          event: '*',
          schema: 'public',
          table: 'swaps',
          filter: `requester_id=eq.${session.user.id}`,
        },
        () => {
          loadSwaps();
        }
      )
      .subscribe();

    return () => {
      supabase.removeChannel(channel);
    };
  }, [session]);

  const loadSwaps = async () => {
    if (!session?.user.id) return;

    try {
      const [received, sent, blockedIds] = await Promise.all([
        getReceivedSwaps(session.user.id),
        getSentSwaps(session.user.id),
        getBlockedUserIds(session.user.id),
      ]);
      const blockedSet = new Set(blockedIds);
      const visibleReceived = received.filter((s) => !blockedSet.has(s.requester_id));
      const visibleSent = sent.filter((s) => !blockedSet.has(s.owner_id));
      setReceivedSwaps(visibleReceived);
      setSentSwaps(visibleSent);
      setCached(cacheKey, { received: visibleReceived, sent: visibleSent });
      setError(null);
    } catch (err: any) {
      console.error('Error loading swaps:', err);
      setError(err?.message || 'Failed to load inbox. Pull to retry.');
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  };

  const handleRefresh = () => {
    setRefreshing(true);
    loadSwaps();
  };

  const handleAccept = async (swap: Swap) => {
    Alert.alert(
      'Accept Swap Request',
      swap.offered_title
        ? `Swap "${swap.post?.title}" for @${swap.requester?.username}'s "${swap.offered_title}"?`
        : `Accept swap request from @${swap.requester?.username}?`,
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Accept',
          onPress: async () => {
            try {
              await acceptSwap(swap.id);
              loadSwaps();
              navigation.navigate('Chat', { swapId: swap.id });
            } catch (error) {
              console.error('Error accepting swap:', error);
              Alert.alert('Error', 'Failed to accept swap request');
            }
          },
        },
      ]
    );
  };

  const handleDecline = async (swap: Swap) => {
    Alert.alert(
      'Decline Swap Request',
      `Decline swap request from @${swap.requester?.username}?`,
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Decline',
          style: 'destructive',
          onPress: async () => {
            try {
              await declineSwap(swap.id);
              loadSwaps();
            } catch (error) {
              console.error('Error declining swap:', error);
              Alert.alert('Error', 'Failed to decline swap request');
            }
          },
        },
      ]
    );
  };

  const handleSwapPress = (swap: Swap) => {
    if (swap.status === 'accepted') {
      navigation.navigate('Chat', { swapId: swap.id });
    }
  };

  // The book put up in return. Tappable when it's a listing, so the owner can
  // check its condition and photo before accepting.
  const renderOffer = (swap: Swap, label: string) => {
    if (!swap.offered_title) {
      return swap.status === 'pending' && swap.post?.swap_type === 'trade' && label === 'Offering' ? (
        <Text style={{ fontSize: 13, color: ink.muted, marginTop: 4 }}>No book offered yet</Text>
      ) : null;
    }
    const postId = swap.offered_post_id;
    return (
      <TouchableOpacity
        disabled={!postId}
        onPress={() => navigation.navigate('BookDetail', { postId })}
        style={{ flexDirection: 'row', alignItems: 'center', gap: 8, marginTop: 8, padding: 8, borderRadius: 8, backgroundColor: ink.isDark ? '#111827' : ink.surface }}
      >
        <BookCover coverUrl={swap.offered_cover_url ?? undefined} width={28} height={40} style={{ borderRadius: 3 }} />
        <View style={{ flex: 1 }}>
          <Text style={{ fontSize: 12, color: ink.muted }}>{label}</Text>
          <Text style={{ fontSize: 14, fontWeight: '600', color: ink.strong }} numberOfLines={1}>{swap.offered_title}</Text>
        </View>
        {postId && <Text style={{ fontSize: 13, color: '#38B6FF' }}>View</Text>}
      </TouchableOpacity>
    );
  };

  const renderReceivedItem = ({ item: swap }: { item: Swap }) => (
    <TouchableOpacity
      onPress={() => handleSwapPress(swap)}
      disabled={swap.status === 'pending'}
      className="bg-white dark:bg-gray-800 mx-4 my-2 p-4 rounded-xl"
      style={{ shadowColor: '#000', shadowOpacity: 0.05, shadowRadius: 10, elevation: 2 }}
    >
      <View className="flex-row">
        {/* Book Cover */}
        <BookCover
          coverUrl={swap.post?.cover_image_url || swap.post?.image_url}
          width={60}
          height={84}
          style={{ borderRadius: 6 }}
        />

        {/* Info */}
        <View className="flex-1 ml-3">
          <View className="flex-row items-center mb-1">
            <Avatar
              avatarUrl={swap.requester?.avatar_url}
              username={swap.requester?.username || 'User'}
              size={24}
            />
            <Text style={{ fontSize: 15, fontWeight: '600', marginLeft: 8, color: ink.heading }}>
              @{swap.requester?.username}
            </Text>
            {swap.status === 'accepted' && (
              <View className="bg-green-100 dark:bg-green-950 px-2 py-0.5 rounded-full ml-2">
                <Text style={{ fontSize: 12, color: ink.isDark ? '#86efac' : '#15803d' }}>Active</Text>
              </View>
            )}
          </View>

          <Text style={{ fontSize: 14, color: ink.body }} numberOfLines={1}>
            {swap.post?.title}
          </Text>

          {renderOffer(swap, 'Offering')}

          {swap.request_message && (
            <Text style={{ fontSize: 13, color: ink.muted, marginTop: 4 }} numberOfLines={2}>
              "{swap.request_message}"
            </Text>
          )}
        </View>
      </View>

      {/* Actions for pending */}
      {swap.status === 'pending' && (
        <View className="flex-row mt-4 gap-3">
          <TouchableOpacity
            onPress={() => handleDecline(swap)}
            className="flex-1 py-2.5 rounded-lg bg-gray-100 dark:bg-gray-700"
          >
            <Text style={{ fontSize: 15, fontWeight: '600', color: ink.muted, textAlign: 'center' }}>
              Decline
            </Text>
          </TouchableOpacity>
          <TouchableOpacity
            onPress={() => handleAccept(swap)}
            className="flex-1 py-2.5 rounded-lg bg-green-500"
          >
            <Text style={{ fontSize: 15, fontWeight: '600', color: '#fff', textAlign: 'center' }}>
              Accept
            </Text>
          </TouchableOpacity>
        </View>
      )}

      {/* Tap to chat hint for accepted */}
      {swap.status === 'accepted' && (
        <View className="mt-3 pt-3 border-t border-gray-100 dark:border-gray-700">
          <Text style={{ fontSize: 13, color: '#38B6FF', textAlign: 'center' }}>
            {isSwapQuiet(swap.updated_at, swap.messages?.[0]?.created_at)
              ? 'Quiet for a week. Still swapping? →'
              : 'Tap to open chat →'}
          </Text>
        </View>
      )}
    </TouchableOpacity>
  );

  const renderSentItem = ({ item: swap }: { item: Swap }) => (
    <TouchableOpacity
      onPress={() => handleSwapPress(swap)}
      disabled={swap.status === 'pending'}
      className="bg-white dark:bg-gray-800 mx-4 my-2 p-4 rounded-xl"
      style={{ shadowColor: '#000', shadowOpacity: 0.05, shadowRadius: 10, elevation: 2 }}
    >
      <View className="flex-row">
        {/* Book Cover */}
        <BookCover
          coverUrl={swap.post?.cover_image_url || swap.post?.image_url}
          width={60}
          height={84}
          style={{ borderRadius: 6 }}
        />

        {/* Info */}
        <View className="flex-1 ml-3">
          <View className="flex-row items-center mb-1">
            <Avatar
              avatarUrl={swap.owner?.avatar_url}
              username={swap.owner?.username || 'User'}
              size={24}
            />
            <Text style={{ fontSize: 15, fontWeight: '600', marginLeft: 8, color: ink.heading }}>
              @{swap.owner?.username}
            </Text>
            <View
              className={`px-2 py-0.5 rounded-full ml-2 ${
                swap.status === 'pending' ? 'bg-yellow-100 dark:bg-yellow-950' : 'bg-green-100 dark:bg-green-950'
              }`}
            >
              <Text
                style={{
                  fontSize: 12,
                  color: swap.status === 'pending' ? (ink.isDark ? '#fcd34d' : '#92400e') : (ink.isDark ? '#86efac' : '#15803d'),
                }}
              >
                {swap.status === 'pending' ? 'Pending' : 'Accepted'}
              </Text>
            </View>
          </View>

          <Text style={{ fontSize: 14, color: ink.body }} numberOfLines={1}>
            {swap.post?.title}
          </Text>

          {renderOffer(swap, 'You offered')}

          {swap.request_message && (
            <Text style={{ fontSize: 13, color: ink.muted, marginTop: 4 }} numberOfLines={2}>
              Your message: "{swap.request_message}"
            </Text>
          )}
        </View>
      </View>

      {/* Status hint */}
      {swap.status === 'pending' && (
        <View className="mt-3 pt-3 border-t border-gray-100 dark:border-gray-700">
          <Text style={{ fontSize: 13, color: ink.muted, textAlign: 'center' }}>
            Waiting for response...
          </Text>
        </View>
      )}

      {swap.status === 'accepted' && (
        <View className="mt-3 pt-3 border-t border-gray-100 dark:border-gray-700">
          <Text style={{ fontSize: 13, color: '#38B6FF', textAlign: 'center' }}>
            {isSwapQuiet(swap.updated_at, swap.messages?.[0]?.created_at)
              ? 'Quiet for a week. Still swapping? →'
              : 'Tap to open chat →'}
          </Text>
        </View>
      )}
    </TouchableOpacity>
  );

  const currentSwaps = activeTab === 'received' ? receivedSwaps : sentSwaps;
  const pendingCount = receivedSwaps.filter((s) => s.status === 'pending').length;

  if (loading) {
    return <LoadingSpinner fullScreen />;
  }

  if (error) {
    return (
      <SafeAreaView className="flex-1 bg-white dark:bg-gray-900 items-center justify-center px-8">
        <WarningCircle size={48} color="#ef4444" weight="duotone" style={{ marginBottom: 16 }} />
        <Text style={{ fontSize: 16, color: ink.body, fontWeight: '600', textAlign: 'center', marginBottom: 4 }}>Couldn't load inbox</Text>
        <Text style={{ fontSize: 14, color: ink.muted, textAlign: 'center', marginBottom: 16 }}>{error}</Text>
        <TouchableOpacity onPress={() => { setError(null); loadSwaps(); }} className="bg-primary px-6 py-3 rounded-xl">
          <Text style={{ color: '#fff', fontWeight: '600' }}>Try Again</Text>
        </TouchableOpacity>
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView className="flex-1 bg-gray-50 dark:bg-gray-900">
      {/* Header */}
      <View className="px-4 pt-2 pb-4 bg-white dark:bg-gray-900">
        <Text style={{ fontSize: 30, fontFamily: fonts.serifSemiBold, color: ink.heading }}>Inbox</Text>
      </View>

      {/* Tabs */}
      <View className="flex-row bg-white dark:bg-gray-900 border-b border-gray-200 dark:border-gray-700">
        <TouchableOpacity
          onPress={() => setActiveTab('received')}
          className={`flex-1 py-3 ${activeTab === 'received' ? 'border-b-2 border-blue-500' : ''}`}
        >
          <View className="flex-row justify-center items-center">
            <Text
              style={{
                fontSize: 15,
                fontWeight: activeTab === 'received' ? '600' : '400',
                color: activeTab === 'received' ? '#38B6FF' : ink.muted,
              }}
            >
              Received
            </Text>
            {pendingCount > 0 && (
              <View className="bg-red-500 rounded-full ml-2 px-1.5 py-0.5 min-w-[20px]">
                <Text style={{ fontSize: 12, color: '#fff', textAlign: 'center', fontWeight: '600' }}>
                  {pendingCount}
                </Text>
              </View>
            )}
          </View>
        </TouchableOpacity>
        <TouchableOpacity
          onPress={() => setActiveTab('sent')}
          className={`flex-1 py-3 ${activeTab === 'sent' ? 'border-b-2 border-blue-500' : ''}`}
        >
          <Text
            style={{
              fontSize: 15,
              fontWeight: activeTab === 'sent' ? '600' : '400',
              color: activeTab === 'sent' ? '#38B6FF' : ink.muted,
              textAlign: 'center',
            }}
          >
            Sent
          </Text>
        </TouchableOpacity>
      </View>

      {/* List */}
      <FlatList
        data={currentSwaps}
        keyExtractor={(item) => item.id}
        renderItem={activeTab === 'received' ? renderReceivedItem : renderSentItem}
        contentContainerStyle={{ paddingVertical: 8 }}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={handleRefresh} />}
        ListEmptyComponent={
          <View className="flex-1 items-center justify-center py-20">
            <Envelope size={48} color={ink.subtle} weight="duotone" />
            <Text style={{ fontSize: 17, fontWeight: '600', color: ink.body }}>
              {activeTab === 'received' ? 'No swap requests yet' : 'No requests sent'}
            </Text>
            <Text style={{ fontSize: 15, color: ink.muted, marginTop: 4, textAlign: 'center', paddingHorizontal: 40 }}>
              {activeTab === 'received'
                ? 'When someone wants to swap for your books, you\'ll see their requests here'
                : 'Browse books and request swaps to see them here'}
            </Text>
          </View>
        }
      />
    </SafeAreaView>
  );
}
