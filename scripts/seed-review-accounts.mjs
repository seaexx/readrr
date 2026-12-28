// Creates (or resets) the demo accounts handed to Apple and Google reviewers.
//
//   node scripts/seed-review-accounts.mjs            asks for a password, then seeds
//   node scripts/seed-review-accounts.mjs --dry-run  checks the sample books only
//   node scripts/seed-review-accounts.mjs --screenshots  adds more posts, so store
//       screenshots don't show real users. Run it plain afterwards to remove them.
//
// Two accounts, so every feature has something to show: the one reviewers sign in
// to, and a second reader who has listed books, asked for a swap and is mid-chat.
// Works as those users through the public API (same rules as the app), and only
// ever changes their own rows. Safe to re-run, e.g. after a reviewer tests account
// deletion. The password is never stored: keep it in your password manager.
import { createClient } from '@supabase/supabase-js';
import readline from 'node:readline';

process.loadEnvFile('.env.local');
const { EXPO_PUBLIC_SUPABASE_URL: URL_, EXPO_PUBLIC_SUPABASE_ANON_KEY: KEY, EXPO_PUBLIC_GOOGLE_BOOKS_API_KEY: BOOKS } = process.env;

const REVIEWER = {
  email: 'review@readrr.app',
  username: 'readrr_review',
  bio: 'Demo account for app store review.',
};
const PARTNER = {
  email: 'review.partner@readrr.app',
  username: 'readrr_demo',
  bio: 'Demo reader for app store review. Not a real listing.',
};
// Cupertino: within 25 miles of both Apple Park and Google HQ, and far from real testers.
const CITY = 'Cupertino, United States';
const LOCATION = 'POINT(-122.0322 37.3230)';

const SCREENSHOTS = process.argv.includes('--screenshots');

const ISBN = {
  emma: '9780141439587',
  persuasion: '9780141439686',
  dracula: '9780141439846',
  frankenstein: '9780486282114',
  middlemarch: '9780141439549',
  walden: '9780691096124',
  ...(SCREENSHOTS && {
    expectations: '9780141439563',
    wuthering: '9780141439556',
    janeEyre: '9780141441146',
    dorian: '9780141439570',
  }),
};

const die = (step, error) => {
  console.error(`\n✗ ${step}: ${error?.message ?? error}`);
  process.exit(1);
};

async function fetchBook(isbn) {
  const res = await fetch(`https://www.googleapis.com/books/v1/volumes?q=isbn:${isbn}&key=${BOOKS}`, {
    headers: { 'X-Ios-Bundle-Identifier': 'app.readrr' },
    signal: AbortSignal.timeout(15000),
  });
  const item = (await res.json())?.items?.[0];
  if (!item) throw new Error(`no result for ISBN ${isbn} (HTTP ${res.status})`);
  const v = item.volumeInfo;
  return {
    isbn,
    title: v.title,
    author: v.authors?.join(', ') ?? null,
    description: v.description ?? null,
    cover_image_url: v.imageLinks
      ? `https://books.google.com/books/content?id=${item.id}&printsec=frontcover&img=1&zoom=1&fife=w600-h900`
      : null,
  };
}

function askHidden(question) {
  return new Promise((resolve) => {
    const rl = readline.createInterface({ input: process.stdin, output: process.stdout, terminal: true });
    rl.question(question, (answer) => {
      rl.close();
      process.stdout.write('\n');
      resolve(answer);
    });
    rl._writeToOutput = () => {}; // don't echo what is typed
  });
}

async function signIn(account, password) {
  const db = createClient(URL_, KEY, { auth: { persistSession: false, autoRefreshToken: false } });
  let { data, error } = await db.auth.signInWithPassword({ email: account.email, password });
  if (error) {
    ({ data, error } = await db.auth.signUp({ email: account.email, password }));
    if (error) {
      die(account.email, /registered/i.test(error.message) ? 'already exists with a different password' : error);
    }
  }
  const id = data.user.id;
  const { error: profileError } = await db.from('users').upsert({
    id,
    email: account.email,
    username: account.username,
    bio: account.bio,
    city: CITY,
    location: LOCATION,
  });
  if (profileError) die(`${account.username} profile`, profileError);

  // Start clean. Deleting a post also removes its swaps, chat and comments.
  for (const table of ['posts', 'shelf_items', 'notifications']) {
    const { error: clearError } = await db.from(table).delete().eq('user_id', id);
    if (clearError) die(`clearing ${account.username} ${table}`, clearError);
  }
  return { db, id };
}

async function insert(db, table, row) {
  const { data, error } = await db.from(table).insert(row).select().single();
  if (error) die(`adding to ${table}`, error);
  return data;
}

async function update(db, table, id, changes) {
  const { data, error } = await db.from(table).update(changes).eq('id', id).select();
  if (error || !data.length) die(`updating ${table}`, error ?? 'no row changed');
}

const books = {};
await Promise.all(
  Object.entries(ISBN).map(async ([name, isbn]) => {
    books[name] = await fetchBook(isbn).catch((e) => die('Looking up a sample book', e));
  })
);
for (const b of Object.values(books)) console.log(`  ${b.title} · ${b.author}${b.cover_image_url ? '' : '  (no cover)'}`);
if (process.argv.includes('--dry-run')) process.exit(0);
if (!process.stdin.isTTY) die('Password', 'run this in a terminal so it can ask for one');

const password = await askHidden('\nPassword for both review accounts (12+ characters, hidden): ');
if (password.length < 12) die('Password', 'use at least 12 characters');
if ((await askHidden('Type it again: ')) !== password) die('Password', "those didn't match");

const me = await signIn(REVIEWER, password);
const partner = await signIn(PARTNER, password);

const social = (user, book, caption) => insert(user.db, 'posts', { user_id: user.id, post_type: 'social', ...book, caption });
const listing = (user, book, extra) =>
  insert(user.db, 'posts', {
    user_id: user.id, post_type: 'swap', ...book, availability: 'available', location: LOCATION,
    condition: 'good', genre: 'Classic', swap_type: 'trade', ...extra,
  });

// Reviewer: a post with a comment on it, a listing with a request waiting, a shelf
const myPost = await social(me, books.middlemarch, 'Slow start, wonderful ending.');
await insert(partner.db, 'comments', { post_id: myPost.id, user_id: partner.id, content: 'One of my favourites. Which part are you on?' });
const myListing = await listing(me, books.dracula, { swap_type: 'borrow' });
await insert(me.db, 'shelf_items', { user_id: me.id, ...shelfBook(books.persuasion), shelf: 'want_to_read' });
await insert(me.db, 'shelf_items', { user_id: me.id, ...shelfBook(books.middlemarch), shelf: 'reading' });
await insert(me.db, 'shelf_items', { user_id: me.id, ...shelfBook(books.emma), shelf: 'finished' });

// Partner: a post, a listing the reviewer can request, and a swap already under way
await social(partner, books.walden, 'Reading this one slowly.');
if (SCREENSHOTS) {
  await social(me, books.dorian, 'Every line is quotable.');
  await social(partner, books.wuthering, 'Everyone is awful and I love it.');
  await social(me, books.janeEyre, 'Better every time I read it.');
  await social(partner, books.expectations, 'Miss Havisham deserves her own book.');
}
await listing(partner, books.persuasion);
const theirListing = await listing(partner, books.frankenstein);

await insert(partner.db, 'swaps', {
  requester_id: partner.id, owner_id: me.id, post_id: myListing.id, status: 'pending',
  request_message: "Hi! I'd love to borrow this if it's still available.",
});

const swap = await insert(me.db, 'swaps', {
  requester_id: me.id, owner_id: partner.id, post_id: theirListing.id, status: 'pending',
  request_message: 'Would you trade this for Emma?',
});
await update(partner.db, 'swaps', swap.id, { status: 'accepted', accepted_at: new Date().toISOString() });
await insert(partner.db, 'messages', { swap_id: swap.id, sender_id: partner.id, content: 'Yes, Emma sounds great!' });
await insert(me.db, 'messages', { swap_id: swap.id, sender_id: me.id, content: 'Perfect. Is Saturday morning any good?' });
await insert(partner.db, 'messages', { swap_id: swap.id, sender_id: partner.id, content: "It is. I've suggested the library." });
await update(partner.db, 'swaps', swap.id, {
  meetup_status: 'proposed', meetup_proposed_by: partner.id, meetup_venue_name: 'Cupertino Library',
  meetup_venue_category: 'library', meetup_venue_address: '10800 Torre Ave, Cupertino',
  meetup_proposed_at: new Date().toISOString(),
});

console.log(`\n✓ Review accounts ready.
  Give reviewers:  ${REVIEWER.email}  + the password you just typed
  Second reader:   ${PARTNER.email}  (same password, not needed by reviewers)`);
process.exit(0);

function shelfBook({ isbn, title, author, cover_image_url }) {
  return { isbn, title, author, cover_image_url };
}
