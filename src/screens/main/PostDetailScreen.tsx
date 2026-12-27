import { useState, useEffect } from 'react';
import {
  View,
  Text,
  TextInput,
  TouchableOpacity,
  ScrollView,
  KeyboardAvoidingView,
  Keyboard,
  Platform,
  Alert,
  StyleSheet,
} from 'react-native';
import SafeAreaView from '../../components/SafeAreaView';
import { Image } from 'expo-image';
import { useRoute } from '@react-navigation/native';
import { supabase } from '../../config/supabase';
import { useAuthStore } from '../../store/authStore';
import {
  createComment,
  getPostComments,
  likePost,
  unlikePost,
} from '../../services/engagementService';
import { fetchBookByISBN } from '../../services/booksService';
import Avatar from '../../components/Avatar';
import BookCover from '../../components/BookCover';
import CommentItem from '../../components/CommentItem';
import LoadingSpinner from '../../components/LoadingSpinner';
import { Post, Comment } from '../../models/Post';
import { Heart, ChatCircle, Bookmark, Trash } from 'phosphor-react-native';
import { fonts } from '../../theme/fonts';
import { useThemeColors } from '../../theme/colors';
import { promptSaveToShelf } from '../../utils/shelfPrompt';
import { isOnShelf } from '../../services/shelfService';
import { deletePost } from '../../services/postsService';
import { getCached, setCached, getCachedPost, seedPostCache } from '../../utils/memoryCache';

interface Props {
  navigation: any;
}

export default function PostDetailScreen({ navigation }: Props) {
  const ink = useThemeColors();
  const route = useRoute();
  const { postId } = route.params as { postId: string };
  const session = useAuthStore((state) => state.session);

  // Render instantly from the list the user tapped (Feed/profile); refresh below.
  const cachedPost = getCachedPost<Post & { likeCount?: number; hasLiked?: boolean }>(postId);
  const [post, setPost] = useState<Post | null>(cachedPost ?? null);
  const [comments, setComments] = useState<Comment[]>(() => getCached<Comment[]>(`comments:${postId}`) ?? []);
  const [newComment, setNewComment] = useState('');
  const [loading, setLoading] = useState(!cachedPost);
  const [posting, setPosting] = useState(false);
  const [description, setDescription] = useState<string | null>(null);
  const [loadingDescription, setLoadingDescription] = useState(false);
  const [descriptionFetched, setDescriptionFetched] = useState(false);
  const [showFullDescription, setShowFullDescription] = useState(false);
  const [likeCount, setLikeCount] = useState(cachedPost?.likeCount ?? 0);
  const [hasLiked, setHasLiked] = useState(cachedPost?.hasLiked ?? false);
  const [keyboardVisible, setKeyboardVisible] = useState(false);
  const [saved, setSaved] = useState(false);

  useEffect(() => {
    loadData();
    const unsubscribe = subscribeToComments();
    return unsubscribe;
  }, [postId]);

  useEffect(() => {
    const showEvent = Platform.OS === 'ios' ? 'keyboardWillShow' : 'keyboardDidShow';
    const hideEvent = Platform.OS === 'ios' ? 'keyboardWillHide' : 'keyboardDidHide';
    const showSub = Keyboard.addListener(showEvent, () => setKeyboardVisible(true));
    const hideSub = Keyboard.addListener(hideEvent, () => setKeyboardVisible(false));
    return () => { showSub.remove(); hideSub.remove(); };
  }, []);

  useEffect(() => {
    if (post?.description) {
      // Saved with the post — show it instantly, no Google lookup
      setDescription(post.description);
      setDescriptionFetched(true);
    } else if (post?.isbn) {
      fetchDescription(post.isbn);
    } else if (post) {
      // No ISBN available, mark as fetched with no description
      setDescriptionFetched(true);
    }
  }, [post?.id, post?.description]);

  useEffect(() => {
    if (post && session?.user.id) {
      isOnShelf(session.user.id, { isbn: post.isbn, title: post.title })
        .then(setSaved)
        .catch(() => {});
    }
  }, [post?.id]);

  const handleDelete = () => {
    Alert.alert('Delete Post', 'Permanently delete this post? This cannot be undone.', [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Delete',
        style: 'destructive',
        onPress: async () => {
          try {
            await deletePost(postId);
            navigation.goBack();
          } catch {
            Alert.alert('Error', 'Could not delete post.');
          }
        },
      },
    ]);
  };

  const loadData = async () => {
    try {
      // Post, comments and likes in parallel
      const [postRes, commentsData, likesRes, myLikeRes] = await Promise.all([
        supabase
          .from('posts')
          .select('*, user:users(id, username, avatar_url)')
          .eq('id', postId)
          .single(),
        getPostComments(postId),
        supabase
          .from('likes')
          .select('*', { count: 'exact', head: true })
          .eq('post_id', postId),
        session
          ? supabase
              .from('likes')
              .select('id')
              .match({ post_id: postId, user_id: session.user.id })
              .maybeSingle()
          : Promise.resolve({ data: null }),
      ]);

      if (postRes.error) throw postRes.error;
      setPost(postRes.data);
      setComments(commentsData);
      setCached(`comments:${postId}`, commentsData);
      setLikeCount(likesRes.count || 0);
      setHasLiked(!!myLikeRes.data);
      seedPostCache([{ ...postRes.data, likeCount: likesRes.count || 0, hasLiked: !!myLikeRes.data }]);
    } catch (error) {
      console.error('Error loading data:', error);
      Alert.alert('Error', 'Failed to load post');
      navigation.goBack();
    } finally {
      setLoading(false);
    }
  };

  const fetchDescription = async (isbn: string) => {
    console.log('📖 Fetching description for ISBN:', isbn);
    const cachedDescription = getCached<string | null>(`description:${isbn}`);
    if (cachedDescription !== undefined) {
      setDescription(cachedDescription);
      setDescriptionFetched(true);
      return;
    }
    setLoadingDescription(true);
    try {
      const bookInfo = await fetchBookByISBN(isbn);
      setCached(`description:${isbn}`, bookInfo?.description ?? null);
      console.log('📖 Book info received:', bookInfo?.title, '| Description:', bookInfo?.description ? 'YES' : 'NO');
      if (bookInfo?.description) {
        setDescription(bookInfo.description);
        // Older posts predate saving the description; the owner's view backfills
        // it (RLS allows updating your own post) so later opens are instant.
        if (post && post.user_id === session?.user.id) {
          supabase
            .from('posts')
            .update({ description: bookInfo.description })
            .eq('id', post.id)
            .then(() => {}, () => {});
        }
      }
    } catch (error: any) {
      console.log('❌ Could not fetch description:', error.message);
    } finally {
      setLoadingDescription(false);
      setDescriptionFetched(true);
    }
  };

  const subscribeToComments = () => {
    const channel = supabase
      .channel(`comments:${postId}`)
      .on(
        'postgres_changes',
        {
          event: 'INSERT',
          schema: 'public',
          table: 'comments',
          filter: `post_id=eq.${postId}`,
        },
        async (payload) => {
          const { data } = await supabase
            .from('comments')
            .select('*, user:users(username, avatar_url)')
            .eq('id', payload.new.id)
            .single();

          if (data) {
            // Deduped: our own comments are already appended the moment we post.
            setComments((prev) => (prev.some((c) => c.id === data.id) ? prev : [...prev, data]));
          }
        }
      )
      .on(
        'postgres_changes',
        {
          event: 'DELETE',
          schema: 'public',
          table: 'comments',
          filter: `post_id=eq.${postId}`,
        },
        (payload) => {
          setComments((prev) => prev.filter((c) => c.id !== payload.old.id));
        }
      )
      .subscribe();

    return () => {
      supabase.removeChannel(channel);
    };
  };

  const handlePostComment = async () => {
    if (!newComment.trim() || !session || posting) return;

    setPosting(true);

    try {
      const created = await createComment(postId, session.user.id, newComment.trim());
      // Show it immediately rather than waiting on the realtime event.
      setComments((prev) => (prev.some((c) => c.id === created.id) ? prev : [...prev, created]));
      setNewComment('');
    } catch (error) {
      Alert.alert('Error', 'Failed to post comment');
    } finally {
      setPosting(false);
    }
  };

  const handleLike = async () => {
    if (!session) return;

    // Optimistic update
    setHasLiked(!hasLiked);
    setLikeCount((prev) => (hasLiked ? prev - 1 : prev + 1));

    try {
      if (hasLiked) {
        await unlikePost(postId, session.user.id);
      } else {
        await likePost(postId, session.user.id);
      }
    } catch (error) {
      // Revert on error
      setHasLiked(hasLiked);
      setLikeCount((prev) => (hasLiked ? prev + 1 : prev - 1));
    }
  };

  const handleCommentDelete = (commentId: string) => {
    setComments((prev) => prev.filter((c) => c.id !== commentId));
  };

  if (loading || !post) {
    return <LoadingSpinner fullScreen />;
  }

  const imageUrl = post.image_url || post.cover_image_url;
  const truncatedDescription =
    description && description.length > 200
      ? description.substring(0, 200) + '...'
      : description;

  const isOwner = !!post && post.user?.id === session?.user.id;

  return (
    <SafeAreaView className="flex-1 bg-white dark:bg-gray-900" edges={['top']}>
      <KeyboardAvoidingView
        behavior="padding" // Android too: edge-to-edge windows don't resize for the keyboard
        enabled={Platform.OS === 'ios' || keyboardVisible} // Android leaves a gap after it closes
        className="flex-1"
        keyboardVerticalOffset={0}
      >
        {/* Header */}
        <View className="flex-row items-center px-4 py-3 border-b border-gray-100 dark:border-gray-800">
          <TouchableOpacity onPress={() => navigation.goBack()}>
            <Text style={{ fontSize: 16, color: '#38B6FF' }}>← Back</Text>
          </TouchableOpacity>
          <Text style={{ flex: 1, textAlign: 'center', fontSize: 19, fontFamily: fonts.serifSemiBold, color: ink.heading }}>Post</Text>
          {isOwner ? (
            <TouchableOpacity onPress={handleDelete} style={{ width: 50, alignItems: 'flex-end' }} hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}>
              <Trash size={22} color="#ef4444" weight="regular" />
            </TouchableOpacity>
          ) : (
            <View style={{ width: 50 }} />
          )}
        </View>

        {/* Main Content */}
        <ScrollView
          className="flex-1"
          showsVerticalScrollIndicator={false}
          contentContainerStyle={{ padding: 16 }}
        >
          {/* Book header: centered cover with title + author beneath */}
          <View className="items-center mb-5">
            <View
              style={{
                borderRadius: 8,
                backgroundColor: ink.isDark ? '#1f2937' : '#fff',
                shadowColor: '#1e293b',
                shadowOffset: { width: 0, height: 6 },
                shadowOpacity: ink.isDark ? 0.4 : 0.18,
                shadowRadius: 10,
                elevation: 5,
              }}
            >
              {post.image_url ? (
                <Image
                  source={{ uri: post.image_url }}
                  style={{ width: 120, height: 180, borderRadius: 8 }}
                  contentFit="cover"
                />
              ) : (
                <BookCover
                  coverUrl={post.cover_image_url}
                  width={120}
                  height={180}
                  style={{ borderRadius: 8 }}
                />
              )}
            </View>
            <Text style={{ fontSize: 22, fontFamily: fonts.serifSemiBold, color: ink.heading, textAlign: 'center', marginTop: 14, marginBottom: 4 }}>{post.title}</Text>
            {post.author && (
              <Text style={{ fontSize: 16, color: ink.muted, textAlign: 'center' }}>{post.author}</Text>
            )}
          </View>

              {/* Description */}
              {loadingDescription && (
                <Text style={{ fontSize: 14, color: ink.subtle, fontStyle: 'italic', marginBottom: 12 }}>
                  Loading description...
                </Text>
              )}
              {!loadingDescription && descriptionFetched && !description && (
                <Text style={{ fontSize: 14, color: ink.subtle, fontStyle: 'italic', marginBottom: 12 }}>
                  No description available
                </Text>
              )}
              {description && (
                <View className="mb-3">
                  <Text style={{ fontSize: 15, color: ink.body, lineHeight: 22 }}>
                    {showFullDescription ? description : truncatedDescription}
                  </Text>
                  {description.length > 200 && (
                    <TouchableOpacity
                      onPress={() => setShowFullDescription(!showFullDescription)}
                    >
                      <Text style={{ fontSize: 14, color: '#38B6FF', marginTop: 4 }}>
                        {showFullDescription ? 'Show less' : 'Read more'}
                      </Text>
                    </TouchableOpacity>
                  )}
                </View>
              )}

              {/* Divider */}
              <View className="h-px bg-gray-200 dark:bg-gray-700 my-3" />

              {/* Posted By */}
              <TouchableOpacity
                className="flex-row items-center mb-3"
                onPress={() =>
                  navigation.navigate('OtherUserProfile', {
                    userId: post.user?.id,
                  })
                }
              >
                <Avatar
                  avatarUrl={post.user?.avatar_url}
                  username={post.user?.username || 'User'}
                  size={32}
                />
                <View className="ml-2">
                  <Text style={{ fontSize: 12, color: ink.muted }}>Posted by</Text>
                  <Text style={{ fontSize: 15, fontWeight: '500', color: ink.heading }}>
                    @{post.user?.username}
                  </Text>
                </View>
              </TouchableOpacity>

              {/* Caption */}
              {post.caption && (
                <View className="mb-3 bg-gray-50 dark:bg-gray-800 rounded-lg p-3">
                  <Text style={{ fontSize: 15, color: ink.strong, lineHeight: 22 }}>
                    "{post.caption}"
                  </Text>
                </View>
              )}

              {/* Engagement Buttons */}
              <View className="flex-row items-center mb-4">
                <TouchableOpacity
                  onPress={handleLike}
                  className="flex-row items-center mr-6"
                  activeOpacity={0.7}
                >
                  <Heart size={24} color={hasLiked ? '#E54B4B' : '#0072DD'} weight={hasLiked ? 'fill' : 'regular'} style={{ marginRight: 4 }} />
                  <Text style={{ fontSize: 15, color: ink.body, fontWeight: '500' }}>
                    {likeCount}
                  </Text>
                </TouchableOpacity>

                <View className="flex-row items-center">
                  <ChatCircle size={24} color="#0072DD" weight="regular" style={{ marginRight: 4 }} />
                  <Text style={{ fontSize: 15, color: ink.body, fontWeight: '500' }}>
                    {comments.length}
                  </Text>
                </View>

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
                  className="flex-row items-center"
                  style={{ marginLeft: 'auto' }}
                  activeOpacity={0.7}
                >
                  <Bookmark size={24} color={saved ? '#38B6FF' : ink.muted} weight={saved ? 'fill' : 'regular'} style={{ marginRight: 4 }} />
                  <Text style={{ fontSize: 15, color: saved ? '#38B6FF' : ink.body, fontWeight: '500' }}>{saved ? 'Saved' : 'Save'}</Text>
                </TouchableOpacity>
              </View>

              {/* Divider */}
              <View className="h-px bg-gray-200 dark:bg-gray-700 mb-3" />

              {/* Comments Section */}
              <Text style={{ fontSize: 18, fontFamily: fonts.serifSemiBold, color: ink.heading, marginBottom: 12 }}>
                Comments ({comments.length})
              </Text>

              {comments.length === 0 ? (
                <Text style={{ fontSize: 15, color: ink.muted, marginBottom: 16 }}>
                  No comments yet. Be the first!
                </Text>
              ) : (
                comments.map((comment) => (
                  <CommentItem
                    key={comment.id}
                    comment={comment}
                    onDelete={() => handleCommentDelete(comment.id)}
                  />
                ))
              )}

              {/* Bottom padding for scroll */}
              <View className="h-4" />
        </ScrollView>

        {/* Comment Input */}
        <View className="border-t border-gray-200 dark:border-gray-700 px-4 flex-row items-center bg-white dark:bg-gray-900" style={{ paddingTop: 10, paddingBottom: keyboardVisible ? 10 : 60 }}>
          <TextInput
            placeholder="Add a comment..."
            placeholderTextColor={ink.subtle}
            value={newComment}
            onChangeText={setNewComment}
            maxLength={500}
            style={[styles.commentInput, { backgroundColor: ink.surface, color: ink.strong }]}
            className="flex-1 mr-3"
          />
          <TouchableOpacity
            onPress={handlePostComment}
            disabled={!newComment.trim() || posting}
            className={`px-4 py-2 rounded-full ${
              newComment.trim() && !posting ? 'bg-primary' : 'bg-gray-300 dark:bg-gray-700'
            }`}
          >
            <Text className="text-white font-semibold">
              {posting ? '...' : 'Post'}
            </Text>
          </TouchableOpacity>
        </View>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  commentInput: {
    backgroundColor: '#f3f4f6',
    borderRadius: 20,
    paddingHorizontal: 16,
    paddingVertical: 10,
    fontSize: 16,
  },
});
