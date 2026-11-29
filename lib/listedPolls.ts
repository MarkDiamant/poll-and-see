// The public API returns at most 1000 rows per request, so a single query silently
// dropped the oldest listed polls and froze the "Explore N Live Polls" count. Read
// every page of listed public polls (stable order: published_at, then id).
export const LISTED_POLL_PAGE_SIZE = 1000;
export const LISTED_POLL_COLUMNS =
  "id, question, description, category, region, slug, featured, is_private, is_publicly_listed, created_at, published_at";

type PageResult = { data: unknown[] | null; error: { message: string } | null };
// Minimal shape of the supabase query builder used here (kept loose so it can be tested with a fake).
type ListedPollsClient = {
  from: (table: "polls") => {
    select: (columns: string) => {
      eq: (column: string, value: boolean) => {
        eq: (column: string, value: boolean) => {
          order: (column: string, opts: { ascending: boolean; nullsFirst?: boolean }) => {
            order: (column: string, opts: { ascending: boolean }) => {
              range: (from: number, to: number) => PromiseLike<PageResult>;
            };
          };
        };
      };
    };
  };
};

export async function fetchAllListedPolls<T extends { id: number }>(
  client: ListedPollsClient
): Promise<{ data: T[] | null; error: { message: string } | null }> {
  const all: T[] = [];
  for (let from = 0; from < 20000; from += LISTED_POLL_PAGE_SIZE) {
    const { data, error } = await client
      .from("polls")
      .select(LISTED_POLL_COLUMNS)
      .eq("is_private", false)
      .eq("is_publicly_listed", true)
      .order("published_at", { ascending: false, nullsFirst: false })
      .order("id", { ascending: true })
      .range(from, from + LISTED_POLL_PAGE_SIZE - 1);
    if (error) return { data: null, error };
    const page = (data || []) as T[];
    all.push(...page);
    if (page.length < LISTED_POLL_PAGE_SIZE) break;
  }
  const seen = new Set<number>();
  return { data: all.filter((poll) => (seen.has(poll.id) ? false : (seen.add(poll.id), true))), error: null };
}
