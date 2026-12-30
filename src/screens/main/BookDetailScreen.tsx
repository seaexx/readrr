import { useState, useEffect } from 'react';
import { View, Text, ScrollView, TouchableOpacity, Alert, Dimensions, Modal, TextInput } from 'react-native';
import SafeAreaView from '../../components/SafeAreaView';
import { Image } from 'expo-image';
import { useRoute } from '@react-navigation/native';
import { supabase } from '../../config/supabase';
import { useAuthStore } from '../../store/authStore';
import { Post } from '../../models/Post';
import { SwapOffer } from '../../models/Swap';
import { canRequestSwap, createSwapRequest, hasPendingRequest } from '../../services/swapsService';
import { isBlocked } from '../../services/blockService';
import { promptSaveToShelf } from '../../utils/shelfPrompt';
import { getCachedPost, seedPostCache } from '../../utils/memoryCache';
import { isOnShelf } from '../../services/shelfService';
import { fonts } from '../../theme/fonts';
import { useThemeColors } from '../../theme/colors';
import Avatar from '../../components/Avatar';
import BookCover from '../../components/BookCover';
import LoadingSpinner from '../../components/LoadingSpinner';
import KeyboardAvoider from '../../components/KeyboardAvoider';
import BookFinder from '../../components/BookFinder';
import OfferPicker from '../../components/OfferPicker';
import { getAvailableListings } from '../../services/postsService';
import { openToText } from '../../utils/openTo';

const { width: SCREEN_WIDTH } = Dimensions.get('window');
const IMAGE_WIDTH = (SCREEN_WIDTH - 48) / 2; // Two images with padding and gap

interface Props {
  navigation: any;
}

export default function BookDetailScreen({ navigation }: Props) {
  const ink = useThemeColors();
  const route = useRoute();
  const { postId } = route.params as { postId: string };
  const session = useAuthStore((state) => state.session);

  // Render instantly from the list the user tapped; refresh below.
  const [post, setPost] = useState<Post | null>(() => getCachedPost<Post>(postId) ?? null);
  const [loading, setLoading] = useState(() => !getCachedPost(postId));
  const [canSwap, setCanSwap] = useState(false);
  const [checkingSwap, setCheckingSwap] = useState(true);
  const [showSwapModal, setShowSwapModal] = useState(false);
  const [swapMessage, setSwapMessage] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [myListings, setMyListings] = useState<Post[]>([]);
  const [offer, setOffer] = useState<SwapOffer | null>(null);
  const [offerUnsure, setOfferUnsure] = useState(false);
  const [findingOffer, setFindingOffer] = useState(false);

  useEffect(() => {
    loadPost();
  }, [postId]);

  const [saved, setSaved] = useState(false);

  useEffect(() => {
    checkSwapEligibility();
    if (post && session?.user.id) {
      isOnShelf(session.user.id, { isbn: post.isbn, title: post.title })
        .then(setSaved)
        .catch(() => {});
    }
  }, [post?.id, post?.availability, session?.user.id]);

  const checkSwapEligibility = async () => {
    // Wait for the post + session, keeping the spinner up. (Previously this
    // turned the spinner off before the post loaded, so "Swap request already
    // sent" flashed until the real check came back.)
    if (!post || !session?.user.id) return;
    setCheckingSwap(true);

    // Skip check if it's own post or not available
    if (post.user_id === session.user.id || post.availability !== 'available') {
      setCanSwap(false);
      setCheckingSwap(false);
      return;
    }

    try {
      const blocked = await isBlocked(session.user.id, post.user_id);
      if (blocked) {
        setCanSwap(false);
        setCheckingSwap(false);
        return;
      }
      const eligible = await canRequestSwap(session.user.id, post.id);
      setCanSwap(eligible);
    } catch (error) {
      console.error('Error checking swap eligibility:', error);
      setCanSwap(false);
    } finally {
      setCheckingSwap(false);
    }
  };

  const loadPost = async () => {
    try {
      const { data, error } = await supabase
        .from('posts')
        .select('*, user:users(id, username, avatar_url, city)')
        .eq('id', postId)
        .single();

      if (error) throw error;
      setPost(data);
      seedPostCache([data]);
    } catch (error) {
      console.error('Error loading post:', error);
      Alert.alert('Error', 'Failed to load book details');
      navigation.goBack();
    } finally {
      setLoading(false);
    }
  };

  // Lending and giving away don't ask for a book back. Listings from before swap
  // types existed count as trades.
  const isTrade = !post?.swap_type || post.swap_type === 'trade';
  const canSend = !submitting && (!isTrade || !!offer || offerUnsure);

  const handleUserPress = () => {
    if (!post?.user) return;

    if (post.user.id === session?.user.id) {
      navigation.navigate('MainTabs', { screen: 'Profile' });
    } else {
      navigation.navigate('OtherUserProfile', { userId: post.user.id });
    }
  };

  const handleRequestSwap = () => {
    setShowSwapModal(true);
    if (isTrade && session?.user.id) {
      getAvailableListings(session.user.id).then(setMyListings).catch(() => {});
    }
  };

  const submitSwapRequest = async () => {
    if (!post || !session?.user.id) return;

    setSubmitting(true);
    try {
      await createSwapRequest(
        session.user.id,
        post.user_id,
        post.id,
        swapMessage.trim() || undefined,
        isTrade ? offer : null
      );

      setShowSwapModal(false);
      setSwapMessage('');
      setOffer(null);
      setOfferUnsure(false);
      setCanSwap(false); // Can't request again

      Alert.alert(
        'Request Sent!',
        `Your swap request has been sent to @${post.user?.username}. You'll be notified when they respond.`,
        [
          {
            text: 'View Inbox',
            onPress: () => navigation.navigate('Inbox', { tab: 'sent' }),
          },
          { text: 'OK' },
        ]
      );
    } catch (error: any) {
      console.error('Error creating swap request:', error);
      Alert.alert('Error', error.message || 'Failed to send swap request');
    } finally {
      setSubmitting(false);
    }
  };

  if (loading || !post) {
    return <LoadingSpinner fullScreen />;
  }

  if (findingOffer) {
    return (
      <BookFinder
        title="Choose a Book to Offer"
        onSelect={(b) => {
          setOffer({ title: b.title, author: b.author, coverUrl: b.cover_image_url });
          setOfferUnsure(false);
          setFindingOffer(false);
          setShowSwapModal(true);
        }}
        onCancel={() => {
          setFindingOffer(false);
          setShowSwapModal(true);
        }}
      />
    );
  }

  const openTo = openToText(post);
  const isOwnPost = post.user_id === session?.user.id;
  const hasUserPhoto = !!post.image_url;
  const hasCoverUrl = !!post.cover_image_url;

  return (
    <SafeAreaView className="flex-1 bg-white dark:bg-gray-900">
      <ScrollView>
        {/* Header */}
        <View className="flex-row items-center px-4 py-3">
          <TouchableOpacity onPress={() => navigation.goBack()}>
            <Text style={{ fontSize: 16, color: '#38B6FF' }}>← Back</Text>
          </TouchableOpacity>
        </View>

        {/* Images - show both cover and user photo side by side for swaps */}
        {hasUserPhoto && hasCoverUrl ? (
          // Both images: show side by side
          <View className="flex-row justify-center px-4 py-2" style={{ gap: 12 }}>
            {/* Book Cover */}
            <View>
              <Text style={{ fontSize: 13, color: ink.muted, marginBottom: 6 }}>Book Cover</Text>
              <BookCover
                coverUrl={post.cover_image_url}
                width={IMAGE_WIDTH}
                height={IMAGE_WIDTH * 1.4}
                style={{ borderRadius: 8 }}
              />
            </View>
            {/* User's Photo */}
            <View>
              <Text style={{ fontSize: 13, color: ink.muted, marginBottom: 6 }}>Actual Book</Text>
              <Image
                source={{ uri: post.image_url! }}
                style={{ width: IMAGE_WIDTH, height: IMAGE_WIDTH * 1.4, borderRadius: 8 }}
                contentFit="cover"
              />
            </View>
          </View>
        ) : hasUserPhoto ? (
          // Only user photo
          <Image
            source={{ uri: post.image_url! }}
            style={{ width: '100%', height: 350 }}
            contentFit="cover"
          />
        ) : (
          // Only a book cover — center it at natural 2:3 proportions on a soft
          // backdrop instead of stretching it full-bleed (which distorts it).
          <View style={{ backgroundColor: ink.hairline, paddingVertical: 28, alignItems: 'center' }}>
            <View
              style={{
                borderRadius: 10,
                backgroundColor: ink.isDark ? '#1f2937' : '#fff',
                shadowColor: '#1e293b',
                shadowOffset: { width: 0, height: 6 },
                shadowOpacity: ink.isDark ? 0.4 : 0.18,
                shadowRadius: 12,
                elevation: 5,
              }}
            >
              <BookCover
                coverUrl={post.cover_image_url}
                width={Math.round(SCREEN_WIDTH * 0.5)}
                height={Math.round(SCREEN_WIDTH * 0.75)}
                style={{ borderRadius: 10 }}
              />
            </View>
          </View>
        )}

        {/* Book Info */}
        <View className="px-6 py-4">
          <Text style={{ fontSize: 26, fontFamily: fonts.serifSemiBold, color: ink.heading, marginBottom: 4 }}>{post.title}</Text>
          {post.author && (
            <Text style={{ fontSize: 17, color: ink.secondary, marginBottom: 16 }}>{post.author}</Text>
          )}

          {/* Tags */}
          <View className="flex-row flex-wrap mb-4">
            {post.condition && (
              <View className="bg-gray-100 dark:bg-gray-800 px-3 py-1.5 rounded-full mr-2 mb-2">
                <Text style={{ fontSize: 15, color: ink.body }} className="capitalize">
                  {post.condition.replace('_', ' ')}
                </Text>
              </View>
            )}
            {post.genre && (
              <View className="bg-gray-100 dark:bg-gray-800 px-3 py-1.5 rounded-full mr-2 mb-2">
                <Text style={{ fontSize: 15, color: ink.body }}>{post.genre}</Text>
              </View>
            )}
            {post.swap_type && (
              <View className="bg-blue-100 px-3 py-1.5 rounded-full mb-2">
                <Text style={{ fontSize: 15, color: '#1d4ed8' }} className="capitalize">{post.swap_type}</Text>
              </View>
            )}
          </View>

          {/* Open to */}
          {isTrade && (openTo.genres || openTo.note) && (
            <View style={{ backgroundColor: ink.surface, borderRadius: 12, padding: 14, marginBottom: 16 }}>
              <Text style={{ fontSize: 13, color: ink.muted, marginBottom: 4 }}>Open to</Text>
              {openTo.genres && <Text style={{ fontSize: 16, fontWeight: '600', color: ink.strong }}>{openTo.genres}</Text>}
              {openTo.note && (
                <Text style={{ fontSize: 15, color: ink.body, marginTop: openTo.genres ? 4 : 0 }}>"{openTo.note}"</Text>
              )}
            </View>
          )}

          {/* Availability */}
          <View
            className={`px-4 py-3 rounded-lg mb-6 ${
              post.availability === 'available'
                ? 'bg-green-100 dark:bg-green-950'
                : post.availability === 'pending'
                ? 'bg-yellow-100 dark:bg-yellow-950'
                : 'bg-gray-100 dark:bg-gray-800'
            }`}
          >
            <Text
              style={{ fontSize: 15, fontWeight: '600' }}
              className={
                post.availability === 'available'
                  ? 'text-green-700 dark:text-green-300'
                  : post.availability === 'pending'
                  ? 'text-yellow-700 dark:text-yellow-300'
                  : 'text-gray-700 dark:text-gray-300'
              }
            >
              {post.availability === 'available'
                ? 'Available for swap'
                : post.availability === 'pending'
                ? 'Swap pending'
                : 'Already swapped'}
            </Text>
          </View>

          {/* Owner */}
          <Text style={{ fontSize: 14, color: ink.muted, marginBottom: 8 }}>Posted by</Text>
          <TouchableOpacity
            onPress={handleUserPress}
            className="flex-row items-center bg-gray-50 dark:bg-gray-800 rounded-xl p-4 mb-6"
          >
            <Avatar
              avatarUrl={post.user?.avatar_url}
              username={post.user?.username || 'User'}
              size={50}
            />
            <View className="ml-4 flex-1">
              <Text style={{ fontSize: 17, fontWeight: '600', color: ink.heading }}>@{post.user?.username}</Text>
              {(post.user as any)?.city && (
                <Text style={{ fontSize: 15, color: ink.muted }}>{(post.user as any).city}</Text>
              )}
            </View>
            <Text style={{ fontSize: 18, color: ink.subtle }}>→</Text>
          </TouchableOpacity>

          {/* Request Swap Button */}
          {!isOwnPost && post.availability === 'available' && (
            checkingSwap ? (
              <View className="bg-gray-200 dark:bg-gray-700 py-4 rounded-xl">
                <Text style={{ fontSize: 17, color: ink.muted, textAlign: 'center' }}>
                  Checking...
                </Text>
              </View>
            ) : canSwap ? (
              <TouchableOpacity
                onPress={handleRequestSwap}
                className="bg-green-500 py-4 rounded-xl"
              >
                <Text style={{ fontSize: 17, fontWeight: '600', color: '#fff', textAlign: 'center' }}>
                  Request Swap
                </Text>
              </TouchableOpacity>
            ) : (
              <View className="bg-yellow-100 dark:bg-yellow-950 py-4 rounded-xl">
                <Text style={{ fontSize: 15, color: ink.isDark ? '#fcd34d' : '#92400e', textAlign: 'center' }}>
                  Swap request already sent
                </Text>
              </View>
            )
          )}

          {!isOwnPost && post.availability === 'pending' && (
            <View className="bg-yellow-100 dark:bg-yellow-950 py-4 rounded-xl">
              <Text style={{ fontSize: 15, color: ink.isDark ? '#fcd34d' : '#92400e', textAlign: 'center' }}>
                Swap in progress
              </Text>
            </View>
          )}

          {!isOwnPost && post.availability === 'swapped' && (
            <View className="bg-gray-100 dark:bg-gray-800 py-4 rounded-xl">
              <Text style={{ fontSize: 15, color: ink.muted, textAlign: 'center' }}>
                No longer available
              </Text>
            </View>
          )}

          {isOwnPost && (
            <View className="bg-gray-100 dark:bg-gray-800 py-4 rounded-xl">
              <Text style={{ fontSize: 15, color: ink.muted, textAlign: 'center' }}>This is your post</Text>
            </View>
          )}

          {/* Save to shelf */}
          {!isOwnPost && (
            <TouchableOpacity
              onPress={() =>
                session?.user.id &&
                promptSaveToShelf(session.user.id, {
                  isbn: post.isbn,
                  title: post.title,
                  author: post.author,
                  cover_image_url: post.cover_image_url,
                }, () => setSaved(true), { postId: post.id, alreadySaved: saved })
              }
              className={`py-4 rounded-xl mt-3 ${saved ? 'bg-green-50 dark:bg-green-950 border border-green-200 dark:border-green-800' : 'border border-primary'}`}
            >
              <Text style={{ fontSize: 17, fontWeight: '600', color: saved ? (ink.isDark ? '#86efac' : '#15803d') : '#38B6FF', textAlign: 'center' }}>
                {saved ? '✓ Saved to My Shelf' : 'Save to My Shelf'}
              </Text>
            </TouchableOpacity>
          )}
        </View>
      </ScrollView>

      {/* Swap Request Modal */}
      <Modal
        visible={showSwapModal}
        animationType="slide"
        transparent
        onRequestClose={() => setShowSwapModal(false)}
      >
        <KeyboardAvoider className="flex-1 justify-end bg-black/50">
          <View className="bg-white dark:bg-gray-900 rounded-t-3xl px-6 pt-6 pb-10" style={{ maxHeight: '92%' }}>
            <View className="flex-row justify-between items-center mb-4">
              <Text style={{ fontSize: 20, fontWeight: '700', color: ink.heading }}>Request Swap</Text>
              <TouchableOpacity onPress={() => setShowSwapModal(false)}>
                <Text style={{ fontSize: 16, color: ink.muted }}>Cancel</Text>
              </TouchableOpacity>
            </View>

            <ScrollView style={{ flexGrow: 0, flexShrink: 1 }} keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false}>
            {isTrade && (openTo.genres || openTo.note) && (
              <Text style={{ fontSize: 14, color: ink.muted, marginBottom: 14 }}>
                @{post?.user?.username} is open to: {[openTo.genres, openTo.note && `"${openTo.note}"`].filter(Boolean).join(' · ')}
              </Text>
            )}

            {isTrade && (
              <OfferPicker
                listings={myListings}
                offer={offer}
                unsure={offerUnsure}
                onPick={(o) => {
                  setOffer(o);
                  setOfferUnsure(false);
                }}
                onUnsure={() => {
                  setOffer(null);
                  setOfferUnsure(true);
                }}
                onSearch={() => {
                  setShowSwapModal(false);
                  setFindingOffer(true);
                }}
              />
            )}

            <Text style={{ fontSize: 15, color: ink.muted, marginBottom: 16 }}>
              Send a message with your request to @{post?.user?.username} (optional)
            </Text>

            <TextInput
              value={swapMessage}
              onChangeText={setSwapMessage}
              placeholder="Hi! I'd love to swap for this book..."
              placeholderTextColor={ink.subtle}
              multiline
              maxLength={500}
              style={{
                borderWidth: 1,
                borderColor: ink.border,
                borderRadius: 12,
                padding: 16,
                fontSize: 16,
                color: ink.strong,
                minHeight: 100,
                textAlignVertical: 'top',
              }}
            />

            <Text style={{ fontSize: 13, color: ink.subtle, marginTop: 8, textAlign: 'right' }}>
              {swapMessage.length}/500
            </Text>
            </ScrollView>

            <TouchableOpacity
              onPress={submitSwapRequest}
              disabled={!canSend}
              className={`py-4 rounded-xl mt-4 ${canSend ? 'bg-green-500' : 'bg-gray-300 dark:bg-gray-700'}`}
            >
              <Text style={{ fontSize: 17, fontWeight: '600', color: '#fff', textAlign: 'center' }}>
                {submitting ? 'Sending...' : 'Send Request'}
              </Text>
            </TouchableOpacity>
          </View>
        </KeyboardAvoider>
      </Modal>
    </SafeAreaView>
  );
}
