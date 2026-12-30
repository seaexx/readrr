import { View, Text, ScrollView, TouchableOpacity } from 'react-native';
import { MagnifyingGlass } from 'phosphor-react-native';
import BookCover from './BookCover';
import { Post } from '../models/Post';
import { SwapOffer } from '../models/Swap';
import { useThemeColors } from '../theme/colors';

interface Props {
  listings: Post[]; // the requester's own available listings
  offer: SwapOffer | null;
  unsure: boolean;
  onPick: (offer: SwapOffer) => void;
  onUnsure: () => void;
  onSearch: () => void;
}

// "What are you offering?" on a trade request.
export default function OfferPicker({ listings, offer, unsure, onPick, onUnsure, onSearch }: Props) {
  const ink = useThemeColors();
  const searched = offer && !offer.postId ? offer : null;
  const pill = (selected: boolean) => ({
    flexDirection: 'row' as const,
    alignItems: 'center' as const,
    gap: 6,
    borderWidth: 1.5,
    borderColor: selected ? '#38B6FF' : ink.border,
    borderRadius: 999,
    paddingHorizontal: 14,
    paddingVertical: 8,
  });

  const cover = (key: string, title: string, coverUrl: string | undefined | null, selected: boolean, onPress?: () => void) => (
    <TouchableOpacity
      key={key}
      onPress={onPress}
      disabled={!onPress}
      accessibilityRole="radio"
      accessibilityState={{ selected }}
      accessibilityLabel={title}
      style={{ width: 72, marginRight: 10 }}
    >
      <View style={{ borderWidth: 2, borderColor: selected ? '#38B6FF' : 'transparent', borderRadius: 8, padding: 2 }}>
        <BookCover coverUrl={coverUrl} width={64} height={92} style={{ borderRadius: 5 }} />
      </View>
      <Text style={{ fontSize: 12, color: selected ? '#38B6FF' : ink.muted, marginTop: 4, textAlign: 'center' }} numberOfLines={1}>
        {title}
      </Text>
    </TouchableOpacity>
  );

  return (
    <View style={{ marginBottom: 16 }}>
      <Text style={{ fontSize: 15, fontWeight: '600', color: ink.strong, marginBottom: 8 }}>What are you offering?</Text>

      {(listings.length > 0 || searched) && (
        <ScrollView horizontal showsHorizontalScrollIndicator={false} keyboardShouldPersistTaps="handled" style={{ marginBottom: 12 }}>
          {searched && cover('searched', searched.title, searched.coverUrl, true)}
          {listings.map((p) =>
            cover(p.id, p.title, p.cover_image_url || p.image_url, offer?.postId === p.id, () =>
              onPick({ postId: p.id, title: p.title, author: p.author, coverUrl: p.cover_image_url || p.image_url })
            )
          )}
        </ScrollView>
      )}

      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
        <TouchableOpacity onPress={onSearch} style={pill(false)}>
          <MagnifyingGlass size={14} color="#38B6FF" weight="bold" />
          <Text style={{ fontSize: 14, color: '#38B6FF', fontWeight: '600' }}>
            {listings.length > 0 || searched ? 'Another book' : 'Find a book'}
          </Text>
        </TouchableOpacity>
        <TouchableOpacity
          onPress={onUnsure}
          accessibilityRole="radio"
          accessibilityState={{ selected: unsure }}
          style={pill(unsure)}
        >
          <Text style={{ fontSize: 14, color: ink.body, fontWeight: unsure ? '600' : '400' }}>Not sure yet, let's chat</Text>
        </TouchableOpacity>
      </View>
    </View>
  );
}
